import { CANVAS, goTo } from '../common';
import { Fold } from './Fold';
import { Line } from './Line';
import './close.css';

const DOCS = `${import.meta.env.BASE_URL}docs`;

export function Close() {
  return (
    <footer className="h-close">
      <div className="h-last">
        <Line />
        <a className="h-button" href={CANVAS}>Start drawing</a>
        <p>Needs a computer with a keyboard.</p>
      </div>
      <div className="h-cols">
        <div className="h-about">
          <p>A free, open source whiteboard you can talk to.</p>
          {/* A cup folded in the logo's three panels. */}
          <a className="h-coffee" href="https://buymeacoffee.com/siddharthreddy" target="_blank" rel="noreferrer">
            {/* The steam is two boxes of its own, so only their place and fade move: smooth. */}
            <span className="h-cup" aria-hidden="true">
              <i /><i />
              <svg viewBox="0 16 48 32">
                <path fill="#a9c0ff" d="M8 19l9.5 3v20H15a7 7 0 0 1-7-7z" />
                <path fill="#2249b8" d="M17.5 22l9.5-3.5V42h-9.5z" />
                <path fill="#4a73e4" d="M27 18.5l9 3V35a7 7 0 0 1-7 7h-2z" />
                <path className="h-ear" d="M36 25h2a5.5 5.5 0 0 1 0 11h-2.5M7 46h30" />
              </svg>
            </span>
            Buy me a coffee
          </a>
        </div>
        <nav aria-label="Features">
          <h3>Features</h3>
          <button type="button" onClick={() => goTo('explain')}>Explain</button>
          <button type="button" onClick={() => goTo('creases')}>Creases</button>
          <button type="button" onClick={() => goTo('hand')}>Hand drawing</button>
          <button type="button" onClick={() => goTo('boards')}>Your boards</button>
        </nav>
        <nav aria-label="Help">
          <h3>Help</h3>
          <a href={DOCS}>Docs</a>
          <button type="button" onClick={() => goTo('works')}>Supported AI</button>
          <a href={`${import.meta.env.BASE_URL}soon`}>Coming soon</a>
          <a href={`${import.meta.env.BASE_URL}contact`}>Contact</a>
        </nav>
      </div>
      <div className="h-legal">
        <span>© {new Date().getFullYear()} Unfold. MIT licence.</span>
        <span>Voice drawing and explanations need your own AI key.</span>
        <a className="h-x" href="https://x.com/siddreddy007" target="_blank" rel="noreferrer">
          Follow me on
          <svg viewBox="0 0 24 24" role="img" aria-label="X"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
          for updates
        </a>
        {/* The portfolio's share card opens out in three leaves, the way the logo does. */}
        <a className="h-by" href="https://siddharth-reddy.cv" target="_blank" rel="noreferrer" aria-label="Made with love by Siddharth: siddharth-reddy.cv">
          <span>Made with <em>❤️</em> by <b>Siddharth</b></span>
          <span className="h-card" aria-hidden="true"><i /><i /><i /></span>
        </a>
      </div>
      {/* The logo and name, large and faint, its foot just past the bottom edge of the page. */}
      <div className="h-big">
        <Fold />
      </div>
    </footer>
  );
}
