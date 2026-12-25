import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { HELP, TOOLS } from '../../input/shortcuts';
import { CANVAS } from '../common';
import '../home.css';
import './docs.css';
import { Demo, hasDemo } from './demos';

const K = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>;
function Cmd({ children }: { children: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="d-cmd" onClick={() => void navigator.clipboard?.writeText(children).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
      <code>{children}</code><span>{done ? 'Copied' : 'Copy'}</span>
    </button>
  );
}

/* Every part of the canvas: what it is and how you use it, in a sentence or two. Only what the app does today. */
type Entry = [string, ReactNode];
const K2 = (...keys: string[]) => <>{keys.map((k) => <K key={k}>{k}</K>)}</>;
const TOPICS: { name: string; where: ReactNode; items: Entry[] }[] = [
  { name: 'Start', where: <>Unfold is a whiteboard you can draw on, talk to and listen to. It runs in the browser on your own computer, with no account. Drawing and saving work without internet.</>, items: [
    ['What you need', <>A computer with a keyboard. Install Node.js to run Unfold, and Python if you want spoken explanations and Creases. To speak your diagrams, your browser needs built-in speech recognition.</>],
    ['Setting it up', <>Open a terminal in the Unfold folder and install it once.<Cmd>npm install</Cmd><Cmd>pip install edge-tts youtube-transcript-api</Cmd></>],
    ['Running it', <>This one command starts the app and its helpers. The first time, it asks which AI you will use, then shows the address to open.<Cmd>npm run dev</Cmd></>],
  ] },
  { name: 'Canvas', where: <>This is where you draw, with a mouse and keyboard. The tools are on the board, and the less frequent settings sit behind the sliders button at the top.</>, items: [
    ['Drawing shapes', <>Pick a box, circle, diamond, arrow, pencil or text and drag on the board. An arrow drawn from one shape to another stays joined when you move them, and you can double-click a shape or arrow to write on it.</>],
    ['Tidy shapes', <>Draw a rough box or circle with the pencil and it becomes a clean one. If you preferred your own line, choose <b>Keep my line</b>, or hold {K2('Alt')} while drawing.</>],
    ['Changing how it looks', <>Select something to change its colour, fill, thickness, see-through level or font. The bottom bar changes the canvas colour, the dot grid and zoom.</>],
    ['Fixing mistakes', <>Undo and redo are at the top. If you clear the whole canvas by accident, you have 8 seconds to bring it back.</>],
  ] },
  { name: 'Talk', where: <>Instead of drawing each box yourself, you can describe the diagram and let your AI draw it. It needs a microphone, internet and a connected AI.</>, items: [
    ['Speaking a diagram', <>Hold the {K2('`')} key, or press the black bar at the top, and describe the steps in order. When you let go, the boxes and arrows are drawn one by one.</>],
    ['What to say', <>Talk the way you would explain it to a friend, for example “a user signs in, we check the password, then we start a session”.</>],
    ['Changing the drawing', <>Hold the key again and say what to add, remove or rename. {K2('Esc')} cancels while it is listening or drawing.</>],
    ['How your speech becomes text', <>Unfold uses the speech recognition built into your browser. Your words appear live while you hold the key, and when you let go, your AI gets that text, not the sound.</>],
    ['On your computer or online', <>If your browser has a speech model for your language, this happens on your computer. The browser may need to download it first: wait a minute and try again. If there is no model, open the settings with {K2('···')}, turn on <b>Allow online speech recognition</b> and press <b>Save</b>. Your voice then goes to your browser’s maker, such as Google for Chrome or Microsoft for Edge. It stays off until you turn it on.</>],
    ['If it still cannot hear you', <>Allow the microphone for the page. Some browsers have no speech recognition at all, and the online switch cannot add it. It is built into the browser, so there is nothing to download.</>],
  ] },
  { name: 'AI settings', where: <>Choose which AI reads your words and writes explanations. Point at the black bar, press {K2('···')}, make your choice and press <b>Save</b>.</>, items: [
    ['Picking an AI', <>You can use Groq, Gemini, OpenRouter, Claude, OpenAI, or OpenCode running on your computer. Some have free plans; free plans may keep what you send.</>],
    ['Adding your key', <>A key is a password from the AI company’s website. Paste it once; it stays in your browser. OpenCode needs no key, only the password it prints when it starts.</>],
    ['Online speech recognition', <>Only for when your browser cannot turn speech into text on your computer. It is off by default, and turning it on sends your voice to your browser’s maker while you hold the key. <b>Talk</b> explains it fully.</>],
  ] },
  { name: 'Explain', where: <>Unfold can talk you through a diagram, lighting up each box as it goes. Press <b>Explain</b> on the canvas, or {K2('X')}.</>, items: [
    ['Choosing what to explain', <>With one diagram it starts straight away. If the board has several, or you selected only part of one, it asks which you mean.</>],
    ['While it plays', <>Nothing is spoken until you press {K2('Space')}. The same key pauses, the arrow keys go back and forward, {K2('M')} mutes and {K2('S')} changes the speed. You can also copy the words, and with the free voices pick another one.</>],
    ['Replaying', <>The script is saved with the board, so playing it again costs nothing. Press <b>New script</b> only when you want it written again.</>],
    ['No sound', <>If you see the words but hear nothing, the voice helper is not running. Starting Unfold with <code>npm run dev</code> starts it.</>],
  ] },
  { name: 'Creases', where: <>A Crease is one person’s way of teaching. If there is someone whose lessons you follow easily, explanations can use their words and pace. It does not copy their voice. Open it with the Creases button at the top.</>, items: [
    ['Adding a Crease', <>Paste a YouTube link, give them a name and pick a face. The video needs captions and must be 15 minutes or shorter. You can keep 3 Creases, each learned from up to 3 videos.</>],
    ['Using one', <>Choose a Crease and press Explain as usual. Choose them again to go back to the normal way.</>],
    ['Correcting them', <>You can see what was learned: how they open and explain and the phrases they repeat. Remove anything wrong, or press <b>Read again</b>.</>],
    ['Your own rules', <>Write up to 10 lines of what they should always or never do. Your rules come before what was learned.</>],
  ] },
  { name: 'Hand', where: <>With a webcam you can draw in the air. Press {K2('C')} and allow the camera. The video is processed on your computer and never sent.</>, items: [
    ['Gestures', <>One raised finger draws and two fingers move without drawing. Pinch to grab a shape, hold an open palm to move the board, and make a fist to stop.</>],
    ['The camera view', <>A small preview shows your hand and face. {K2('Shift', 'C')} hides it while the camera stays on, which is useful when sharing your screen.</>],
  ] },
  { name: 'History', where: <>Every board keeps a record of what you asked for and what it cost. Open it with <b>History</b> on the black bar.</>, items: [
    ['Each diagram', <>A card shows the drawing, the words you said, which AI was used and when. Press the picture to jump to it on the board.</>],
    ['Tokens', <>Tokens are how AI companies measure use. You see them for drawing and for explaining, and the <b>SRT</b> button breaks them into what was sent and written back.</>],
    ['Captions', <>Read an explanation again or download it as an SRT subtitle file. Its timings are estimates.</>],
    ['Problems', <>If something failed, it is listed here with the step where it happened, ready to copy.</>],
  ] },
  { name: 'Boards', where: <>Each drawing lives on its own board. Open the list with the boards button at the top left, or {K2('Ctrl', 'O')}.</>, items: [
    ['Saving', <>Boards save themselves in your browser. You can start new ones, search by name, rename, copy and delete them.</>],
    ['Sharing and backup', <><b>Export</b> gives a PNG picture, an SVG drawing or a board file. A board file can be imported again, so keep one for anything important.</>],
  ] },
  { name: 'Your data', where: <>Everything is kept in this browser on your computer. To see it, press the sliders button and then <b>Your data</b>.</>, items: [
    ['Deleting', <>You can remove one board’s history, a whole board, a saved key, or everything at once. Deleted things cannot be brought back.</>],
    ['What leaves your computer', <>Your words and box text go to your AI. Sentences read aloud go to Microsoft, ElevenLabs or Deepgram, whichever voice you use, and the video link for a Crease goes to YouTube. Drawing and the camera send nothing.</>],
  ] },
  { name: 'Shortcuts', where: <>{K2('?')} on the canvas.</>, items: [...TOOLS.map((t): Entry => [t.name, <K>{t.key}</K>]), ...HELP.map(([what, keys]): Entry => [what, <K>{keys}</K>])] },
];

/** Where a link's line rests, how much the pointer adds, and how far it reaches. */
const REST = 16, PULL = 34, REACH = 110;

/** The topics, each with a line that grows as the pointer comes near it. */
function Side({ at, open }: { at: number; open(i: number): void }) {
  const list = useRef<HTMLUListElement>(null);
  const near = (y: number | null) => {
    list.current!.querySelectorAll<HTMLElement>('button').forEach((b) => {
      const r = b.getBoundingClientRect();
      const k = y === null ? 0 : Math.max(0, 1 - Math.abs(y - (r.top + r.height / 2)) / REACH);
      // Squared, so only the nearest few stand out.
      b.style.setProperty('--near', String(k * k));
    });
  };
  return (
    <ul ref={list} onPointerMove={(e) => e.pointerType === 'mouse' && near(e.clientY)} onPointerLeave={() => near(null)}
      style={{ '--rest': `${REST}px`, '--pull': `${PULL}px` } as CSSProperties}>
      {TOPICS.map((t, i) => (
        <li key={t.name}><button type="button" aria-current={i === at ? 'page' : undefined} onClick={() => open(i)}><i aria-hidden="true" />{t.name}</button></li>
      ))}
    </ul>
  );
}

export function Docs() {
  const [at, setAt] = useState(0);
  const [menu, setMenu] = useState(false);
  // Phones show a topic's text or its demo, not one stacked on the other.
  const [trying, setTrying] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const side = useRef<HTMLElement>(null);
  const topic = TOPICS[at];

  const open = (i: number) => {
    if (menu) toggle.current?.focus({ preventScroll: true });
    setAt(i); setMenu(false); setTrying(false); scrollTo({ top: 0, behavior: 'instant' });
  };
  const after = TOPICS[at + 1];

  // The topic list on phones and tablets: takes the keyboard when it opens, and Esc puts it back.
  useEffect(() => {
    if (!menu) return;
    side.current?.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); toggle.current?.focus(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [menu]);

  return (
    <div className="h d">
      <div className="d-fade d-fade-top" aria-hidden="true" />
      <header className="d-top">
        <a href={import.meta.env.BASE_URL} className="h-logo"><img src={`${import.meta.env.BASE_URL}mark.svg`} width="24" height="23" alt="" />Unfold <span>Docs</span></a>
        <a className="h-button h-small" href={CANVAS}>Start drawing</a>
      </header>
      {/* Phones and tablets move between topics from here, within reach of a thumb. */}
      <div className="d-bar">
        <button type="button" aria-label="Previous topic" disabled={!at} onClick={() => open(at - 1)}>‹</button>
        <button ref={toggle} type="button" className="d-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>{topic.name}<small>{at + 1} of {TOPICS.length}</small></button>
        <button type="button" aria-label="Next topic" disabled={!after} onClick={() => open(at + 1)}>›</button>
      </div>
      {menu && <div className="d-shade" aria-hidden="true" onClick={() => setMenu(false)} />}
      <nav ref={side} className="d-side" data-open={menu} aria-label="Topics"><Side at={at} open={open} /></nav>

      {/* The key replays the entrance for each topic. */}
      <main className="d-main" key={at} data-view={trying ? 'try' : 'read'}>
        <h1>{topic.name}</h1>
        <p className="d-where">{topic.where}</p>
        {hasDemo(topic.name) && (
          <div className="d-view" role="group" aria-label="Show">
            <button type="button" aria-pressed={!trying} onClick={() => setTrying(false)}>Read</button>
            <button type="button" aria-pressed={trying} onClick={() => setTrying(true)}>Try it</button>
          </div>
        )}
        <Demo topic={topic.name} />
        <dl data-keys={topic.name === 'Shortcuts' || undefined}>
          {topic.items.map(([title, text], i) => <div key={title} data-tool={(topic.name === 'Shortcuts' && i < TOOLS.length) || undefined}><dt>{title}</dt><dd>{text}</dd></div>)}
        </dl>
        {after && <button type="button" className="d-next" onClick={() => open(at + 1)}>Next: {after.name}</button>}
      </main>
      <div className="d-fade d-fade-bottom" aria-hidden="true" />
    </div>
  );
}
