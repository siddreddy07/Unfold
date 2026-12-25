import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { Pause } from '../common';
import { useClock } from '../useClock';
import './works.css';

/** What the app itself says about each one (see PROVIDERS in ai/providers.ts). */
const PROVIDERS = [
  { name: 'Groq', cost: 'Free tier', note: 'Very fast, with tight limits on the free tier.' },
  { name: 'Gemini', cost: 'Free tier', note: 'On the free tier, Google uses what you send to improve its products.' },
  { name: 'OpenRouter', cost: 'Free models', note: 'About 50 free requests a day. Free models may log what you send.' },
  { name: 'Claude', cost: 'Paid', note: 'Use your own Anthropic key.' },
  { name: 'OpenAI', cost: 'Paid', note: 'Use your own OpenAI key.' },
  { name: 'OpenCode', cost: 'Free', note: 'No account. Runs through OpenCode on your computer.' },
];
const N = PROVIDERS.length;
/** Their own marks, from @lobehub/icons-static-svg (MIT). The logos belong to their owners. */
const logo = (name: string) => `${import.meta.env.BASE_URL}providers/${name.toLowerCase().replace(' ', '')}.svg`;
const EACH = 3.2;
const DOCS = `${import.meta.env.BASE_URL}docs`;

export function Works() {
  const [who, setWho] = useState(0);
  const box = useRef<HTMLElement>(null), from = useRef(0), seconds = useRef(0), held = useRef(false);
  const clock = useClock((t) => {
    seconds.current = t;
    if (clock.moves && !held.current) setWho(Math.floor((t + from.current) / EACH) % N);
  }, EACH * N, box);
  // A choice starts its own turn from the beginning, so it is not snatched away.
  const choose = (i: number) => { from.current = i * EACH - seconds.current; setWho(i); };
  const now = PROVIDERS[who];

  // Taken hold of with the mouse, the drum turns with it. A finger is left to scroll the page.
  const grip = useRef<{ y: number; who: number; step: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const [drag, setDrag] = useState<number | null>(null);
  const hold = (e: PointerEvent<HTMLUListElement>) => {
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
    setWho((((g.who - whole) % N) + N) % N);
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
    <section id="works" className="h-screen h-works" ref={box} data-still={clock.paused || undefined}>
      <div className="h-works-text">
        <h2>Works with <br />your AI</h2>
        <div className="h-works-now" key={who}>
          <b>{now.cost}</b>
          <p>{now.note}</p>
        </div>
        <div className="h-works-foot">
          <a className="h-doclink" href={DOCS}>Read the setup docs</a>
          <Pause {...clock} />
        </div>
      </div>
      <ul className="h-drum" data-dragging={drag !== null || undefined} onPointerDown={hold} onPointerMove={turn} onPointerUp={release} onPointerCancel={release} onDragStart={(e) => e.preventDefault()}
        onClickCapture={(e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); } }}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') held.current = true; }}
        onPointerLeave={() => { if (held.current) { held.current = false; choose(who); } }}>
        {PROVIDERS.map((p, i) => {
          // How far round the drum from the front: -2 above, 0 facing you, 3 round the back.
          const d = ((i - who + N + 2) % N) - 2;
          return (
            <li key={p.name} data-d={d} style={{ '--d': d + (drag ?? 0) } as CSSProperties}>
              <button type="button" aria-pressed={d === 0} onClick={() => choose(i)}>
                <img src={logo(p.name)} alt="" width="64" height="64" /><span>{p.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
