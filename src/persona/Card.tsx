import { useState } from 'react';
import { habits, lessons, MAX_VIDEOS, pace, videoId } from './types';
import { Icon, Tip } from '../ui/Icons';
import { VoiceSetup } from '../ui/VoiceSetup';
import { manner } from './manner';
import { TRAITS, type StyleCard } from './style';
import type { Teacher } from './types';

const minutes = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** YouTube's play button, in one colour. */
const YouTube = () => (
  <svg width="17" height="12" viewBox="0 0 20 14" fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M4 0h12a4 4 0 014 4v6a4 4 0 01-4 4H4a4 4 0 01-4-4V4a4 4 0 014-4zm4 4v6l5-3z" />
  </svg>
);

/**
 * How the chosen teacher teaches, and the button that works it out. Wrong lines can be taken out.
 * Without a transcript there is nothing to read, so the button asks for it to be fetched instead.
 */
export function StyleSection({ teacher, reading: busy, fetching, problem, needsKey, onRead, onAdd, onDrop, onChange, onForget, onFetch }: {
  teacher: Teacher; reading?: boolean; fetching?: string; problem?: string; needsKey?: boolean;
  onRead(): void; onAdd(url: string): void; onDrop(videoId: string): void; onChange(card: StyleCard): void; onForget(): void; onFetch(): void;
}) {
  const [keys, setKeys] = useState(false);
  /** The video being asked about before it goes. */
  const [sure, setSure] = useState('');
  const [url, setUrl] = useState('');
  const make = () => (lessons(teacher).some((l) => l.transcript.text) ? onRead() : onFetch());

  const { card } = teacher, all = lessons(teacher);
  return (
    <section className="style-card" aria-label={`How ${teacher.name} teaches`}>
      <header>
        <h2>How {teacher.name} teaches</h2>
        {card && !busy && <button className="again" onClick={() => make()}><Icon name="refresh" size={14} />Read again</button>}
      </header>
      <div className="videos-head">
        <h3>Videos <small>{all.length} of {MAX_VIDEOS}</small></h3>
        {!!pace(teacher) && <small>{pace(teacher)} words a minute</small>}
      </div>
      <ul className="videos" aria-label="Videos">
        {all.map(({ video, transcript }) => {
          const words = transcript.text && transcript.text.trim().split(/\s+/).length.toLocaleString();
          const how = transcript.how === 'auto' ? "YouTube's automatic captions" : "Creator's captions";
          // With others to learn from, the video goes. The only one can lose just its transcript.
          const only = all.length === 1;
          return (
            <li key={video.id}>
              <div>
                <a href={video.url} target="_blank" rel="noreferrer" title={video.title}>{video.title}</a>
                <p>
                  <span>{video.channel}</span>
                  <span>{minutes(video.seconds)}</span>
                  <span>{words ? `${words} words` : `Transcript deleted. ${card ? 'Read again' : 'Read their style'} fetches it.`}</span>
                  {words && <span className="how" role="img" tabIndex={0} aria-label={how}><Icon name="captions" size={14} /><Tip name={how} /></span>}
                </p>
              </div>
              {sure === video.id ? (
                <span className="sure-row">
                  <span>{only ? 'Delete the transcript?' : 'Remove this video?'}</span>
                  <button className="btn danger" onClick={() => { setSure(''); if (only) onForget(); else onDrop(video.id); }}>{only ? 'Delete' : 'Remove'}</button>
                  <button className="btn" autoFocus onClick={() => setSure('')}>Keep</button>
                </span>
              ) : (!only || words) && (
                <button className="bin" aria-label={only ? 'Delete transcript' : `Remove the video “${video.title}”`} disabled={busy || !!fetching} onClick={() => setSure(video.id)}><Icon name="trash" size={15} /><Tip name={only ? 'Delete transcript' : 'Remove video'} /></button>
              )}
            </li>
          );
        })}
      </ul>
      {all.length > 1 && <p className="used">Removing a video takes out the phrases and lines only it had. Read again to redo the five notes too.</p>}
      {fetching && <p className="reading" role="status"><i />{fetching}</p>}

      {!busy && !fetching && lessons(teacher).length < MAX_VIDEOS && (
        <form className="add-video" onSubmit={(e) => { e.preventDefault(); if (videoId(url)) { onAdd(url.trim()); setUrl(''); } }}>
          <input type="url" aria-label="Another video of theirs" value={url} placeholder={`Another video of theirs (${lessons(teacher).length} of ${MAX_VIDEOS})`} onChange={(e) => setUrl(e.target.value)} />
          <button className="btn" type="submit" disabled={!videoId(url)}>Learn from it</button>
          {url && !videoId(url) && <small role="alert">Only YouTube videos work here.</small>}
        </form>
      )}

      {!card && !busy && (
        <div className="unread">
          <p>Pick out how they open, explain and wrap up, and the things they keep saying.</p>
          <button className="btn primary" onClick={() => make()}>Read their style</button>
        </div>
      )}
      {busy && <p className="reading" role="status"><i />Reading how {teacher.name} talks</p>}
      {problem && (
        <div className="problem" role="alert">
          <p>{problem}</p>
          {needsKey && <button onClick={() => setKeys(true)}>AI settings</button>}
        </div>
      )}

      {card && !busy && (
        <>
          <dl className="spent" aria-label="Tokens">
            <div>
              <dt>Reading their style</dt>
              <dd>{card.used?.tokensIn
                ? <><b>{(card.used.tokensIn + card.used.tokensOut).toLocaleString()} tokens</b> {card.used.tokensIn.toLocaleString()} sent, {card.used.tokensOut.toLocaleString()} written back</>
                : 'Not recorded. Read again to see it.'}</dd>
            </div>
            <div>
              {/* About four characters to a token: the notes themselves, before the diagram and any provider extras. */}
              <dt>Added to each new script</dt>
              <dd><b>about {Math.ceil(manner(teacher).length / 4).toLocaleString()} tokens</b> for their notes and your rules</dd>
            </div>
          </dl>
          <dl>
            {habits(teacher).starts.length > 0 && <div><dt>Opens sentences with</dt><dd>{habits(teacher).starts.join(' · ')}</dd></div>}
            {habits(teacher).checks.length > 0 && <div><dt>Checks with you by</dt><dd>{habits(teacher).checks.join(' · ')}</dd></div>}
            {TRAITS.map(([key, label]) => card[key] && <div key={key}><dt>{label}</dt><dd>{card[key]}</dd></div>)}
          </dl>
          {card.phrases.length > 0 && (
            <>
              <h3>Keeps saying</h3>
              <ul className="phrases">
                {card.phrases.map((p) => (
                  <li key={p.text}>
                    {p.text}<small>{p.count}×</small>
                    <button aria-label={`Remove “${p.text}”`} onClick={() => onChange({ ...card, phrases: card.phrases.filter((x) => x !== p) })}><Icon name="close" size={12} /><Tip name="Remove" /></button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {card.samples.length > 0 && (
            <>
              <h3>Sounds like</h3>
              <ul className="samples">
                {card.samples.map((s) => (
                  <li key={s}>
                    <q>{s}</q>
                    <button aria-label={`Remove “${s}”`} onClick={() => onChange({ ...card, samples: card.samples.filter((x) => x !== s) })}><Icon name="close" size={12} /><Tip name="Remove" /></button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {keys && <VoiceSetup onClose={() => setKeys(false)} />}
    </section>
  );
}
