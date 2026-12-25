import { useLayoutEffect, useRef } from 'react';
import { Icon, Tip } from '../ui/Icons';
import { FaceArt, LearningArt } from './Avatar';
import type { Job } from './jobs';
import { MAX_TEACHERS, type Teacher } from './types';

/** The size the travelling face is drawn at, and the size it has in the bar. */
const BIG = 88, SMALL = 32;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Moves each face between its seat and the bar, as far as the scroll says. */
function follow(dialog: HTMLElement, bar: HTMLElement) {
  const header = dialog.querySelector<HTMLElement>('.dialog-body > header')!;
  const box = dialog.getBoundingClientRect(), y = dialog.scrollTop, max = dialog.scrollHeight - dialog.clientHeight;
  const calm = still(), focused = document.activeElement;
  // Read everything first, then write.
  const moves = [...dialog.querySelectorAll<HTMLElement>('.seats > .seat')].map((seat, i) => {
    const slot = bar.children[i] as HTMLButtonElement;
    const face = seat.querySelector('.portrait');
    const from = (face ?? seat.querySelector('svg') ?? seat).getBoundingClientRect(), to = slot.getBoundingClientRect();
    // It sets off as the face reaches the header, and lands as its seat leaves.
    const start = from.top - box.top + y - header.offsetHeight;
    const range = seat.offsetHeight - 80;
    // With too little to scroll for the seat to leave, it stays large.
    const p = max - start < range * 0.85 ? 0 : clamp((y - start) / Math.min(range, max - start));
    return { seat, slot, face, from, to, p };
  });

  for (const { seat, slot, face, from, to, p } of moves) {
    const docked = p > 0.85, flying = !!face && !calm && p > 0;
    const art = slot.firstElementChild as HTMLElement;
    slot.style.setProperty('--ring', String(calm ? +docked : clamp((p - 0.85) / 0.15)));
    art.style.visibility = (face && !calm ? p > 0 : docked || (!calm && p > 0)) ? 'visible' : 'hidden';
    if (face) {
      const e = calm ? 1 : p * p * (3 - 2 * p);
      const x = (from.left + from.width / 2 - (to.left + to.width / 2)) * (1 - e);
      // Never above the bar: it rides up with its seat, then settles sideways.
      const rise = Math.max(0, from.top + from.height / 2 - (to.top + to.height / 2)) * (1 - e);
      art.style.transform = `translate(${x}px, ${rise}px) scale(${(BIG + (SMALL - BIG) * e) / BIG})`;
    } else art.style.opacity = String(calm ? 1 : p);
    seat.toggleAttribute('data-flying', flying);

    // Only one of the two can be reached at a time, and focus goes with it.
    const wasIn = seat.contains(focused), wasOn = focused === slot;
    slot.toggleAttribute('inert', !docked);
    slot.setAttribute('aria-hidden', String(!docked));
    seat.toggleAttribute('inert', docked);
    if (docked && wasIn) slot.focus({ preventScroll: true });
    if (!docked && wasOn) seat.querySelector('button')?.focus({ preventScroll: true });
  }

  dialog.style.setProperty('--above', String(clamp(y / 24)));
  dialog.style.setProperty('--below', String(clamp((max - y) / 24)));
}

/** Scrolls so that what is under the seats starts just below the header. */
function scrollTo(dialog: HTMLElement, to: 'top' | 'sections') {
  const section = dialog.querySelector('.style-card');
  const header = dialog.querySelector<HTMLElement>('.dialog-body > header')!;
  const top = to === 'top' || !section ? 0 : dialog.scrollTop + section.getBoundingClientRect().top - dialog.getBoundingClientRect().top - header.offsetHeight - 12;
  dialog.scrollTo({ top, behavior: still() ? 'auto' : 'smooth' });
}

/** The three seats again, small, in the header once the large ones scroll away. */
export function MiniSeats({ teachers, coming, jobs, picked, onPick, onAdd }: {
  teachers: Teacher[]; coming: Job[]; jobs: readonly Job[]; picked: string; onPick(id: string): void; onAdd(): void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  /** Whose sections to scroll to once they are on the page. */
  const wanted = useRef('');

  useLayoutEffect(() => {
    const el = bar.current!, dialog = el.closest('dialog')!;
    follow(dialog, el);
    if (wanted.current && wanted.current === picked) {
      wanted.current = '';
      scrollTo(dialog, 'sections');
    }
  });
  useLayoutEffect(() => {
    const el = bar.current!, dialog = el.closest('dialog')!;
    const move = () => follow(dialog, el);
    const resized = new ResizeObserver(move);
    resized.observe(dialog);
    resized.observe(el.parentElement!);
    dialog.addEventListener('scroll', move, { passive: true });
    return () => { resized.disconnect(); dialog.removeEventListener('scroll', move); };
  }, []);

  /** Never turns a teacher off: a slip in the bar would take everything below away. */
  const choose = (id: string) => {
    if (id === picked) return scrollTo(bar.current!.closest('dialog')!, 'sections');
    wanted.current = id;
    onPick(id);
  };

  return (
    <div className="mini" ref={bar} role="group" aria-label="Switch teacher">
      {Array.from({ length: MAX_TEACHERS }, (_, i) => {
        const t = teachers[i];
        const job = t ? jobs.find((j) => j.id === t.id) : coming[i - teachers.length];
        const who = t ?? job;
        if (!who) {
          const next = i === teachers.length + coming.length;
          const label = next ? 'Add a teacher' : 'Free seat';
          return (
            <button key={i} className="free" aria-label={label} disabled={i > teachers.length + coming.length} onClick={onAdd}>
              <span><Icon name="plus" size={16} /></span>
              <Tip name={label} />
            </button>
          );
        }
        const learning = job && !job.problem;
        const says = job?.problem ? `${who.name} could not be learned` : !t ? `Learning ${who.name}` : t.id === picked ? `${who.name}, teaching` : who.name;
        return (
          <button key={who.id} aria-label={says} aria-current={who.id === picked || undefined} data-bad={job?.problem ? '' : undefined}
            // Someone not yet saved has Stop and Try again on their large seat.
            onClick={() => (t ? choose(t.id) : scrollTo(bar.current!.closest('dialog')!, 'top'))}>
            <span>{learning ? <LearningArt name={who.name} face={who.face} size={BIG} stage={job.stage} /> : <FaceArt name={who.name} face={who.face} size={BIG} live={who.id === picked} interactive />}</span>
            <Tip name={says} />
          </button>
        );
      })}
    </div>
  );
}
