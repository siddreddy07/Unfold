import { useEffect } from 'react';
import { goTo, GOTO } from './common';
import './home.css';
import { Nav } from './Nav';
import { Close } from './sections/Close';
import { Explain } from './sections/Explain';
import { Hand } from './sections/Hand';
import { Hero } from './sections/Hero';
import { Soon } from './sections/Soon';
import { Teacher } from './sections/Teacher';
import { Works } from './sections/Works';
import { Yours } from './sections/Yours';

export function Home() {
  // A section asked for from another page. The page change scrolls to the top first, so this waits a moment.
  useEffect(() => {
    const id = sessionStorage.getItem(GOTO);
    if (!id) return;
    const wait = setTimeout(() => { sessionStorage.removeItem(GOTO); goTo(id); }, 350);
    return () => clearTimeout(wait);
  }, []);

  return (
    <div className="h">
      <button type="button" className="h-skip" onClick={() => goTo('main')}>Skip to content</button>
      <Nav />
      <main id="main">
        <Hero />
        <Explain />
        <Teacher />
        <Hand />
        <Yours />
        <Works />
        <Soon />
      </main>
      <Close />
      <a className="h-feedback" href={`${import.meta.env.BASE_URL}contact`} aria-label="Feedback">
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 3.5h11v7.5H7L3.5 13.5V11h-1z" /></svg>
        <span>Feedback</span>
      </a>
    </div>
  );
}
