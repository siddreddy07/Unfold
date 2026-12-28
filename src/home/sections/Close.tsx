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
      <Fold />
      <div className="h-legal">
        <span>Unfold, 2026. MIT licence.</span>
        <span>Voice drawing and explanations need your own AI key and an internet connection.</span>
      </div>
    </footer>
  );
}
