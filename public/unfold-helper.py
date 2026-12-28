# /// script
# requires-python = ">=3.10"
# dependencies = ["edge-tts", "youtube-transcript-api"]
# ///
"""Unfold's helper: the free voice for explanations and the captions Creases learns from, on your own computer.

    uv run https://your-unfold-site/unfold-helper.py --allow https://your-unfold-site
    python public/unfold-helper.py                   # from a copy of the project
    uv run .../unfold-helper.py --allow ... --opencode   # and OpenCode, for free drawing
    python public/unfold-helper.py --only voice      # or: --only captions

Voice (port 5050): sentences are sent to Microsoft to be spoken. edge-tts uses the service behind Edge's
"Read aloud". Captions (port 5051): reads the captions YouTube already has, with no key and no AI calls.
Neither is an offered API: they can change or be blocked without notice.
"""
import argparse, asyncio, base64, json, os, re, secrets, shutil, socket, subprocess, tempfile, threading, time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

LOCAL = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")
allowed: set[str] = set()
# The password of the OpenCode this helper started, for the site to fill in by itself.
opencode_password = ""


class Limit:
    """So many requests a minute, for each visitor."""
    def __init__(self, per_minute: int):
        self.per_minute, self.seen = per_minute, {}

    def wait_for(self, who: str) -> int:
        """Seconds until this visitor may ask again, 0 if now."""
        now, times = time.monotonic(), self.seen.setdefault(who, deque())
        while times and now - times[0] >= 60:
            times.popleft()
        if len(times) >= self.per_minute:
            return int(60 - (now - times[0])) + 1
        times.append(now)
        return 0


class Base(BaseHTTPRequestHandler):
    def reply(self, status: int, body: dict | None = None, headers: dict | None = None):
        data = json.dumps(body).encode() if body is not None else b""
        self.send_response(status)
        origin = self.headers.get("Origin", "")
        if self.ours(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Headers", "content-type")
            self.send_header("Access-Control-Expose-Headers", "retry-after")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Vary", "Origin")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def ours(self, origin: str) -> bool:
        return bool(LOCAL.match(origin)) or origin in allowed

    def do_GET(self):
        # The app asks this by itself, to show whether the helper is running. Nothing leaves this computer.
        if self.path != "/health" or not self.ours(self.headers.get("Origin", "")):
            return self.reply(403, {"error": "not allowed"})
        self.reply(200, {"ok": True})

    def do_OPTIONS(self):
        self.reply(204)

    def log_message(self, *args):
        pass  # what is asked for stays out of the terminal


# ---------- voice ----------

VOICES = re.compile(r"^en-[A-Z]{2}-[A-Za-z]+Neural$")
LONGEST_SENTENCE = 400   # characters
sentences = Limit(40)


async def speak(text: str, voice: str):
    import edge_tts
    audio, words = bytearray(), []
    async for part in edge_tts.Communicate(text, voice, boundary="WordBoundary").stream():
        if part["type"] == "audio":
            audio += part["data"]
        elif part["type"] == "WordBoundary":
            # Offsets are in units of 100 nanoseconds.
            words.append([part["offset"] / 1e7, part["text"]])
    return bytes(audio), words


class Voice(Base):
    def do_POST(self):
        if self.path == "/setup":
            # Only the site named with --allow, from this computer: the password can run OpenCode.
            if self.headers.get("Origin", "") not in allowed or self.client_address[0] != "127.0.0.1":
                return self.reply(403, {"error": "not allowed"})
            return self.reply(200, {"password": opencode_password})
        # Other web pages open in the same browser must not be able to use this.
        if self.path != "/speak" or not self.ours(self.headers.get("Origin", "")):
            return self.reply(403, {"error": "not allowed"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4096:
                raise ValueError
            ask = json.loads(self.rfile.read(size))
            text, voice = str(ask["text"]).strip(), str(ask["voice"])
            if not text or len(text) > LONGEST_SENTENCE or not VOICES.match(voice):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "bad request"})
        wait = sentences.wait_for(self.client_address[0])
        if wait:
            return self.reply(429, {"error": "too many"}, {"Retry-After": str(wait)})
        try:
            audio, words = asyncio.run(asyncio.wait_for(speak(text, voice), 20))
        except Exception as error:  # the service is outside our control
            print(f"[voice] speaking failed: {type(error).__name__}: {error}", flush=True)
            return self.reply(502, {"error": "voice failed"})
        self.reply(200, {"audio": base64.b64encode(audio).decode(), "words": words})


# ---------- captions ----------

VIDEO = re.compile(r"^[A-Za-z0-9_-]{11}$")
LONGEST_VIDEO = 15 * 60  # seconds
videos = Limit(6)
# Sound descriptions such as [Music] or (Laughter) are not words the speaker said.
NOISE = re.compile(r"\[[^\]]{0,40}\]|\((?:laughter|laughs|applause|music|cheers|cheering)[^)]{0,30}\)|♪[^♪]*♪?", re.I)


class Refused(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status


def choose(tracks: list):
    """The creator's captions in the language spoken, else YouTube's automatic ones."""
    own = [t for t in tracks if not t.is_generated]
    auto = [t for t in tracks if t.is_generated]
    spoken = (auto[0].language_code if auto else "en").split("-")[0]
    match = [t for t in own if t.language_code.split("-")[0] == spoken]
    return (match or auto or own or [None])[0]


def join(snippets) -> str:
    """One text from timed lines, with a new paragraph at each long pause."""
    out, end = "", 0.0
    for s in snippets:
        line = " ".join(NOISE.sub(" ", s.text.replace("\xa0", " ")).split())
        if line:
            out += ("" if not out else "\n\n" if s.start - end > 2 else " ") + line
        end = s.start + s.duration
    return out


def pace(snippets) -> int:
    """Words a minute while speaking: silent stretches between lines are not counted."""
    words = sum(len(NOISE.sub(" ", s.text).split()) for s in snippets)
    # Automatic captions overlap, so a line lasts until the next one starts, if that is sooner.
    ends = [s.start for s in snippets[1:]] + [float("inf")]
    spoken = sum(max(0.0, min(s.duration, after - s.start)) for s, after in zip(snippets, ends))
    return round(words / spoken * 60) if spoken > 30 else 0


def captions(video: str) -> dict:
    from youtube_transcript_api import (AgeRestricted, IpBlocked, NoTranscriptFound, RequestBlocked,
                                        TranscriptsDisabled, VideoUnavailable, YouTubeTranscriptApi)
    try:
        track = choose(list(YouTubeTranscriptApi().list(video)))
        if not track:
            raise Refused(404, "That video has no captions. Choose one that has them.")
        lines = list(track.fetch())
    except (TranscriptsDisabled, NoTranscriptFound):
        raise Refused(404, "That video has no captions. Choose one that has them.")
    except AgeRestricted:
        raise Refused(404, "That video is age restricted. Choose another one.")
    except VideoUnavailable:
        raise Refused(404, "That video is private or removed. Choose another one.")
    except (RequestBlocked, IpBlocked):
        raise Refused(503, "YouTube is blocking caption requests from this computer. Try again later.")
    except Refused:
        raise
    except Exception as error:
        print(f"[captions] reading failed: {type(error).__name__}: {error}", flush=True)
        raise Refused(502, "The captions could not be read. Try again, or update youtube-transcript-api.")
    if lines and lines[-1].start > LONGEST_VIDEO + 60:
        raise Refused(413, "That video is longer than 15 minutes. Choose a shorter one.")
    return {"text": join(lines), "language": track.language_code.split("-")[0], "auto": track.is_generated, "wpm": pace(lines)}


class Captions(Base):
    def do_POST(self):
        if self.path != "/transcript":
            return self.reply(404, {"error": "Not found"})
        if not self.ours(self.headers.get("Origin", "")):
            return self.reply(403, {"error": "This address may not ask."})
        wait = videos.wait_for(self.client_address[0])
        if wait:
            return self.reply(429, {"error": "Too many videos at once."}, {"Retry-After": str(wait)})
        try:
            size = int(self.headers.get("Content-Length", 0))
            video = json.loads(self.rfile.read(size))["id"] if 0 < size <= 200 else ""
        except (ValueError, KeyError, TypeError):
            video = ""
        # Only an id is ever taken, never an address.
        if not isinstance(video, str) or not VIDEO.match(video):
            return self.reply(400, {"error": "That is not a YouTube video address."})
        try:
            self.reply(200, captions(video))
        except Refused as e:
            print(f"[captions] {video}: {e}", flush=True)
            self.reply(e.status, {"error": str(e)})


# ---------- OpenCode ----------

SITE = re.compile(r"^https?://[A-Za-z0-9.-]+(:\d+)?$")


def start_opencode():
    """Installs OpenCode if it is missing and starts it with a password kept on this computer."""
    global opencode_password
    with socket.socket() as probe:
        if probe.connect_ex(("127.0.0.1", 4096)) == 0:
            print("OpenCode is already running. Close it and start this again, or type its password in Settings.", flush=True)
            return
    program = shutil.which("opencode")
    if not program:
        npm = shutil.which("npm")
        if not npm:
            print("OpenCode needs Node.js. Install it from https://nodejs.org, then run this again.", flush=True)
            return
        print("Installing OpenCode, first time only...", flush=True)
        subprocess.run([npm, "install", "-g", "@opencode/cli"])
        program = shutil.which("opencode")
        if not program:
            print("OpenCode could not be installed. The voice still works.", flush=True)
            return
    file = Path.home() / ".unfold" / "opencode-password"
    if not file.exists():
        file.parent.mkdir(exist_ok=True)
        file.write_text(secrets.token_urlsafe(24))
        file.chmod(0o600)
    password = file.read_text().strip()
    # An empty folder, so OpenCode has no project of yours in front of it.
    folder = Path(tempfile.gettempdir()) / "unfold-opencode"
    folder.mkdir(exist_ok=True)
    # Only plain addresses: on Windows opencode is a .cmd file, which reads some characters as commands.
    cors = [part for site in sorted(allowed) if SITE.match(site) for part in ("--cors", site)]
    subprocess.Popen([program, "serve", "--port", "4096", *cors], cwd=folder,
                     env={**os.environ, "OPENCODE_SERVER_PASSWORD": password},
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    opencode_password = password
    print("OpenCode on http://127.0.0.1:4096", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Unfold's helper: voice and captions on this computer.")
    parser.add_argument("--only", choices=["voice", "captions"], help="start just one of the two")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--voice-port", type=int, default=5050)
    parser.add_argument("--captions-port", type=int, default=5051)
    parser.add_argument("--allow", action="append", default=[], help="address of the Unfold site you use")
    parser.add_argument("--opencode", action="store_true", help="also start OpenCode, for free drawing")
    args = parser.parse_args()
    allowed.update(a.rstrip("/") for a in args.allow)

    wanted = [("voice", Voice, args.voice_port, "edge_tts"), ("captions", Captions, args.captions_port, "youtube_transcript_api")]
    servers = []
    for name, handler, port, module in wanted:
        if args.only and name != args.only:
            continue
        __import__(module)  # say at once if a package is missing
        servers.append(ThreadingHTTPServer((args.host, port), handler))
        print(f"Unfold {name} on http://{args.host}:{port}", flush=True)
    if args.opencode:
        start_opencode()
    for server in servers[1:]:
        threading.Thread(target=server.serve_forever, daemon=True).start()
    print("Keep this window open while you use Unfold. Ctrl C stops it.", flush=True)
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
