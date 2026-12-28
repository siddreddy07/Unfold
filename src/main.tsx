import { opened, watchPulse } from './pulse';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ComponentType } from 'react';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource/nothing-you-could-do/400.css';
import '@fontsource/gloria-hallelujah/400.css';
import '@fontsource/patrick-hand/400.css';
import '@fontsource/reenie-beanie/400.css';
import { animateFavicon } from './ui/favicon';
import { fontFor, FONTS, TEXT_SIZE } from './canvas/text';
import type { FontId } from './shapes/types';
import './styles/app.css';
import { report } from './ai/trace';

// Fetch the handwriting before the first word is measured.
(Object.keys(FONTS) as FontId[]).forEach((id) => void document.fonts.load(fontFor(TEXT_SIZE, id)));

const isDocs = (path: string) => path.endsWith('/docs');

const isSoon = (path: string) => path.endsWith('/soon');

const isContact = (path: string) => path.endsWith('/contact');

/** The maker's own page: nothing links to it, and nothing on it is counted. */
const isAdmin = /\/admin(-login)?\/?$/.test(location.pathname);

/** The homepage or the docs, with their font in place so the words do not jump once shown. */
async function page(path: string): Promise<ComponentType> {
  const found = isContact(path) ? (await import('./home/contact/ContactPage')).ContactPage : isSoon(path) ? (await import('./home/soon/SoonPage')).SoonPage : isDocs(path) ? (await import('./home/docs/Docs')).Docs : (await import('./home/Home')).Home;
  await Promise.race([document.fonts.load('600 1em "Sora Variable"'), new Promise((ok) => setTimeout(ok, 700))]);
  return found;
}

/**
 * Home and docs change places without reloading, one fading into the other, so there is no blank
 * frame between them. The canvas is still a page of its own.
 */
function between(root: Root) {
  const home = () => new URL(import.meta.env.BASE_URL, location.href).pathname;
  const show = async () => {
    const Page = await page(location.pathname);
    const swap = () => {
      document.title = isContact(location.pathname) ? 'Unfold: contact' : isSoon(location.pathname) ? 'Unfold: coming soon' : isDocs(location.pathname) ? 'Unfold docs' : 'Unfold: a whiteboard you talk to';
      flushSync(() => root.render(<Page />));
      opened();
      scrollTo({ top: 0, behavior: 'instant' });
    };
    if (document.startViewTransition) document.startViewTransition(swap);
    else swap();
  };
  const failed = (error: unknown) => report('App', 'changing page', error);
  addEventListener('click', (e) => {
    const link = (e.target as Element).closest?.('a');
    if (!link || link.target || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const to = new URL(link.href, location.href);
    if (to.origin !== location.origin || to.hash || (to.pathname !== home() && !isDocs(to.pathname) && !isSoon(to.pathname) && !isContact(to.pathname))) return;
    e.preventDefault();
    // A link to the page you are on goes to its top.
    if (to.pathname === location.pathname) return scrollTo({ top: 0 });
    history.pushState(null, '', to.pathname + to.search);
    void show().catch(failed);
  });
  addEventListener('popstate', () => void show().catch(failed));
}

/** `/canvas` is the whiteboard; every other address is the homepage. Each loads only its own code. */
async function start() {
  const root = createRoot(document.getElementById('root')!);
  // A trailing slash would break the relative addresses of the built files.
  if (location.pathname.endsWith('/canvas/')) history.replaceState(null, '', location.pathname.slice(0, -1) + location.search);
  if (location.pathname.endsWith('/docs/')) history.replaceState(null, '', location.pathname.slice(0, -1) + location.search);
  if (location.pathname.endsWith('/soon/')) history.replaceState(null, '', location.pathname.slice(0, -1) + location.search);
  if (location.pathname.endsWith('/contact/')) history.replaceState(null, '', location.pathname.slice(0, -1) + location.search);
  // Said before anything is drawn, so the canvas's locked, small-type styles never show on these pages.
  if (!location.pathname.endsWith('/canvas')) document.documentElement.classList.add('home');
  if (isAdmin) {
    document.title = 'Unfold admin';
    document.head.insertAdjacentHTML('beforeend', '<meta name="robots" content="noindex, nofollow">');
    const { Admin } = await import('./admin/Admin');
    root.render(<Admin />);
  } else if (location.pathname.endsWith('/canvas')) {
    const [{ App }, { DesktopOnly }] = await Promise.all([import('./App'), import('./ui/DesktopOnly'), import('./persona/persona.css')]);
    document.title = 'Unfold canvas';
    root.render(<><App /><DesktopOnly /></>);
  } else {
    const Page = await page(location.pathname);
    if (isContact(location.pathname)) document.title = 'Unfold: contact';
    root.render(<Page />);
    between(root);
  }
}

void start().catch((error) => report('App', 'starting', error));
animateFavicon();
if (!isAdmin) watchPulse();
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((e) => console.warn(e));

// Whatever no catch expected.
addEventListener('error', (e) => report('App', 'unexpected error', e.error ?? e.message));
addEventListener('unhandledrejection', (e) => report('App', 'unexpected error', e.reason));
