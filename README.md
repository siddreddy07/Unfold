<img src="public/share.jpg" alt="Unfold: say it, watch it unfold." width="100%">

# Unfold

[![MIT licence](https://img.shields.io/badge/licence-MIT-2d58cc)](LICENSE)

A free, open source whiteboard for desktop browsers. Say what you want and it draws the diagram, then explains it out loud. You can also draw with a mouse and keyboard, or with your hand in front of a webcam.

**Try it: [unfold-board.vercel.app](https://unfold-board.vercel.app)**

Boards, keys and history stay in your browser. No account. The only server parts are the contact page and anonymous usage counts (see [Privacy](#privacy)).

## What it does

- Rectangle, circle, diamond, line, arrow, pencil, text, eraser.
- Pencil strokes that look like a box, circle, diamond or line are tidied up. **Keep my line** (or undo) brings the stroke back. Hold Alt to skip it.
- Arrows stay attached to the shapes they join.
- Boards are saved in your browser (IndexedDB) and export to PNG, SVG or `.unfold.json`.
- Three dark canvases (Graphite, Chalkboard, Midnight).
- Voice diagrams: hold `` ` `` and describe a flow or an architecture.
- Explain: press `X` and the board is explained with captions, and a voice if you run the helper.
- Creases: explanations in the style of a teacher, learned from the captions of their YouTube videos.
- Press `?` for shortcuts.

## Set up

You need Node.js 22.12 or newer.

```sh
npm install
npm run dev
```

Then open http://localhost:5173/canvas.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | The app, the voice, the captions helper and, if you chose it, OpenCode |
| `npm run app` | The app alone |
| `npm run voice` | The voice helper alone |
| `npm run transcripts` | The captions helper alone |
| `npm run build` | Type check, then build into `dist/` |
| `npm run preview` | Serve the build |
| `npm test` | Unit tests |
| `npm run e2e` | Browser tests, against `dist/` |

| Service | Port | Needed for | Without it |
|---|---|---|---|
| App | 5173 | Everything | Nothing runs |
| Voice | 5050 | Spoken explanations | Captions only |
| Captions | 5051 | Creases learning from YouTube | No new Creases |
| OpenCode | 4096 | Free AI with no account | Add an API key in Settings |

### Leaving a service out

```sh
npm run dev -- --no-voice       # captions only, no sound
npm run dev -- --no-captions    # no Creases from YouTube
npm run dev -- --ai other       # no OpenCode: you use your own API key
npm run dev -- --ask            # ask which AI again
npm run dev -- --port 3000      # another port for the app
npm run dev -- --new-password   # a new OpenCode password
```

The choice of AI is remembered in `.unfold/`. `npm run dev -- --help` lists the options.

### What to watch in the terminal

| You see | What it means | What to do |
|---|---|---|
| `[voice] speaking failed: …` | Microsoft's voice could not be reached | Check the internet; `pip install -U edge-tts` |
| `[captions] …` | That video's captions could not be read | Try another video; `pip install -U youtube-transcript-api` |
| `not started. Install it first: …` | A Python package is missing | Run the `pip install` it names, or ignore it if you do not need that service |
| `OpenCode stopped.` | OpenCode closed with an error | Read the lines under it |
| `already running on port …` | It was started before | Nothing. For OpenCode, stop the old one if the app refuses the password |
| `npm notice …`, `Re-optimizing dependencies` | Ordinary npm and Vite messages | Ignore |

In the app, failures are listed under **History**, then **Problems**.

With keys in `.env`, the development server writes contact notes to the real database, so delete anything you send as a test.

### Stopping

`Ctrl C` stops everything that window started. A service that was already running is left alone.

To stop one service and keep the rest, end whatever holds its port. For OpenCode (4096):

```powershell
# Windows PowerShell
Stop-Process -Id (Get-NetTCPConnection -LocalPort 4096 -State Listen).OwningProcess
```

```sh
# macOS and Linux
kill $(lsof -ti tcp:4096 -sTCP:LISTEN)
```

Use 5050 for the voice or 5051 for captions. The two share one process when they were started together by the one-line command below, so stopping either stops both.

### Python helpers

They need Python 3.10 or newer. Both are in one script, `public/unfold-helper.py`, which a hosted copy of the app serves too.

```sh
pip install edge-tts youtube-transcript-api
```

A visitor needs only [uv](https://docs.astral.sh/uv/) and one command, shown in the app under **Set up**, with a **Test** button to check it:

```sh
uv run https://your-app.example/unfold-helper.py --allow https://your-app.example
```

Add `--opencode` to start OpenCode as well (it needs Node.js). The first-visit tour copies a prompt that has your AI agent run it, and the app then fills in the OpenCode password itself. Only the address named with `--allow` can ask for it.

Both helpers use unofficial services that can change or be blocked without notice. The voice uses [edge-tts](https://pypi.org/project/edge-tts/), which is not an official Microsoft API.

### Voice services

Explanations use the free Edge voices through the voice helper. You can instead choose **ElevenLabs** or **Deepgram** in **Settings** (the **Explanation voice** tab) or from the player's voice menu, add your own key, **Save** it and press **Use**. They are called straight from the browser, so they also work on a hosted site without the voice helper. A lesson opens paused, so credits are spent only once you play it: listening to a voice sample in Settings is free, and sentences already spoken are kept in your browser, so a replay costs nothing.

### AI

Voice diagrams, Explain and Creases need the internet and one of:

- an API key from Groq, Gemini, OpenRouter, Claude or OpenAI, typed into the app, or
- [OpenCode](https://opencode.ai) running on your computer. `npm run dev` can start it for you.

## Pages

| Address | Page |
|---|---|
| `/` | Homepage |
| `/docs` | Docs |
| `/canvas` | The whiteboard (desktop only) |
| `/soon` | What is coming next |
| `/contact` | Ideas, testimonials and help |

## Privacy

Drawing and saving happen in your browser. Other things leave it only when you use these:

- **AI features:** your words, the labels on the board and, for Creases, part of a video's captions go to the AI provider you choose.
- **Speech:** recognised on your computer where the browser supports it. Where the browser cannot, online recognition is used, and your voice goes to the browser's maker, such as Google or Microsoft.
- **Voice:** caption sentences are sent to be spoken: to Microsoft through the voice helper, or to ElevenLabs or Deepgram if you choose one.
- **Creases:** the video is looked up on YouTube.
- **Contact page:** a note you send is stored in the site's database. A testimonial is shown publicly with the name you give.
- **Counts:** the live site keeps anonymous totals: visits, who is online (a random id), how many different visitors there have been (your connection and browser, scrambled and only added to a counter), and how often features are used or fail. Never board text, words you speak or keys.
- **Camera:** off until you turn it on (`C`). Frames are processed in memory and are never saved or sent. The preview shows you as you are, so hide it (`Shift+C`) before sharing your screen.

## Build and host

```sh
npm run build      # static site in dist/
npm run preview    # serve the build
```

Serve `dist/` over HTTPS (or `localhost`), and send `/docs`, `/canvas`, `/soon` and `/contact` to `index.html`.

**The free voice and Creases run on each visitor's own computer**, through the helper above. Without it, lessons play as captions unless the visitor adds an ElevenLabs or Deepgram key. To host the voice yourself instead:

1. Run `python public/unfold-helper.py --only voice --host 0.0.0.0 --allow https://your-app.example` and serve it over HTTPS.
2. Build the app with `VITE_VOICE_URL=https://your-voice.example`.
3. Add that address to `connect-src` in `index.html`.

The voice server has no login, and its origin check does not stop clients that are not browsers. Add real protection before public use, and tell visitors that sentences go to Microsoft. For real public users, use an official speech service instead of `edge-tts`.

The captions helper works the same way, with `VITE_TRANSCRIPT_URL`.

### The site's server routes

`api/` holds small Vercel functions: contact notes (MongoDB), testimonials and counts (Upstash Redis), and the maker's dashboard at `/admin-login` (set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `ADMIN_SECRET`). Set `DB_URL`, `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. `ADMIN_SECRET` or `MY_IPS` keeps your own visits out of the counts. Without them the whiteboard works as usual; only the contact page and counts do not.

## Built with

Vite, React, TypeScript, plain CSS and canvas 2D. Hand tracking by [MediaPipe](https://developers.google.com/mediapipe), faces by [Winkfold](https://winkfold.akoder.xyz).

## Contributing

Issues and pull requests are welcome. Run the tests below before opening one.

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

[MIT](LICENSE). Use it, change it and share it; keep the copyright notice.

Made by [Siddharth Reddy](https://siddharth-reddy.cv). Updates on [X](https://x.com/siddreddy007).
