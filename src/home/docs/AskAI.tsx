import { useEffect, useRef, useState } from 'react';
import { report } from '../../ai/trace';

const PLACES = [
  { name: 'ChatGPT', mark: 'openai', url: 'https://chatgpt.com/?q=' },
  { name: 'Claude', mark: 'claude', url: 'https://claude.ai/new?q=' },
  { name: 'Perplexity', mark: 'perplexity', url: 'https://www.perplexity.ai/search?q=' },
];

/** Takes the question to the person's own AI, pointing it at the facts in /llms.txt. Nothing about them is sent. */
export function AskAI() {
  const box = useRef<HTMLDetailsElement>(null);
  const [copied, setCopied] = useState(false);
  const ask = `Read ${new URL(`${import.meta.env.BASE_URL}llms.txt`, location.href).href}, then answer my questions about Unfold, the whiteboard you talk to.`;
  const shut = () => box.current?.removeAttribute('open');

  const copy = () => void navigator.clipboard?.writeText(ask)
    .then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); })
    .catch((error) => report('App', 'copying a question for your AI', error));

  useEffect(() => {
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) shut(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') shut(); };
    addEventListener('pointerdown', away);
    addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', esc); };
  }, []);

  return (
    <details className="d-ask" ref={box}>
      <summary>Ask AI <span>about Unfold</span></summary>
      <div>
        {PLACES.map((p) => (
          <a key={p.name} href={p.url + encodeURIComponent(ask)} target="_blank" rel="noreferrer" onClick={shut}>
            <img src={`${import.meta.env.BASE_URL}providers/${p.mark}.svg`} width="16" height="16" alt="" />
            {p.name}
          </a>
        ))}
        <button type="button" onClick={copy}>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.8" /><path d="M3 10.5A1.5 1.5 0 0 1 2 9V3.8C2 2.8 2.8 2 3.8 2H9a1.5 1.5 0 0 1 1.5 1" /></svg>
          {copied ? 'Copied' : 'Copy for any other AI'}
        </button>
      </div>
    </details>
  );
}
