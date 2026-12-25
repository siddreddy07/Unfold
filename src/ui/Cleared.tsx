import { useSyncExternalStore } from 'react';
import { UNDO_MS, type Session } from '../storage/session';

/** The time left to take a clear back, running down as a ring. */
export function Cleared({ session }: { session: Session }) {
  useSyncExternalStore(session.subscribe, () => session.version);
  const cleared = session.cleared;
  if (!cleared) return null;
  return (
    <div className="cleared" key={cleared.at} style={{ '--for': `${UNDO_MS}ms` } as React.CSSProperties}>
      <span className="fuse" aria-hidden="true">
        <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" /><circle className="arc" cx="18" cy="18" r="16" pathLength="100" /></svg>
        <span>{Array.from({ length: UNDO_MS / 1000 }, (_, i) => <b key={i} style={{ animationDelay: `${i}s` }}>{UNDO_MS / 1000 - i}</b>)}</span>
      </span>
      <p role="status">Canvas cleared<small>Gone for good when the ring runs out</small></p>
      <button className="btn" onClick={() => session.undoClear()}>Undo</button>
    </div>
  );
}
