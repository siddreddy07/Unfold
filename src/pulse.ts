// Anonymous counts: who is here and what gets used. Only event names are sent, never board text, words
// spoken or keys, and only from a real site. Things the person does send them: there is no timer.
// Nothing is sent until someone moves, taps or types, so programs that only load a page are not visitors.
const EVERY = 5 * 60_000;
let last = 0, waiting: [string, number][] = [], someone = false;
// A browser that has signed in to the dashboard is the maker's, and is never counted.
const live = () => import.meta.env.PROD && !['localhost', '127.0.0.1'].includes(location.hostname) && !navigator.webdriver && !localStorage.getItem('unfold.owner');
/** Not report(): that counts failures through here. */
const lost = (error: unknown) => console.warn('[Unfold] App › counting:', error);

function send(events: [string, number][]) {
  last = Date.now();
  try {
    const id = localStorage.getItem('unfold.visitor') ?? Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    localStorage.setItem('unfold.visitor', id);
    void fetch('/api/pulse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, events }), keepalive: true }).catch(lost);
  } catch (error) {
    lost(error);
  }
}

/** Says "still here", at most once in five minutes. */
export function pulse() {
  if (someone && live() && Date.now() - last >= EVERY) send([]);
}

/** Adds to a count. What happens together is sent together. The server accepts only names it knows. */
export function count(event: string, by = 1) {
  if (!live()) return;
  if (someone && !waiting.length) queueMicrotask(flush);
  waiting.push([event, by]);
}

function flush() {
  if (waiting.length) send(waiting);
  waiting = [];
}

/** Which page was opened. */
export const opened = () => count(`open:${/\/(canvas|docs|soon|contact)\/?$/.exec(location.pathname)?.[1] ?? 'home'}`);

export function watchPulse() {
  opened();
  const signs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'];
  const arrived = () => {
    someone = true;
    for (const sign of signs) removeEventListener(sign, arrived, true);
    flush();
  };
  for (const sign of signs) addEventListener(sign, arrived, { capture: true, passive: true });
  addEventListener('pointerdown', () => pulse(), { passive: true });
  document.addEventListener('visibilitychange', () => document.hidden || pulse());
}
