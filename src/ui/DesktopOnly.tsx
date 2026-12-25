/** What phones and tablets get: Unfold needs a big screen and a keyboard, so this says so and passes the link on. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './desktop-only.css';

/** A narrow window, or a touch screen with no pointer to hover with. */
const SMALL = '(max-width: 899px), (pointer: coarse) and (hover: none)';
const CAPTION = ['It', 'all', 'unfolds', 'on', 'a', 'computer.'];

export function DesktopOnly() {
  const [small, setSmall] = useState(() => matchMedia(SMALL).matches);
  useEffect(() => {
    const query = matchMedia(SMALL), change = () => setSmall(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return small ? <Gate /> : null;
}

/** One open-and-close of the laptop. Every part runs on this one clock, so nothing drifts apart. */
const LOOP = 10_000;

/** Holds `from` until `start`, reaches `to` at `end` (both parts of the loop), and holds that. */
function beat(el: Element, start: number, end: number, from: Keyframe, to: Keyframe, easing = 'ease-in-out') {
  return [{ ...from, offset: 0 }, { ...from, offset: start, easing }, { ...to, offset: end }, { ...to, offset: 1 }];
}

/** Opens the lid, draws the board, reads the caption, closes. Returns the way to stop. */
function play(root: HTMLElement): () => void {
  const running: Animation[] = [];
  const run = (selector: string, frames: (el: Element, i: number) => Keyframe[]) =>
    root.querySelectorAll(selector).forEach((el, i) => running.push(el.animate(frames(el, i), { duration: LOOP, iterations: Infinity, fill: 'both' })));
  const shut = { transform: 'rotateX(-86deg)' }, open = { transform: 'rotateX(0deg)' };
  run('.lid', () => [
    { ...shut, offset: 0 }, { ...shut, offset: 0.04, easing: 'cubic-bezier(0.45, 0, 0.15, 1)' },
    { ...open, offset: 0.2 }, { ...open, offset: 0.83, easing: 'cubic-bezier(0.6, 0, 0.3, 1)' },
    { ...shut, offset: 0.97 }, { ...shut, offset: 1 },
  ]);
  // The screen is dark while the lid moves. What is drawn on it starts over behind that dark.
  run('.shade', () => [
    { opacity: 1, offset: 0 }, { opacity: 1, offset: 0.14 }, { opacity: 0, offset: 0.22 },
    { opacity: 0, offset: 0.8 }, { opacity: 1, offset: 0.86 }, { opacity: 1, offset: 1 },
  ]);
  run('.glow', () => [{ opacity: 0, offset: 0 }, { opacity: 0, offset: 0.1 }, { opacity: 1, offset: 0.26 }, { opacity: 1, offset: 0.8 }, { opacity: 0, offset: 0.97 }, { opacity: 0, offset: 1 }]);
  // Shape, arrow, shape, arrow, shape.
  run('.ink', (el, i) => {
    const at = 0.22 + i * 0.07;
    return [
      { strokeDashoffset: 1, opacity: 0, offset: 0 }, { strokeDashoffset: 1, opacity: 0, offset: at },
      { strokeDashoffset: 0.98, opacity: 1, offset: at + 0.004, easing: 'ease-in-out' },
      { strokeDashoffset: 0, opacity: 1, offset: at + 0.065 }, { strokeDashoffset: 0, opacity: 1, offset: 1 },
    ];
  });
  run('.word', (el, i) => beat(el, 0.25 + i * 0.14, 0.3 + i * 0.14, { opacity: 0 }, { opacity: 1 }));
  run('.subtitle i', (el, i) => beat(el, 0.57 + i * 0.033, 0.59 + i * 0.033, { opacity: 0.25 }, { opacity: 1 }));
  return () => running.forEach((a) => a.cancel());
}

/** A modal, so nothing behind it takes a tap or a key. */
function show(node: HTMLDialogElement | null) {
  if (!node || node.open) return;
  node.showModal();
  node.focus();
}

function Gate() {
  const laptop = useRef<HTMLDivElement>(null);
  // Before the first paint, so the open laptop never flashes. Without motion it simply stays open.
  useLayoutEffect(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined : play(laptop.current!)), []);
  const [copied, setCopied] = useState('');
  const link = location.origin + location.pathname;
  const copy = () => void (navigator.clipboard?.writeText(link) ?? Promise.reject(new Error()))
    .then(() => setCopied('Link copied'))
    .catch(() => setCopied('Press and hold the address below to copy it'));

  return (
    <dialog ref={show} className="gate" tabIndex={-1} aria-labelledby="gate-title" onCancel={(e) => e.preventDefault()} onClose={(e) => show(e.currentTarget)}>
      <div className="gate-body">
        <div ref={laptop} className="laptop" aria-hidden="true">
          <span className="glow" />
          <span className="lid">
            <span className="screen">
              <svg viewBox="0 0 300 180">
                <path className="ink one" pathLength="1" d="M22 40h74q6 0 6 6v30q0 6-6 6H22q-6 0-6-6V46q0-6 6-6z" />
                <path className="ink arrow one" pathLength="1" d="M106 62c14-2 26-2 40 1m-9-8 10 8-11 7" />
                <path className="ink two" pathLength="1" d="M191 36l38 27-38 28-39-28z" />
                <path className="ink arrow two" pathLength="1" d="M194 96c3 12 2 22-1 30m-7-9 7 10 8-9" />
                <path className="ink three" pathLength="1" d="M192 132c28 0 48 8 48 18s-20 18-48 18-48-8-48-18 20-18 48-18z" />
                <text className="word one" x="59" y="67">Idea</text>
                <text className="word two" x="191" y="69">Draw</text>
                <text className="word three" x="192" y="156">Learn</text>
              </svg>
              <span className="subtitle">
                {CAPTION.map((w, i) => <i key={w + i}>{w} </i>)}
              </span>
              <span className="shade" />
            </span>
          </span>
          <span className="base" />
        </div>

        <div className="gate-words">
          <img src="mark.svg" width="28" height="27" alt="Unfold" />
          <h1 id="gate-title">Open Unfold on a computer</h1>
          <p>Drawing, hand tracking and voice need a big screen, a keyboard and a mouse.</p>
          <div className="gate-actions">
            {'share' in navigator && <button className="btn primary" onClick={() => void navigator.share({ title: 'Unfold', url: link }).catch(() => {})}>Send to my computer</button>}
            <button className={'share' in navigator ? 'btn' : 'btn primary'} onClick={copy}>Copy link</button>
          </div>
          <p className="gate-link" role="status">{copied}<span>{link}</span></p>
          <p className="gate-wider">Already on one? Make this window wider.</p>
        </div>
      </div>
    </dialog>
  );
}
