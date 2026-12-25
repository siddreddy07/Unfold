"""Gets the captions YouTube already has for a video, for Unfold's teachers. No key, no AI calls.

    pip install youtube-transcript-api
    python scripts/transcript-server.py                                   # for the app on this computer
    python scripts/transcript-server.py --allow https://your-site.example # also for a hosted copy

youtube-transcript-api reads an unofficial YouTube address: it can change or be blocked without
notice, more often from cloud servers than from a home computer.
"""
import argparse, json, re, time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from youtube_transcript_api import (AgeRestricted, IpBlocked, NoTranscriptFound, RequestBlocked,
                                    TranscriptsDisabled, VideoUnavailable, YouTubeTranscriptApi)

VIDEO = re.compile(r"^[A-Za-z0-9_-]{11}$")
LOCAL = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")
LONGEST = 15 * 60      # seconds
PER_MINUTE = 6         # videos, for each visitor
# Sound descriptions such as [Music] or (Laughter) are not words the speaker said.
NOISE = re.compile(r"\[[^\]]{0,40}\]|\((?:laughter|laughs|applause|music|cheers|cheering)[^)]{0,30}\)|♪[^♪]*♪?", re.I)
allowed: set[str] = set()
seen: dict[str, deque] = {}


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
    if lines and lines[-1].start > LONGEST + 60:
        raise Refused(413, "That video is longer than 15 minutes. Choose a shorter one.")
    return {"text": join(lines), "language": track.language_code.split("-")[0], "auto": track.is_generated, "wpm": pace(lines)}


def wait_for(who: str) -> int:
    """Seconds until this visitor may ask again, 0 if now."""
    now, times = time.monotonic(), seen.setdefault(who, deque())
    while times and now - times[0] >= 60:
        times.popleft()
    if len(times) >= PER_MINUTE:
        return int(60 - (now - times[0])) + 1
    times.append(now)
    return 0


class Handler(BaseHTTPRequestHandler):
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

    def do_OPTIONS(self):
        self.reply(204)

    def do_POST(self):
        if self.path != "/transcript":
            return self.reply(404, {"error": "Not found"})
        if not self.ours(self.headers.get("Origin", "")):
            return self.reply(403, {"error": "This address may not ask."})
        wait = wait_for(self.client_address[0])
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

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--host", default="127.0.0.1")
    args.add_argument("--port", type=int, default=5051)
    args.add_argument("--allow", action="append", default=[], help="also answer this web address")
    options = args.parse_args()
    allowed.update(options.allow)
    print(f"Captions on http://{options.host}:{options.port}  (Ctrl C to stop)")
    ThreadingHTTPServer((options.host, options.port), Handler).serve_forever()
