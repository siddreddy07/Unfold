import { useEffect, useState } from 'react';
import { fonts } from './board';

export const GOTO = 'unfold-goto';

/** Scrolls to a section without adding anything to the address, and takes the keyboard there. */
export function goTo(id: string) {
  const el = document.getElementById(id);
  if (!el) {
    // Another page: go home without reloading, and let it finish the trip.
    sessionStorage.setItem(GOTO, id);
    const home = Object.assign(document.createElement('a'), { href: import.meta.env.BASE_URL });
    document.body.append(home);
    home.click();
    home.remove();
    return;
  }
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
}

export const CANVAS = `${import.meta.env.BASE_URL}canvas`;

/** True on a screen too narrow to lay a diagram out in one row. */
export function useNarrow() {
  const [narrow, setNarrow] = useState(() => matchMedia('(max-width: 700px)').matches);
  useEffect(() => {
    const q = matchMedia('(max-width: 700px)'), change = () => setNarrow(q.matches);
    q.addEventListener('change', change);
    return () => q.removeEventListener('change', change);
  }, []);
  return narrow;
}

export function useFonts() {
  const [ready, setReady] = useState(false);
  useEffect(() => { void fonts().catch(() => {}).then(() => setReady(true)); }, []);
  return ready;
}

export function Pause({ paused, toggle, moves }: { paused: boolean; toggle(): void; moves: boolean }) {
  if (!moves) return null;
  return (
    <button className="h-pause" onClick={toggle} aria-label={paused ? 'Play the animation' : 'Pause the animation'}>
      <svg viewBox="0 0 16 16" aria-hidden="true">{paused ? <path d="M5 3.5v9l7-4.500z" /> : <path d="M4.5 3.500h2.500v9H4.500zM9 3.500h2.500v9H9z" />}</svg>
    </button>
  );
}

