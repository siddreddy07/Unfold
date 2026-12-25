import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Pause } from '../common';
import { useClock } from '../useClock';
import './works.css';

interface Who { name: string; cost: string; note: string }
/** What the app itself says about each one (see PROVIDERS in ai/providers.ts and SERVICES in ai/tts.ts). */
const DRAW: Who[] = [
  { name: 'Groq', cost: 'Free tier', note: 'Very fast, with tight limits on the free tier.' },
  { name: 'Gemini', cost: 'Free tier', note: 'On the free tier, Google uses what you send to improve its products.' },
  { name: 'OpenRouter', cost: 'Free models', note: 'About 50 free requests a day. Free models may log what you send.' },
  { name: 'Claude', cost: 'Paid', note: 'Use your own Anthropic key.' },
  { name: 'OpenAI', cost: 'Paid', note: 'Use your own OpenAI key.' },
  { name: 'OpenCode', cost: 'Free', note: 'No account. Runs through OpenCode on your computer.' },
];
const SPEAK: Who[] = [
  { name: 'Edge', cost: 'Free', note: 'Microsoft voices, through a small helper on your computer.' },
  { name: 'ElevenLabs', cost: 'Your key', note: 'Expressive voices. Its v4 model can sound curious, calm or warm.' },
  { name: 'Deepgram', cost: 'Your key', note: 'Clear Aura voices, asked for straight from your browser.' },
];
/** Their own marks, mostly from LobeHub's icon set (MIT). The logos belong to their owners. */
const logo = (name: string) => `${import.meta.env.BASE_URL}providers/${name.toLowerCase().replace(' ', '')}.svg`;
const EACH = 3.6;
const DOCS = `${import.meta.env.BASE_URL}docs`;
/** A short list goes round twice, so that the one changing sides does it out of sight. */
const slots = (list: Who[]) => (list.length < 5 ? list.length * 2 : list.length);

export function Works() {
  const [drawer, setDrawer] = useState(0), [voice, setVoice] = useState(0);
  const box = useRef<HTMLElement>(null), seconds = useRef(0);
  // The two drums take turns: the second moves half a beat after the first.
  const turns = useRef([{ from: 0, lag: 0, held: false }, { from: 0, lag: EACH / 2, held: false }]);
  const clock = useClock((t) => {
    seconds.current = t;
    if (!clock.moves) return;
    [[DRAW, setDrawer], [SPEAK, setVoice]].forEach((pair, i) => {
      const [list, set] = pair as [Who[], (n: number) => void], turn = turns.current[i];
      if (!turn.held) set(Math.floor((t + turn.from + turn.lag) / EACH) % slots(list));
    });
  }, EACH, box);
  // A choice starts its own turn from the beginning, so it is not snatched away.
  const choose = (drum: number, set: (n: number) => void) => (i: number) => {
    const turn = turns.current[drum];
    turn.from = i * EACH - seconds.current - turn.lag;
    set(i);
  };
  const hold = (drum: number) => (on: boolean) => { turns.current[drum].held = on; };
  const draws = DRAW[drawer], speaks = SPEAK[voice % SPEAK.length];

  return (
    <section id="works" className="h-screen h-works" ref={box} data-still={clock.paused || undefined}>
      <h2>Works with your AI</h2>

      <div className="h-sentence">
        <Drum label="Who draws" list={DRAW} who={drawer} set={setDrawer} choose={choose(0, setDrawer)} hold={hold(0)} />
        <div className="h-say">
          <p className="h-verb">
            <span className="h-drawn">draws it.
              {/* Drawn again each time, the way the app draws. */}
              <svg key={drawer} viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M4 13C52 8 96 15 150 10s96-4 146 1c-30 2-66 3-92 6" /></svg>
            </span>
          </p>
          <Note key={draws.name} who={draws} />
        </div>
      </div>

      <div className="h-sentence">
        <Drum label="Who explains" list={SPEAK} who={voice} set={setVoice} choose={choose(1, setVoice)} hold={hold(1)} />
        <div className="h-say">
          {/* Underlined a word at a time, the way the app's captions follow the voice. */}
          <p className="h-verb h-spoken" key={voice}><span>explains</span> <span>it.</span></p>
          <Note key={speaks.name} who={speaks} />
        </div>
      </div>

      <div className="h-works-foot">
        <a className="h-doclink" href={DOCS}>Read the setup docs</a>
        <Pause {...clock} />
      </div>
    </section>
  );
}

const Note = ({ who }: { who: Who }) => <p className="h-note"><b>{who.cost}</b>{who.note}</p>;

/** Names set huge on a drum: the one facing you is lit, its neighbours roll away above and below. */
function Drum({ label, list, who, set, choose, hold }: { label: string; list: Who[]; who: number; set(i: number): void; choose(i: number): void; hold(on: boolean): void }) {
  const n = slots(list), half = Math.floor((n - 1) / 2);
  // Taken hold of with the mouse, the drum turns with it. A finger is left to scroll the page.
  const grip = useRef<{ y: number; who: number; step: number; moved: boolean } | null>(null);
  const dragged = useRef(false), over = useRef(false);
  const [drag, setDrag] = useState<number | null>(null);
  const take = (e: PointerEvent<HTMLUListElement>) => {
    if (e.pointerType === 'touch' || e.button) return;
    dragged.current = false;
    grip.current = { y: e.clientY, who, step: e.currentTarget.querySelector('li')!.offsetHeight, moved: false };
  };
  const turn = (e: PointerEvent<HTMLUListElement>) => {
    const g = grip.current;
    if (!g) return;
    const far = e.clientY - g.y;
    // A few pixels is still a click on a name.
    if (!g.moved && Math.abs(far) < 6) return;
    if (!g.moved) { g.moved = dragged.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
    const steps = far / g.step, whole = Math.round(steps);
    set((((g.who - whole) % n) + n) % n);
    setDrag(steps - whole);
  };
  const release = () => {
    if (!grip.current) return;
    const { moved } = grip.current;
    grip.current = null;
    setDrag(null);
    if (moved) choose(who);
  };

  return (
    <ul className="h-drum" aria-label={label} data-dragging={drag !== null || undefined} onPointerDown={take} onPointerMove={turn} onPointerUp={release} onPointerCancel={release} onDragStart={(e) => e.preventDefault()}
      onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); } }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { over.current = true; hold(true); } }}
      onPointerLeave={() => { if (over.current) { over.current = false; hold(false); choose(who); } }}>
      {Array.from({ length: n }, (_, i) => {
        const p = list[i % list.length], copy = i >= list.length;
        // How far round the drum from the front: 0 faces you, the far side is out of sight.
        const d = ((i - who + n + half) % n) - half;
        return (
          <li key={i} data-d={d} aria-hidden={copy || undefined} style={{ '--d': d + (drag ?? 0) } as CSSProperties}>
            <button type="button" tabIndex={copy ? -1 : undefined} aria-pressed={p === list[who % list.length]} onClick={() => choose(i)}>
              <img src={logo(p.name)} alt="" width="64" height="64" /><span>{p.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
