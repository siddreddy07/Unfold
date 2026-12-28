import { Close } from '../sections/Close';
import '../home.css';
import './soon.css';

const AGENTS = ['Claude Code', 'Codex', 'OpenCode', 'Antigravity'];

export function SoonPage() {
  return (
    <div className="h s">
      <header className="s-top">
        <a href={import.meta.env.BASE_URL} className="h-logo"><img src={`${import.meta.env.BASE_URL}mark.svg`} width="22" height="21" alt="" />Unfold</a>
      </header>
      <main className="s-hero">
        <h1>Ask your terminal. <span>Watch it draw.</span></h1>
        <p>Soon Claude Code, Codex, OpenCode and Antigravity will draw live on the board you have open. Still being built, no date yet.</p>
        <ul className="s-agents">
          {AGENTS.map((a) => <li key={a}><img src={`${import.meta.env.BASE_URL}providers/${a.toLowerCase().replace(' ', '')}.svg`} width="40" height="40" alt={a} title={a} /></li>)}
        </ul>
      </main>
      <Close />
    </div>
  );
}
