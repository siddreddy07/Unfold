import { useEffect, useState } from 'react';
import { loadConfig, PROVIDERS, saveConfig, usableKey } from '../ai/providers';
import { installed, speechMode } from '../ai/speech';
import { TINY_MB, tinyMB, watchTiny } from '../ai/tiny';
import { report } from '../ai/trace';
import { VOICE_URL } from '../ai/tts';
import { forget, setup, status } from './Helper';
import { Icon } from './Icons';
import { VoiceSetup } from './VoiceSetup';
import './tour.css';

const SEEN = 'unfold.toured';
/** The step reached, so a tour left half way carries on from there. */
const AT = 'unfold.tour-step';
const STEPS = ['Free set-up', 'Hold ` and speak', 'Change it in Settings', 'The rest is up top'];
/** The two tabs of Settings, by the names they have there. */
const TABS = [['ai', 'free', 'AI provider', 'who draws and writes'], ['voice', 'sound', 'Explanation voice', 'who reads it aloud']] as const;
type Speech = 'getting' | 'ready' | 'failed' | 'none';
const SPEECH: Record<Speech, string> = {
  getting: 'Getting speech, first time only…',
  ready: 'Speech to text is ready.',
  failed: 'Speech did not download. Hold ` to try again.',
  none: 'This browser cannot hear you. Use Chrome or Edge.',
};

/** A saved password says nothing about whether OpenCode is running, so it is asked. */
const answers = (password: string) => fetch(`${PROVIDERS.opencode.base}/api/model`, { headers: { authorization: `Basic ${btoa(`opencode:${password}`)}` }, signal: AbortSignal.timeout(5000) })
  .then((res) => res.ok, () => false);

/** Fills in the OpenCode password from the helper, unless the person already set up an AI. */
async function connect(): Promise<boolean> {
  const config = await loadConfig();
  const own = usableKey(config.provider, config.keys[config.provider]);
  if (own && config.provider !== 'opencode') return true;
  // No helper, or one started without OpenCode, is an ordinary answer.
  const password = await fetch(`${VOICE_URL}/setup`, { method: 'POST', signal: AbortSignal.timeout(5000) })
    .then(async (res) => (res.ok ? ((await res.json()) as { password?: string }).password : ''), () => '');
  if (!password) return own && answers(config.keys.opencode!.trim());
  await saveConfig({ ...config, provider: 'opencode', keys: { ...config.keys, opencode: password } });
  return true;
}

/** Three short steps, the first time the board is opened. It covers nothing and never comes back. */
export function Tour() {
  const [step, setStep] = useState(() => (localStorage.getItem(SEEN) ? -1 : Math.min(Math.max(Number(localStorage.getItem(AT)) || 0, 0), STEPS.length - 1)));
  /** The tab Settings is open on, if it is open. */
  const [settings, setSettings] = useState<'ai' | 'voice'>();
  const [voice, setVoice] = useState(false);
  // null until asked, so the second step never claims there is no AI before it knows.
  const [ai, setAi] = useState<boolean | null>(null);
  const [speech, setSpeech] = useState<Speech>('getting');
  // How much of the speech download is in, while there is one of ours to measure.
  const [mb, setMb] = useState(0);
  useEffect(() => watchTiny(() => setMb(tinyMB())), []);
  /** Which was just copied: the prompt, or one of the two commands. */
  const [copied, setCopied] = useState('');
  // Set up by the person's AI agent, or with the commands typed in themselves.
  const [byHand, setByHand] = useState(false);
  // Draw with OpenCode (installed by the set-up) or with the person's own key. Null until they choose:
  // OpenCode, unless an AI is already set up.
  const [picked, setPicked] = useState<boolean | null>(null);

  const [asked, setAsked] = useState(0);

  // Looked at when the card shows, and when the person comes back from their terminal. No timer.
  useEffect(() => {
    if ((step !== 0 && step !== 1) || settings) return;
    let gone = false;
    const look = () => {
      forget('voice');
      void status('voice').then((s) => gone || setVoice(s.is === 'on'));
      void connect().then((ok) => gone || setAi(ok)).catch((error) => report('App', 'connecting the free AI', error));
    };
    look();
    addEventListener('focus', look);
    return () => { gone = true; removeEventListener('focus', look); };
  }, [step, settings, asked]);

  // "Copied" is news for a moment, then the button offers to copy again.
  useEffect(() => {
    if (!copied) return;
    const back = setTimeout(() => setCopied(''), 2000);
    return () => clearTimeout(back);
  }, [copied]);

  // The last step lights up the settings button, which otherwise shows only under the pointer.
  useEffect(() => {
    if (step < 2) return;
    document.documentElement.dataset.peek = '';
    return () => { delete document.documentElement.dataset.peek; };
  }, [step]);

  /** The browser fetches its speech model as the person moves on, so it is there when they speak. */
  const hear = () => void speechMode('en-US').then(async (mode) => {
    if (mode === 'downloading') {
      setSpeech('getting');
      setSpeech((await installed()) ? 'ready' : 'failed');
    } else setSpeech(mode === 'none' ? 'none' : 'ready');
  }).catch((error) => report('App', 'getting speech ready', error));
  // Opened again part way through: speech is looked at as it was on leaving the first step. Once, on arrival.
  useEffect(() => { if (step === 1) hear(); }, []);

  if (step < 0) return null;
  const end = () => { localStorage.setItem(SEEN, '1'); localStorage.removeItem(AT); setStep(-1); };
  const draw = picked ?? ai !== true;
  const { windows, line, free, forAI } = setup();
  const copy = (name: string, text: string) => void navigator.clipboard.writeText(text)
    .then(() => setCopied(name))
    .catch((error) => report('App', 'copying a setup command', error));
  // The voice and the captions come from the helper and are needed, so the first step waits for it.
  const waiting = step === 0 && !voice;
  const next = () => {
    if (step === 0) hear();
    if (step === STEPS.length - 1) end();
    else { localStorage.setItem(AT, String(step + 1)); setStep(step + 1); }
  };

  return (
    <>
      {/* Mouse clicks leave focus alone, so hold-` still reaches the board. */}
      <section className="tour" aria-label="Getting started" onMouseDown={(e) => e.preventDefault()}>
        <small>{step + 1} of {STEPS.length}</small>
        <h2>{STEPS[step]}</h2>
        {step === 0 && <>
          {/* What is needed, then the one thing to choose: who draws. */}
          <ul className="tour-parts" role="status">
            {([
              ['sound', 'Voice', 'reads lessons aloud'],
              ['captions', 'YouTube words', 'for Creases'],
            ] as const).map(([icon, name, does]) => (
              <li key={name} data-on={voice || undefined}>
                <Icon name={icon} size={16} />
                <span><b>{name}</b><small>{voice ? 'ready' : icon === 'captions' ? `${does}, comes with Voice` : `${does} · needed`}</small></span>
                <input type="checkbox" aria-label={name} checked disabled />
              </li>
            ))}
          </ul>
          <fieldset className="tour-draw" data-on={ai || undefined}>
            <legend><Icon name="free" size={14} />Drawing{ai && ' · ready'}</legend>
            {!ai && ([
              [true, 'OpenCode', 'Free, no key. Set up for you.'],
              [false, 'My own AI key', 'Gemini, Groq, Claude, OpenAI and more'],
            ] as const).map(([value, name, about]) => (
              <label key={name}>
                <input type="radio" name="tour-draw" checked={draw === value} onChange={() => { setPicked(value); setCopied(''); }} />
                <span><b>{name}</b><small>{about}</small></span>
              </label>
            ))}
            {!ai && !draw && <>
              <button type="button" className="btn tour-wide" onClick={() => setSettings('ai')}>Add my key</button>
              <small>Add it and press Use. Then the set-up button appears.</small>
            </>}
          </fieldset>
          {/* With their own key chosen, there is nothing to copy until that key is in use. */}
          {(ai || draw) && !(voice && ai) && <>
            <div className="tour-way" role="group" aria-label="How to set up">
              {([[false, 'My AI agent'], [true, 'By hand']] as const).map(([value, name]) => (
                <button key={name} type="button" aria-pressed={byHand === value} onClick={() => setByHand(value)}>{name}</button>
              ))}
            </div>
            {byHand ? <>
              <p className="tour-how">Paste in {windows ? 'PowerShell' : 'Terminal'}{draw && ' (needs Node.js)'}, keep it open.</p>
              <button type="button" className="helper-cmd" onClick={() => copy('run', draw ? `${line} --opencode` : line)}><code>{draw ? `${line} --opencode` : line}</code><span>{copied === 'run' ? 'Copied' : 'Copy'}</span></button>
            </> : <>
              <button type="button" className="btn primary tour-wide" onClick={() => copy('ai', draw ? free : forAI)}>
                <Icon name={copied ? 'check' : 'copy'} size={15} />{copied ? 'Copied' : 'Copy set-up'}
              </button>
              <p className="tour-how">{copied ? 'Now paste it to your AI helper, then come back.' : <>Copy<i>→</i>paste to your AI helper<i>→</i>come back</>}</p>
            </>}
          </>}
        </>}
        {step === 1 && <>
          <p className="tour-say">Try saying <q>Explain auth with JWT and cookies</q></p>
          <p>Say it, let go, it draws. <kbd>X</kbd> explains it.</p>
          {ai === false && <p>Drawing needs an AI. <button type="button" className="tour-link" onClick={() => setSettings('ai')}>Add one in Settings</button></p>}
          <p className="tour-state" role="status"><span data-on={speech === 'ready' || undefined}><i aria-hidden="true" />{SPEECH[speech]}{speech === 'getting' && mb > 0 && ` ${mb} of ${TINY_MB} MB`}</span></p>
        </>}
        {step === 2 && <>
          <p>Point at the notch and press <b className="tour-dots">···</b>, or just press <kbd>,</kbd></p>
          <div className="tour-tabs">
            {TABS.map(([tab, icon, name, does]) => (
              <button key={tab} type="button" onClick={() => setSettings(tab)}>
                <Icon name={icon} size={16} /><b>{name}</b><small>{does}</small>
              </button>
            ))}
          </div>
          <p className="tour-how">Press a tab to look.</p>
        </>}
        {step === 3 && <p>Point at the notch for History. <span className="tour-name"><Icon name="teacher" size={15} />Creases</span>, in the top bar, explains like a YouTuber you pick.</p>}
        <div className="tour-foot">
          {step === 0 && !(voice && ai) && <button type="button" className="btn tour-again" onClick={() => setAsked(asked + 1)}><Icon name="refresh" size={14} />Check again</button>}
          <button type="button" className="btn primary" disabled={waiting} onClick={next}>{step === STEPS.length - 1 ? 'Done' : 'Next'}</button>
        </div>
      </section>
      {settings && <VoiceSetup start={settings} onClose={() => setSettings(undefined)} />}
    </>
  );
}
