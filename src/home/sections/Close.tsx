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
        <p>A free, open source whiteboard you can talk to.</p>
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
        <span>© 2026 Unfold. MIT licence.</span>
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
