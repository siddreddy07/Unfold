import { useEffect, useRef, useState } from 'react';
import { parse } from '../ai/explain';
import { clearProblems, readProblems, report, type Problem } from '../ai/trace';
import { cards, readLog, srt, type Card, type Entry } from '../ai/log';
import { renderToCanvas } from '../canvas/exportImage';
import { theme } from '../canvas/theme';
import type { Editor } from '../editor/editor';
import { isLinear } from '../shapes/types';
import { Icon, ProviderMark, Ring } from './Icons';
import { Dialog, dismiss } from './Panels';

const total = (es: Entry[]) => es.reduce((s, e) => s + e.tokensIn + e.tokensOut, 0);

function dayName(at: number) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

export function VoiceHistory({ boardId, name, editor, onClose }: { boardId: string; name: string; editor: Editor; onClose(): void }) {
  const [log, setLog] = useState<Entry[]>();
  useEffect(() => { void readLog(boardId).then(setLog); }, [boardId]);
  const [problems, setProblems] = useState<Problem[]>([]);
  useEffect(() => { void readProblems().then(setProblems); }, []);
  const when = (p: Problem) => new Date(p.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  // Each is shown on two lines at most, so its button copies the whole of it.
  const [copied, setCopied] = useState(-1);
  const whole = (p: Problem) => `${new Date(p.at).toISOString()} ${p.feature} > ${p.step}: ${p.message}`;
  const copy = (text: string, done?: () => void) => void navigator.clipboard.writeText(text).then(done).catch((error) => report('App', 'copying a problem', error));

  const all = log ?? [], used = total(all);
  const filed = cards(all);
  const days = new Map<string, Card[]>(), providers = new Map<string, Entry[]>();
  for (const c of filed) days.set(dayName(c.at), [...(days.get(dayName(c.at)) ?? []), c]);
  for (const e of all) {
    providers.set(e.provider, [...(providers.get(e.provider) ?? []), e]);
  }

  return (
    <Dialog title="Voice history" onClose={onClose} className="history drawer">
      <p className="of">{name}</p>
      {log && !all.length && (
        <div className="quiet">
          <p>Nothing on this board yet.</p>
          <p>Hold <kbd>`</kbd> and describe a flow. Each sketch you ask for is kept here.</p>
        </div>
      )}
      {all.length > 0 && (
        <>
          <div className="spent">
            <p><strong>{used.toLocaleString()}</strong> tokens</p>
            <small>{filed.length} {filed.length === 1 ? 'diagram' : 'diagrams'}</small>
          </div>
          {providers.size > 1 && (
            <ul className="shares" aria-label="Tokens by provider">
              {[...providers].map(([provider, es]) => (
                <li key={provider}>
                  <Ring name={provider} value={used ? total(es) / used : 0} size={44} />
                  <small>{total(es).toLocaleString()}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <div className="entries">
        {problems.length > 0 && (
          <details className="problems">
            <summary>Problems ({problems.length})</summary>
            <p>
              <button className="btn" onClick={() => copy(problems.map(whole).join('\n'))}>Copy all</button>
              <button className="btn" onClick={() => void clearProblems().then(() => setProblems([]))}>Clear</button>
            </p>
            <ul>{problems.map((p, i) => (
              <li key={i}>
                <b>{p.feature}: {p.step}</b>
                <button type="button" aria-label={copied === i ? 'Copied' : 'Copy this problem'} onClick={() => copy(whole(p), () => setCopied(i))}><Icon name={copied === i ? 'check' : 'copy'} size={13} /></button>
                <span>{p.message}</span>
                <small>{when(p)}</small>
              </li>
            ))}</ul>
          </details>
        )}
        {[...days].map(([day, diagrams]) => (
          <section key={day}>
            <h3>{day}</h3>
            <ol>{diagrams.map((c) => <Turn key={c.key} card={c} editor={editor} name={name} />)}</ol>
          </section>
        ))}
      </div>
    </Dialog>
  );
}

/** One diagram: its sketch, your words, what it cost, and its subtitles. */
function Turn({ card, editor, name }: { card: Card; editor: Editor; name: string }) {
  const e = card.drawn ?? card.scripts[0];
  // Painted from the copy saved with the request, and only when scrolled near.
  const [picture, setPicture] = useState('');
  const [reading, setReading] = useState(false);
  const frame = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!frame.current) return;
    const seen = new IntersectionObserver(([hit]) => {
      if (!hit.isIntersecting) return;
      seen.disconnect();
      setPicture(renderToCanvas(e.sketch!, editor.sketch, theme.paper, 1, 360).toDataURL());
    }, { rootMargin: '200px' });
    seen.observe(frame.current);
    return () => seen.disconnect();
  }, [e.at, editor]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = editor.elements.filter((x) => e.sketch?.some((s) => s.id === x.id));
  const show = (button: HTMLElement) => {
    editor.setTool('select');
    editor.selection = new Set(here.map((x) => x.id));
    editor.fit();
    dismiss(button.closest('dialog')!);
  };

  const drawing = card.drawn ? total([card.drawn]) : 0, explaining = total(card.scripts);
  // The latest try is the one that matters: an older success must not hide that it just failed.
  const failed = (card.scripts.at(-1) ?? e).error;
  // The newest script that has words in it.
  const lines = card.scripts.map((s) => parse(s.reply, new Map()).map((c) => c.text)).findLast((l) => l.length);
  const download = () => {
    const url = URL.createObjectURL(new Blob([srt(lines!)], { type: 'application/x-subrip' }));
    Object.assign(document.createElement('a'), { href: url, download: `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'diagram'}.srt` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const said = card.drawn ? card.drawn.said || 'Nothing heard'
    : e.sketch?.filter((x) => !isLinear(x)).map((x) => x.text).join(', ') || 'Explanation';

  return (
    <li className="turn" data-failed={failed ? '' : undefined} data-reading={reading && lines ? '' : undefined}>
      {!!e.sketch?.length && (
        <button type="button" className="shot" ref={frame} disabled={!here.length} aria-label={here.length ? 'Show on board' : 'This sketch was erased from the board'} onClick={(x) => show(x.currentTarget)}>
          {picture && <img src={picture} alt="The sketch this request made" />}
          {here.length > 0 && <span>Show on board</span>}
        </button>
      )}
      <p className="said">{said}</p>
      {failed && <p className="problem">{failed}</p>}
      <p className="meta">
        <ProviderMark name={e.provider} />
        {(drawing || explaining) > 0 && <b>{(drawing || explaining).toLocaleString()} tokens</b>}
        {lines && (
          <span className="subtitles">
            <button type="button" aria-label="Subtitles" aria-expanded={reading} aria-describedby={`cost-${card.key}`} onClick={() => setReading(!reading)}>
              <Icon name="captions" size={14} />SRT
            </button>
            <span className="cost" role="tooltip" id={`cost-${card.key}`}>
              {drawing > 0 && <span>Diagram<b>{drawing.toLocaleString()}</b></span>}
              <span>{card.scripts.length > 1 ? `${card.scripts.length} scripts` : 'Script'}<b>{explaining.toLocaleString()}</b></span>
              <span>Sent<b>{card.scripts.reduce((n, s) => n + s.tokensIn, 0).toLocaleString()}</b></span>
              <span>Written<b>{card.scripts.reduce((n, s) => n + s.tokensOut, 0).toLocaleString()}</b></span>
              <span className="sum">Total tokens<b>{(drawing + explaining).toLocaleString()}</b></span>
            </span>
          </span>
        )}
        <time>{new Date(card.at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>
      </p>
      {reading && lines && (
        <div className="script">
          <ol>{lines.map((line, i) => <li key={i}>{line}</li>)}</ol>
          <button type="button" onClick={download}><Icon name="export" size={14} />Download .srt</button>
        </div>
      )}
    </li>
  );
}
