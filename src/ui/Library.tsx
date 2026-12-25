import { useEffect, useMemo, useRef, useState } from 'react';
import { download } from '../canvas/exportImage';
import { listBoards, type BoardRecord } from '../storage/db';
import { serializeBoard } from '../storage/files';
import { displayNames, safeFileName } from '../storage/naming';
import type { Session } from '../storage/session';
import { Icon, Tip } from './Icons';
import { Dialog } from './Panels';
import { useStore } from './hooks';

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function Library({ session, notice, onClose, onError }: { session: Session; notice?: string; onClose(): void; onError(m: string): void }) {
  const version = useStore(session);
  const [boards, setBoards] = useState<BoardRecord[] | null>(null);
  const [query, setQuery] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { listBoards().then(setBoards).catch(() => onError('Your saved boards could not be read.')); }, [version, tick, onError]);
  const names = useMemo(() => displayNames(boards ?? []), [boards]);
  const thumbs = useMemo(() => new Map((boards ?? []).map((b) => [b.id, b.thumbnail ? URL.createObjectURL(b.thumbnail) : ''])), [boards]);
  useEffect(() => () => thumbs.forEach((u) => u && URL.revokeObjectURL(u)), [thumbs]);

  const act = async (job: () => Promise<unknown>, close = false) => {
    try {
      await job();
      setTick((t) => t + 1);
      if (close) onClose();
    } catch (err) { onError((err as Error).message); }
  };
  const shown = (boards ?? []).filter((b) => names.get(b.id)!.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <Dialog title="Your boards" className="library" onClose={onClose}>
      {notice && <p className="notice" role="alert">{notice}</p>}
      <div className="library-tools">
        <input type="search" placeholder="Search by name" aria-label="Search boards" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn" onClick={() => file.current!.click()}><Icon name="upload" size={16} />Import file</button>
        <button className="btn primary" onClick={() => act(() => session.create(), true)}><Icon name="plus" size={16} />New board</button>
        <input ref={file} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act(() => session.importFile(f), true); }} />
      </div>
      {boards && !shown.length && <p className="nothing">{query ? `No board is called “${query}”.` : 'No boards yet. Start one with New board.'}</p>}
      <ul className="cards">
        {shown.map((b) => (
          <li key={b.id} className={session.board?.id === b.id ? 'card current' : 'card'}>
            <div className="preview">
              <button className="thumb" aria-label={`Open ${names.get(b.id)}`} onClick={() => act(() => session.open(b.id), true)}>
                {thumbs.get(b.id) && <img src={thumbs.get(b.id)} alt="" />}
              </button>
              {confirm === b.id ? (
                <div className="confirm">
                  <span>Delete for good?</span>
                  <div>
                    <button className="btn danger" onClick={() => act(() => session.remove(b.id))}>Delete</button>
                    <button className="btn" autoFocus onClick={() => setConfirm(null)}>Keep</button>
                  </div>
                </div>
              ) : (
                <div className="card-actions">
                  <button aria-label="Duplicate" onClick={() => act(() => session.duplicate(b.id))}><Icon name="copy" size={15} /><Tip name="Duplicate" /></button>
                  <button aria-label="Export" onClick={() => download(new Blob([serializeBoard(b)], { type: 'application/json' }), `${safeFileName(b.name)}.unfold.json`)}><Icon name="export" size={15} /><Tip name="Export" /></button>
                  <button aria-label="Delete" onClick={() => setConfirm(b.id)}><Icon name="trash" size={15} /><Tip name="Delete" /></button>
                </div>
              )}
            </div>
            {renaming === b.id ? (
              <input autoFocus onFocus={(e) => e.target.select()} className="rename" defaultValue={b.name} maxLength={80} aria-label="Board name"
                onBlur={(e) => { setRenaming(null); act(() => session.rename(b.id, e.target.value)); }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.currentTarget.value = b.name; e.currentTarget.blur(); }
                }} />
            ) : (
              <div className="card-name">
                <h3>{names.get(b.id)}</h3>
                <button aria-label="Rename" title="Rename" onClick={() => setRenaming(b.id)}><Icon name="edit" size={13} /></button>
              </div>
            )}
            <p>{session.board?.id === b.id ? 'Open now' : when.format(b.updatedAt)}</p>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
