# Unfold

Say it and watch it unfold.

A whiteboard for desktop browsers. Draw with a mouse and keyboard, with your hand in front of a webcam, or by saying what you want. Boards stay in your browser. No account, no backend, no tracking.

## What it does

- Rectangle, circle, diamond, line, arrow, pencil, text, eraser.
- Pencil strokes that look like a box, circle, diamond or line are tidied up. **Keep my line** (or undo) brings the stroke back. Hold Alt to skip it.
- Arrows stay attached to the shapes they join.
- Boards are saved in your browser (IndexedDB) and export to PNG, SVG or `.unfold.json`.
- Three dark canvases (Graphite, Chalkboard, Midnight).
- Voice diagrams: hold `` ` `` and describe a flow or an architecture.
- Explain: press `X` and the board is explained with captions, and a voice if you run the helper.
- Teachers: explanations in the style of a teacher, learned from the captions of their YouTube videos.
- Press `?` for shortcuts.

## Set up

You need Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:5173/canvas.

`npm run dev` starts the app and the two Python helpers below, if their packages are installed. The first time, it asks whether you will use OpenCode or another AI. `npm run dev -- --help` lists the options. `npm run app` starts the app alone.

### Optional Python helpers

They need Python 3.10 or newer.

```sh
pip install edge-tts youtube-transcript-api
```

| Helper | Alone | What it does |
|---|---|---|
| Voice, port 5050 | `npm run voice` | Speaks explanations. Without it they play as captions only. |
| Captions, port 5051 | `npm run transcripts` | Reads YouTube captions for teachers. |

Both use unofficial services that can change or be blocked without notice. The voice uses [edge-tts](https://pypi.org/project/edge-tts/), which is not an official Microsoft API.

### AI

Voice diagrams, Explain and Teachers need the internet and one of:

- an API key from Groq, Gemini, OpenRouter, Claude or OpenAI, typed into the app, or
- [OpenCode](https://opencode.ai) running on your computer. `npm run dev` can start it for you.

## Pages

| Address | Page |
|---|---|
| `/` | Homepage |
| `/docs` | Docs |
| `/canvas` | The whiteboard (desktop only) |
| `/soon` | What is coming next |

## Privacy

Drawing and saving happen in your browser. Other things leave it only when you use these:

- **AI features:** your words, the labels on the board and, for teachers, part of a video's captions go to the AI provider you choose.
- **Speech:** recognised on your computer where the browser supports it. Online recognition is used only if you allow it, and then your voice goes to Google or Microsoft.
- **Voice helper:** caption sentences are sent to Microsoft to be spoken.
- **Teachers:** the video is looked up on YouTube.
- **Camera:** off until you turn it on (`C`). Frames are processed in memory and are never saved or sent. The preview shows you as you are, so hide it (`Shift+C`) before sharing your screen.

## Build and host

```sh
npm run build      # static site in dist/
npm run preview    # serve the build
```

Serve `dist/` over HTTPS (or `localhost`), and send `/docs`, `/canvas` and `/soon` to `index.html`.

**Hosting `dist/` alone gives captions with no voice sound.** The voice is a separate server, and the app looks for it on each visitor's own computer. To host it:

1. Run `python scripts/voice-server.py --host 0.0.0.0 --allow https://your-app.example` and serve it over HTTPS.
2. Build the app with `VITE_VOICE_URL=https://your-voice.example`.
3. Add that address to `connect-src` in `index.html`.

The voice server has no login, and its origin check does not stop clients that are not browsers. Add real protection before public use, and tell visitors that sentences go to Microsoft. For real public users, use an official speech service instead of `edge-tts`.

The captions helper works the same way, with `VITE_TRANSCRIPT_URL`.

## Tests

```sh
npm test                        # unit tests
npx tsc --noEmit                # type check
npm run build
npm run e2e -- --workers=1      # Chrome, Edge and Firefox, against dist/
```

The end-to-end tests need Chrome and Edge installed, and `npx playwright install firefox`.

## Note for upgrades

`@mediapipe/tasks-vision` is pinned to **0.10.34**. Later releases report usage metrics to Google, which this app must not do. Check for that before upgrading.

## Licence

[MIT](LICENSE)
