import { useEffect, useState } from 'react';
import { CANVAS } from '../common';
import { Film } from './Film';
import { Laptop } from './Laptop';
import './hero.css';

export function Hero() {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    // The same key the app listens with, while the first screen is in view.
    const down = (e: KeyboardEvent) => { if (e.code === 'Backquote' && !e.repeat && !e.ctrlKey && !e.metaKey && scrollY < innerHeight / 2) setHeld(true); };
    const up = (e: KeyboardEvent) => { if (e.code === 'Backquote') setHeld(false); };
    const drop = () => setHeld(false);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', drop);
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('blur', drop); };
  }, []);

  const press = (e: React.KeyboardEvent, on: boolean) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) setHeld(on);
  };

  return (
    <section className="h-screen h-hero" data-enter>
      <div className="h-intro">
        <h1>A whiteboard you talk to. <span>It draws, then explains.</span></h1>
        <div className="h-actions">
          <a className="h-button h-go" href={CANVAS}>Start drawing<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M8.5 3.5 13 8l-4.5 4.5" /></svg></a>
          <button type="button" className="h-hold" data-held={held} aria-pressed={held}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(true); }}
            onPointerUp={() => setHeld(false)} onPointerCancel={() => setHeld(false)}
            onKeyDown={(e) => press(e, true)} onKeyUp={(e) => press(e, false)} onBlur={() => setHeld(false)}
            onContextMenu={(e) => e.preventDefault()}>
            <kbd>`</kbd>{held ? 'Let go to draw' : 'Hold to try it'}
          </button>
          <Film />
        </div>
      </div>
      <Laptop held={held} />
    </section>
  );
}
