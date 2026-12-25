import { useEffect, useRef, useState } from 'react';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Calls `tick` with the seconds played. It runs only while `box` is on screen and not paused.
 * With reduced motion it is called once, with the end.
 */
export function useClock(tick: (seconds: number) => void, end: number, box: React.RefObject<Element>) {
  const [paused, setPaused] = useState(false);
  const [seen, setSeen] = useState(false);
  const [size, setSize] = useState(0);
  const time = useRef(0), latest = useRef(tick);
  latest.current = tick;

  useEffect(() => {
    const view = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting), { threshold: 0.25 });
    const resize = new ResizeObserver(([entry]) => setSize(entry.contentRect.width * 10_000 + entry.contentRect.height));
    view.observe(box.current!);
    resize.observe(box.current!);
    return () => { view.disconnect(); resize.disconnect(); };
  }, [box]);

  useEffect(() => {
    if (!end) return;
    if (still()) return latest.current(end - 0.01);
    latest.current(time.current);
    if (paused || !seen) return;
    let frame = 0, before = performance.now();
    const step = (now: number) => {
      // A tab left in the background must not jump ahead on return.
      time.current += Math.min(0.1, Math.max(0, (now - before) / 1000));
      before = now;
      latest.current(time.current);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [paused, seen, end, size]);

  return { paused, toggle: () => setPaused((p) => !p), moves: !still() };
}
