"""The voice for Unfold's explanations: Microsoft Edge's voices, through the edge-tts package.

    pip install edge-tts
    python scripts/voice-server.py                                   # for the app on this computer
    python scripts/voice-server.py --allow https://your-site.example # also for a hosted copy

The sentences it is given are sent to Microsoft to be spoken. edge-tts uses the service behind
Edge's "Read aloud", which is not an offered API: it can change or stop without notice.
"""
import argparse, asyncio, base64, json, re, time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import edge_tts

VOICES = re.compile(r"^en-[A-Z]{2}-[A-Za-z]+Neural$")
LOCAL = re.compile(r"^http://(localhost|127\.0\.0\.1)(:\d+)?$")
LONGEST = 400          # characters in one sentence
PER_MINUTE = 40        # sentences, for each visitor
allowed: set[str] = set()
seen: dict[str, deque] = {}


async def speak(text: str, voice: str):
    audio, words = bytearray(), []
    async for part in edge_tts.Communicate(text, voice, boundary="WordBoundary").stream():
        if part["type"] == "audio":
            audio += part["data"]
        elif part["type"] == "WordBoundary":
            # Offsets are in units of 100 nanoseconds.
            words.append([part["offset"] / 1e7, part["text"]])
    return bytes(audio), words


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
        # Other web pages open in the same browser must not be able to use this.
        if self.path != "/speak" or not self.ours(self.headers.get("Origin", "")):
            return self.reply(403, {"error": "not allowed"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 4096:
                raise ValueError
            ask = json.loads(self.rfile.read(size))
            text, voice = str(ask["text"]).strip(), str(ask["voice"])
            if not text or len(text) > LONGEST or not VOICES.match(voice):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "bad request"})
        wait = wait_for(self.client_address[0])
        if wait:
            return self.reply(429, {"error": "too many"}, {"Retry-After": str(wait)})
        try:
            audio, words = asyncio.run(asyncio.wait_for(speak(text, voice), 20))
        except Exception as error:  # the service is outside our control
            print(f"[voice] speaking failed: {type(error).__name__}: {error}", flush=True)
            return self.reply(502, {"error": "voice failed"})
        self.reply(200, {"audio": base64.b64encode(audio).decode(), "words": words})

    def log_message(self, *args):
        pass  # what is being explained stays out of the terminal


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=5050)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--allow", action="append", default=[], help="address of a hosted copy of the app")
    args = parser.parse_args()
    allowed.update(a.rstrip("/") for a in args.allow)
    print(f"Unfold voice on http://{args.host}:{args.port}  (Ctrl C to stop)")
    ThreadingHTTPServer((args.host, args.port), Handler).serve_forever()
