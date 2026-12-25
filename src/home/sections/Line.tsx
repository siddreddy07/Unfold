import { useEffect, useRef, useState } from 'react';

/** "Say it" arrives as if spoken; "watch it draw" is then written. Pointing at it writes it again. */
export function Line() {
  const [seen, setSeen] = useState(false);
  const [run, setRun] = useState(0);
  const box = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const view = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); view.disconnect(); } }, { threshold: 0.8 });
    view.observe(box.current!);
    return () => view.disconnect();
  }, []);

  return (
    <h2 ref={box} className="h-line" data-wait={!seen || undefined} aria-label="Say it, watch it draw."
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setRun((n) => n + 1); }}>
      <span key={run} aria-hidden="true">
        <span className="h-line-said"><span>Say</span><span>it,</span></span>
        <svg viewBox="0 0 860 170">
          <text x="430" y="105">watch it draw.</text>
          <path pathLength="1" d="M120 140Q330 122 500 134T750 126" />
        </svg>
      </span>
    </h2>
  );
}
