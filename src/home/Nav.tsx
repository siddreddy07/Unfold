import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CANVAS, goTo } from './common';
import './nav.css';

const LINKS = [
  { id: 'explain', label: 'Explain' },
  { id: 'creases', label: 'Creases' },
  { id: 'hand', label: 'Hand' },
  { id: 'boards', label: 'Boards' },
  { id: 'works', label: 'Your AI' },
];
const DOCS = `${import.meta.env.BASE_URL}docs`;
const CONTACT = `${import.meta.env.BASE_URL}contact`;

/**
 * The app's notch, as the page's navigation. Wide at the top of the page; further down it closes to
 * the logo and the name of where you are, and opens again when you reach for it.
 */
export function Nav() {
  const [top, setTop] = useState(true);
  const [near, setNear] = useState(false);
  const [menu, setMenu] = useState(false);
  const [here, setHere] = useState('');
  const [over, setOver] = useState<string | null>(null);
  const [pill, setPill] = useState({ x: 0, w: 0 });
  const links = useRef<HTMLDivElement>(null), ring = useRef<SVGCircleElement>(null), bar = useRef<HTMLElement>(null);
  const open = top || near || menu;
  const at = over ?? here;

  useEffect(() => {
    const scroll = () => {
      setTop(scrollY < 80);
      // How far down the page, as a ring round the logo.
      ring.current!.style.strokeDashoffset = String(100 - (100 * scrollY) / Math.max(1, document.documentElement.scrollHeight - innerHeight));
      const mid = innerHeight / 2;
      setHere(LINKS.find(({ id }) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.top < mid && r.bottom > mid; })?.id ?? '');
    };
    const away = (e: PointerEvent) => { if (!bar.current!.contains(e.target as Node)) setMenu(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    scroll();
    addEventListener('scroll', scroll, { passive: true });
    addEventListener('pointerdown', away);
    addEventListener('keydown', esc);
    return () => { removeEventListener('scroll', scroll); removeEventListener('pointerdown', away); removeEventListener('keydown', esc); };
  }, []);

  // One highlight slides between links: under the pointer, or else under the section on screen.
  useLayoutEffect(() => {
    const place = () => {
      const a = links.current!.querySelector<HTMLElement>(`[data-id="${at}"]`);
      setPill(a ? { x: a.offsetLeft, w: a.offsetWidth } : (p) => ({ x: p.x, w: 0 }));
    };
    place();
    void document.fonts.ready.then(place);
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [at, open]);

  return (
    <header className="h-nav" ref={bar} data-open={open} data-menu={menu}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setNear(true); }} onPointerLeave={() => { setNear(false); setOver(null); }}
      onFocus={(e) => { if (e.target.matches(':focus-visible')) setNear(true); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setNear(false); }}>
      <a href={import.meta.env.BASE_URL} className="h-home" aria-label="Unfold, home">
        <svg className="h-ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="16.5" /><circle ref={ring} className="h-arc" cx="18" cy="18" r="16.5" pathLength="100" /></svg>
        {/* The logo, live: its right panel folds away as the notch closes, and under the pointer. */}
        <svg className="h-navmark" viewBox="72 96 368 352" aria-hidden="true">
          <g>
            <path className="h-n3" d="M328 96l112 48v280l-112-48z" />
            <path fill="#1b3a96" d="M200 168l128-72v280l-128 72z" />
            <path fill="#8faaf0" d="M72 120l128 48v280L72 400z" />
          </g>
        </svg>
        <b>Unfold</b>
      </a>

      <span className="h-here" aria-hidden="true" key={here}>{LINKS.find((l) => l.id === here)?.label ?? 'Unfold'}</span>

      <nav className="h-links" aria-label="On this page" ref={links}>
        <span className="h-pill" aria-hidden="true" style={{ translate: `${pill.x}px 0`, width: pill.w, opacity: pill.w ? 1 : 0 }} />
        {LINKS.map(({ id, label }) => (
          <button type="button" key={id} data-id={id} aria-current={id === here ? 'location' : undefined}
            onPointerEnter={() => setOver(id)} onClick={() => { setMenu(false); goTo(id); }}>{label}</button>
        ))}
        <a data-id="docs" href={DOCS} onPointerEnter={() => setOver('docs')}>Docs</a>
        <a data-id="contact" href={CONTACT} onPointerEnter={() => setOver('contact')}>Contact</a>
      </nav>

      <a className="h-cta" href={CANVAS}>Start drawing</a>
      <button type="button" className="h-burger" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}><i /><i /></button>
    </header>
  );
}
