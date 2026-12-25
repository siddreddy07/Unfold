import { useEffect, useRef } from 'react';

/** The logo's own panels (public/mark.svg). The left and middle ones never move. */
const LEFT = 'M72 120l128 48v280L72 400z';
const MIDDLE = 'M200 168l128-72v280l-128 72z';
/** The right one, as top left, top right, bottom right, bottom left: open, and folded back under the middle one. */
const OPEN = [[328, 96], [440, 144], [440, 424], [328, 376]];
const FOLDED = [[328, 96], [216, 159], [216, 439], [328, 376]];

/** How long the fold takes, and how long the open logo is left to be seen first. */
const FOLD_MS = 1800, HOLD_MS = 600;
/** In em, as in close.css: the logo's box (its folded width) and the margin after it. */
const MARK = 0.538, MARGIN = 0.415;
/** How far the open panel sticks out of that box, and the space seen after the logo, open and folded. */
const OVERHANG = MARK * 112 / 256, GAP = MARK + MARGIN - (MARK + OVERHANG), TIGHT = 0.05;
/** The share of the time the fold takes; the rest is the landing. */
const FOLDED_BY = 0.86;
const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

/** The logo beside "Unfold". Once in view its right panel folds back, and the logo becomes the U: "nfold". */
export function Fold() {
  const word = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const node = word.current!;
    const $ = <T extends Element = HTMLElement>(q: string) => node.querySelector<T>(q)!;
    const flap = $<SVGPolygonElement>('.h-flap'), dim = $<SVGPolygonElement>('.h-dim'), cast = $<SVGPathElement>('.h-cast'), logo = $('.h-logo-box'), letter = $('.h-u'), rest = $('.h-rest');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let fs = 0, wide = 0, frame = 0, shown = still ? 1 : 0, goal = shown, before = 0, wait = 0, here = false;

    // One clock drives everything, and every place is worked out from the folding edge, so the
    // spacing holds on every frame.
    const paint = (p: number) => {
      const k = ease(clamp(p / FOLDED_BY)), turn = Math.cos(Math.PI * k), swing = Math.sin(Math.PI * k), lift = swing * 46;
      const points = OPEN.map(([x, y], i) => {
        const tx = turn >= 0 ? 328 + (x - 328) * turn : 328 + (FOLDED[i][0] - 328) * -turn;
        const ty = turn >= 0 ? y : y + (FOLDED[i][1] - y) * -turn;
        return `${tx},${x === 328 ? ty : ty + (i === 1 ? -lift : lift)}`;
      }).join(' ');
      flap.setAttribute('points', points);
      dim.setAttribute('points', points);
      dim.style.opacity = String(swing * 0.55);
      cast.style.opacity = String(turn < 0 ? swing * 0.5 : 0);

      // How far the logo still reaches, the space after it, and what is left of the U.
      const edge = (MARK + Math.max(0, turn) * OVERHANG) * fs;
      const space = (GAP + (TIGHT - GAP) * k) * fs;
      const u = wide * Math.cos((Math.PI / 2) * k);
      const start = (MARK + OVERHANG + GAP) * fs + wide;
      const offset = (start - (edge + space + u)) / 2;
      // As the paper lands it gives a little.
      const land = clamp((p - FOLDED_BY) / (1 - FOLDED_BY)), give = Math.sin(land * Math.PI * 2) * (1 - land) * 0.05;
      logo.style.transform = `translate3d(${offset}px,0,0) scale(${1 - give},${1 + give * 0.4})`;
      // The U turns on its left side, as the panel turns on its own.
      letter.style.transform = `translate3d(${offset + edge + space - (MARK + MARGIN) * fs}px,0,0) scaleX(${wide ? u / wide : 1})`;
      letter.style.opacity = String(1 - k * k * k);
      rest.style.transform = `translate3d(${offset + edge + space + u - (MARK + MARGIN) * fs - wide}px,0,0)`;
    };

    const step = (now: number) => {
      // A slow frame is not allowed to jump the move ahead.
      const passed = before ? Math.min(now - before, 34) / FOLD_MS : 0;
      before = now;
      shown = goal > shown ? Math.min(goal, shown + passed) : Math.max(goal, shown - passed);
      paint(shown);
      frame = shown === goal ? 0 : requestAnimationFrame(step);
    };
    const go = (p: number, delay = 0) => {
      clearTimeout(wait);
      wait = window.setTimeout(() => {
        goal = still ? 1 : p;
        if (!frame && goal !== shown) { before = 0; frame = requestAnimationFrame(step); }
      }, delay);
    };
    const measure = () => { fs = parseFloat(getComputedStyle(node).fontSize); wide = letter.offsetWidth; paint(shown); };
    const watch = new IntersectionObserver(([e]) => {
      // All but a sliver must show before it starts; it opens again only after it has left the screen.
      if (e.intersectionRatio >= 0.95) { here = true; go(1, HOLD_MS); }
      else if (!e.isIntersecting) { here = false; go(0); }
    }, { threshold: [0, 0.95] });
    const size = new ResizeObserver(measure);
    measure();
    size.observe(node);
    void document.fonts.ready.then(measure);
    watch.observe(node);
    return () => {
      watch.disconnect(); size.disconnect(); clearTimeout(wait); cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <p className="h-fold" ref={word} role="img" aria-label="Unfold">
      <span className="h-logo-box" aria-hidden="true">
        <svg viewBox="72 96 256 352">
          <defs>
            <linearGradient id="fa" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#3763da" /><stop offset="1" stopColor="#132f88" /></linearGradient>
            <linearGradient id="fb" x1="0" y1="1" x2="1" y2="0"><stop stopColor="#0c1f62" /><stop offset="1" stopColor="#2249b8" /></linearGradient>
            <linearGradient id="fc" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#c9d8ff" /><stop offset="1" stopColor="#5d82e6" /></linearGradient>
          </defs>
          {/* Under the middle panel, so folding it back hides it. */}
          <polygon className="h-flap" fill="url(#fa)" />
          <polygon className="h-dim" fill="#02040c" opacity="0" />
          <path d={MIDDLE} fill="url(#fb)" />
          <path className="h-cast" d={MIDDLE} fill="#02040c" opacity="0" />
          <path d={LEFT} fill="url(#fc)" />
        </svg>
      </span>
      <span className="h-u" aria-hidden="true">U</span>
      <span className="h-rest" aria-hidden="true">nfold</span>
    </p>
  );
}
