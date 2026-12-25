import { useCallback, useEffect, useState } from 'react';
import { scriptKey } from '../ai/explain';
import { logKey, readLog } from '../ai/log';
import { loadConfig, PROVIDERS, saveConfig, type ProviderId } from '../ai/providers';
import { loadVoice, saveVoice, SERVICES, type ServiceId } from '../ai/tts';
import { listBoards, removeSetting, wipe } from '../storage/db';
import { displayNames } from '../storage/naming';
import type { Session } from '../storage/session';
import { Dialog } from './Panels';

interface Row { id: string; name: string; bytes: number; requests: number }
const size = (b: number) => (b < 1024 ? `${b} B` : b < 1_048_576 ? `${Math.round(b / 1024)} KB` : `${(b / 1_048_576).toFixed(1)} MB`);

/** Everything Unfold has saved in this browser, with a way to delete each part of it. */
export function YourData({ session, onClose, onError }: { session: Session; onClose(): void; onError(m: string): void }) {
  const [rows, setRows] = useState<Row[]>();
  const [keys, setKeys] = useState<ProviderId[]>([]);
  const [voiceKeys, setVoiceKeys] = useState<ServiceId[]>([]);
  const [confirm, setConfirm] = useState('');

  const load = useCallback(async () => {
    const boards = await listBoards(), names = displayNames(boards);
    setRows(await Promise.all(boards.map(async (b) => {
      const log = await readLog(b.id);
      return { id: b.id, name: names.get(b.id)!, bytes: new Blob([JSON.stringify([b.elements, log])]).size + (b.thumbnail?.size ?? 0), requests: log.length };
    })));
    const config = await loadConfig();
    setKeys((Object.keys(config.keys) as ProviderId[]).filter((id) => config.keys[id]));
    const voice = await loadVoice();
    setVoiceKeys((Object.keys(voice.keys) as ServiceId[]).filter((id) => voice.keys[id]));
  }, []);
  useEffect(() => { load().catch(() => onError('Your saved data could not be read.')); }, [load, onError]);

  const act = (job: () => Promise<unknown>) => {
    setConfirm('');
    void job().then(load).catch(() => onError('That could not be deleted. Try again.'));
  };
  const erase = (id: string, label: string, job: () => Promise<unknown>) => (confirm === id
    ? <span className="sure">
        <button className="btn danger" onClick={() => act(job)}>Delete for good</button>
        <button className="btn" autoFocus onClick={() => setConfirm('')}>Keep</button>
      </span>
    : <button className="btn" onClick={() => setConfirm(id)}>{label}</button>);

  return (
    <Dialog title="Your data" onClose={onClose} className="data">
      <p>All of it is stored in this browser on this computer. Unfold has no account and keeps no copy. Export anything you want first.</p>
      <h3>Boards and voice history</h3>
      <ul>
        {rows?.map((r) => (
          <li key={r.id}>
            <div><b>{r.name}</b><small>{size(r.bytes)} · {r.requests} voice {r.requests === 1 ? 'request' : 'requests'}</small></div>
            {r.requests > 0 && erase(`log:${r.id}`, 'Delete history', () => Promise.all([removeSetting(logKey(r.id)), removeSetting(scriptKey(r.id))]))}
            {erase(r.id, 'Delete board', () => session.remove(r.id))}
          </li>
        ))}
      </ul>
      <h3>API keys</h3>
      <ul>
        {keys.length + voiceKeys.length === 0 && <li><div><b>No key saved</b></div></li>}
        {keys.map((id) => (
          <li key={id}>
            <div><b>{PROVIDERS[id].name} key</b><small>{id === 'opencode' ? 'The password of your own OpenCode server.' : `Deleting it here does not cancel it. Do that at ${PROVIDERS[id].keys}.`}</small></div>
            {erase(`key:${id}`, 'Delete key', async () => {
              const config = await loadConfig();
              delete config.keys[id];
              delete config.blocks[id];
              await saveConfig(config);
            })}
          </li>
        ))}
        {voiceKeys.map((id) => (
          <li key={id}>
            <div><b>{SERVICES[id].name} key</b><small>Deleting it here does not cancel it. Do that at {SERVICES[id].keys}.</small></div>
            {erase(`voice:${id}`, 'Delete key', async () => {
              const voice = await loadVoice();
              delete voice.keys[id];
              if (voice.provider === id) voice.provider = 'edge';
              await saveVoice(voice);
            })}
          </li>
        ))}
      </ul>
      <h3>Everything</h3>
      <ul>
        <li>
          <div><b>Boards, history, teachers, keys and settings</b><small>Unfold starts again as new. This cannot be undone.</small></div>
          {erase('all', 'Delete everything', async () => {
            await session.close();
            await wipe();
            location.reload();
          })}
        </li>
      </ul>
    </Dialog>
  );
}
