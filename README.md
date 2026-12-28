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

`npm run dev` starts the app and the two Python helpers below, if their packages are installed. The first time, it asks whether you will use OpenCode or another AI. `npm run dev -- --help` lists the options. `npm run app` starts the app alone.

### Optional Python helpers

They need Python 3.10 or newer. Both are in one script, `public/unfold-helper.py`, which a hosted copy of the app serves too. A visitor needs only [uv](https://docs.astral.sh/uv/) and one command, shown in the app under **Set up**, with a **Test** button to check it:

```sh
uv run https://your-app.example/unfold-helper.py --allow https://your-app.example
```

```sh
pip install edge-tts youtube-transcript-api
```

| Helper | Alone | What it does |
|---|---|---|
| Voice, port 5050 | `npm run voice` | Speaks explanations. Without it they play as captions only. |
| Captions, port 5051 | `npm run transcripts` | Reads YouTube captions for Creases. |

Both use unofficial services that can change or be blocked without notice. The voice uses [edge-tts](https://pypi.org/project/edge-tts/), which is not an official Microsoft API.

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
- **Counts:** the live site keeps anonymous totals: visits, who is online (a random id, nothing about you), and how often features are used or fail. Never board text, words you speak or keys.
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
