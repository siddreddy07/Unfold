import { report } from '../ai/trace';
import { useEffect, useState } from 'react';
import { checkKey, IDS, loadConfig, PROVIDERS, saveConfig, usableKey, withTyped, type AiConfig, type ProviderId, opencodeSetup } from '../ai/providers';
import { Icon, ProviderMark } from './Icons';
import { Dialog } from './Panels';
import { VoicePanel } from './VoicePanel';

const TAGS: Record<ProviderId, string> = { groq: 'Free tier', opencode: 'Free', gemini: 'Free tier', openrouter: 'Free models', claude: 'Paid', openai: 'Paid' };

function Command({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="command">
      <code>{text}</code>
      <button type="button" onClick={() => void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1400); })}>{copied ? 'Copied' : 'Copy'}</button>
    </span>
  );
}

/** The easy way: the person's own AI agent does the set-up. */
function CopyPrompt({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="primary prompt" onClick={() => void navigator.clipboard.writeText(text)
      .then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })
      .catch((error) => report('App', 'copying a setup command', error))}>{copied ? 'Copied. Paste it to your AI' : 'Copy prompt for your AI'}</button>
  );
}

const TABS = { ai: 'AI provider', voice: 'Explanation voice' };
export type Tab = keyof typeof TABS;

export function VoiceSetup({ onClose, start = 'ai' }: { onClose(): void; start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start);
  const [config, setConfig] = useState<AiConfig>();
  /** As last saved: the provider in use is not always the one being looked at. */
  const [saved, setSaved] = useState<AiConfig>();
  const [models, setModels] = useState<string[]>([]);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    void loadConfig().then((c) => { setConfig(c); setSaved(c); });
  }, []);
  if (!config || !saved) return null;

  const id = config.provider, p = PROVIDERS[id], key = config.keys[id] ?? '', local = id === 'opencode';
  // In use only if it can be: a provider with nothing filled in is not marked.
  const used = usableKey(saved.provider, saved.keys[saved.provider]) ? saved.provider : undefined;
  // Nothing is saved or used until the box holds a whole key.
  const whole = usableKey(id, key), canUse = id !== used && whole;
  const change = (patch: Partial<AiConfig>) => { setConfig({ ...config, ...patch }); setStatus(''); };

  /** Save keeps what is filled in here. Use also makes this the provider that draws, once its key passes. */
  const save = async (use: boolean) => {
    if (!whole) return;
    setBusy(true);
    const next = { ...config, provider: saved.provider, keys: withTyped(saved.keys, config.keys), blocks: { ...config.blocks } };
    delete next.blocks[id];
    await saveConfig(next);
    setSaved(next);
    // Find a bad key or a missing model now, not after a long explanation.
    setStatus(`Checking with ${p.name}…`);
    try {
      const found = await checkKey(id, key.trim());
      setModels(found);
      const model = next.models[id] || p.model;
      if (found.length && !found.includes(model)) {
        setStatus(`The key works, but ${model} is not listed. Choose a model below and try again.`);
        return setBusy(false);
      }
    } catch (error) {
      setStatus((error as Error).message + '.');
      return setBusy(false);
    }
    // The settings stay open either way: only the person closes them.
    if (use) {
      await saveConfig({ ...next, provider: id });
      setSaved({ ...next, provider: id });
      setStatus(`In use. ${p.name} draws now.`);
    } else setStatus(id === saved.provider ? 'Saved.' : `Saved. Press Use to draw with ${p.name}.`);
    setBusy(false);
  };

  return (
    <Dialog title="Settings" onClose={onClose} className="voice-setup">
      <div className="tabs" role="tablist" aria-label="Settings">
        {(Object.keys(TABS) as Tab[]).map((x) => <button type="button" role="tab" key={x} aria-selected={x === tab} onClick={() => setTab(x)}>{TABS[x]}</button>)}
      </div>
      {tab === 'voice' ? <VoicePanel /> : <form onSubmit={(e) => { e.preventDefault(); void save(false); }}>
        {/* What leaves this computer, drawn the way the app draws. It follows the choices below. */}
        <ol className="route" aria-label="Where your words go">
          <li><b>Your voice</b><small>while you hold the key</small></li>
          <li><b>Speech to text</b><small>here, or your browser maker</small></li>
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
                {x === used ? <small className="used"><Icon name="check" size={11} />In use</small> : <small>{TAGS[x]}</small>}
                {usableKey(x, saved.keys[x]) && <i role="img" aria-label="ready" />}
              </button>
            ))}
            </div>
          </fieldset>

          <div className="detail" key={id}>
            <p className="note">{p.note}</p>
            {local && (
              <CopyPrompt text={opencodeSetup(location.origin).prompt} />
            )}
            {local && (
              <ol className="steps">
                <li>Install it once<Command text={opencodeSetup(location.origin).install} /></li>
                <li>In an empty folder, run this and leave it open<Command text={opencodeSetup(location.origin).serve} /></li>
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
          <label className="switch">
            <input type="checkbox" checked disabled readOnly />
            <span>Online speech recognition<small>Used only while speech downloads, or where it cannot run here. Your voice may then go to your browser’s maker.</small></span>
          </label>
        </div>

        <footer>
          <p className="status-line" role="status">{status || (key && !whole ? `That is not a whole ${local ? 'password' : 'key'}. Paste all of it.` : used && used !== id ? `${PROVIDERS[used].name} is in use now.` : '')}</p>
          <span className="acts">
            <button className={canUse ? 'second' : 'primary'} disabled={busy || !whole}>Save</button>
            <button type="button" className={canUse ? 'primary' : 'second'} disabled={busy || !canUse} onClick={() => void save(true)}>{id === used ? 'In use' : 'Use'}</button>
          </span>
        </footer>
      </form>}
    </Dialog>
  );
}
