import { useEffect, useState } from 'react';
import { checkKey, IDS, loadConfig, PROVIDERS, saveConfig, type AiConfig, type ProviderId } from '../ai/providers';
import { getSetting, setSetting } from '../storage/db';
import { ProviderMark } from './Icons';
import { Dialog, dismiss } from './Panels';

const TAGS: Record<ProviderId, string> = { groq: 'Free tier', opencode: 'Free', gemini: 'Free tier', openrouter: 'Free models', claude: 'Paid', openai: 'Paid' };
const LANGUAGES = { 'en-US': 'English (US)', 'en-IN': 'English (India)', 'en-GB': 'English (UK)', 'hi-IN': 'Hindi', 'te-IN': 'Telugu', 'ta-IN': 'Tamil' };

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="command">
      <code>{text}</code>
      <button type="button" onClick={() => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); })}>{copied ? 'Copied' : 'Copy'}</button>
    </span>
  );
}

export function VoiceSetup({ onClose }: { onClose(): void }) {
  const [config, setConfig] = useState<AiConfig>();
  const [lang, setLang] = useState('en-US');
  const [online, setOnline] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    void loadConfig().then(setConfig);
    void getSetting('speechLang', 'en-US').then(setLang);
    void getSetting('speechOnline', false).then(setOnline);
  }, []);
  if (!config) return null;

  const id = config.provider, p = PROVIDERS[id], key = config.keys[id] ?? '', local = id === 'opencode';
  const change = (patch: Partial<AiConfig>) => { setConfig({ ...config, ...patch }); setStatus(''); };

  const save = async (dialog: HTMLDialogElement) => {
    setBusy(true);
    const next = { ...config, keys: { ...config.keys, [id]: key.trim() }, blocks: { ...config.blocks } };
    delete next.blocks[id];
    await saveConfig(next);
    await setSetting('speechLang', lang);
    await setSetting('speechOnline', online);
    // Find a bad key or a missing model now, not after a long explanation.
    if (key.trim()) {
      setStatus(`Checking with ${p.name}…`);
      try {
        const found = await checkKey(id, key.trim());
        setModels(found);
        const model = next.models[id] || p.model;
        if (found.length && !found.includes(model)) {
          setStatus(`The key works, but ${model} is not listed. Choose a model below and save again.`);
          return setBusy(false);
        }
      } catch (error) {
        setStatus((error as Error).message + '.');
        return setBusy(false);
      }
    }
    dismiss(dialog);
  };

  return (
    <Dialog title="Draw by voice" onClose={onClose} className="voice-setup">
      <form onSubmit={(e) => { e.preventDefault(); void save(e.currentTarget.closest('dialog')!); }}>
        {/* What leaves this computer, drawn the way the app draws. It follows the choices below. */}
        <ol className="route" aria-label="Where your words go">
          <li><b>Your voice</b><small>while you hold the key</small></li>
          <li data-out={online || undefined}><b>Speech to text</b><small>{online ? 'here, or your browser maker' : 'on this computer'}</small></li>
          <li data-out><ProviderMark name={p.name} size={18} /><b>{p.name}</b><small>words and labels, no audio</small></li>
          <li><b>Your sketch</b><small>drawn here</small></li>
        </ol>

        <div className="pick">
          <fieldset className="providers">
            <legend>Who draws</legend>
            <div className="rows" style={{ '--at': IDS.indexOf(id) } as React.CSSProperties}>
            {IDS.map((x) => (
              <button type="button" key={x} aria-pressed={x === id} onClick={() => { setModels([]); setShown(false); change({ provider: x }); }}>
                <ProviderMark name={PROVIDERS[x].name} size={14} />
                <span>{PROVIDERS[x].name}</span>
                <small>{TAGS[x]}</small>
                {config.keys[x] && <i role="img" aria-label="ready" />}
              </button>
            ))}
            </div>
          </fieldset>

          <div className="detail" key={id}>
            <p className="note">{p.note}</p>
            {local && (
              <ol className="steps">
                <li>Install it once<Command text="npm i -g @opencode/cli" /></li>
                <li>In an empty folder, run this and leave it open<Command text={`opencode serve --port 4096 --cors ${location.origin}`} /></li>
                <li>Paste the server password it prints below</li>
              </ol>
            )}
            <div className="field">
              <label htmlFor="ai-key">{p.name} {local ? 'server password' : 'API key'}</label>
              <span className="secret">
                <input id="ai-key" type={shown ? 'text' : 'password'} value={key} onChange={(e) => change({ keys: { ...config.keys, [id]: e.target.value } })} autoComplete="off" spellCheck={false} />
                <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide' : 'Show'}</button>
              </span>
              <p>{!local && <>Create one at <a href={`https://${p.keys}`} target="_blank" rel="noreferrer">{p.keys}</a>. </>}It is kept only in this browser and never included in exports.</p>
            </div>
            <div className="field">
              <label htmlFor="ai-model">Model</label>
              <input id="ai-model" list="models" value={config.models[id] ?? ''} placeholder={p.model} spellCheck={false}
                onChange={(e) => change({ models: { ...config.models, [id]: e.target.value.trim() } })} />
              <datalist id="models">{models.map((m) => <option key={m} value={m} />)}</datalist>
            </div>
          </div>
        </div>

        <div className="hearing">
          <label>Language
            <select value={lang} onChange={(e) => setLang(e.target.value)}>
              {Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label className="switch">
            <input type="checkbox" checked={online} onChange={(e) => setOnline(e.target.checked)} />
            <span>Allow online speech recognition<small>For computers with no speech model. Your voice then goes to Google or Microsoft.</small></span>
          </label>
        </div>

        <footer>
          <p className="status-line" role="status">{status}</p>
          <button className="primary" disabled={busy}>Save</button>
        </footer>
      </form>
    </Dialog>
  );
}
