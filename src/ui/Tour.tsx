import { useEffect, useState } from 'react';
import { loadConfig, PROVIDERS, saveConfig, usableKey } from '../ai/providers';
import { installed, speechMode } from '../ai/speech';
import { report } from '../ai/trace';
import { VOICE_URL } from '../ai/tts';
import { forget, setup, status } from './Helper';
import { Icon } from './Icons';
import { VoiceSetup } from './VoiceSetup';
import './tour.css';

const SEEN = 'unfold.toured';
const STEPS = ['Free set-up', 'Hold ` and speak', 'The rest is up top'];
type Speech = 'getting' | 'ready' | 'failed' | 'none';
const SPEECH: Record<Speech, string> = {
  getting: 'Getting speech, first time only…',
  ready: 'Speech is ready.',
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
  const [step, setStep] = useState(() => (localStorage.getItem(SEEN) ? -1 : 0));
  const [settings, setSettings] = useState(false);
  const [voice, setVoice] = useState(false);
  const [ai, setAi] = useState(false);
  const [speech, setSpeech] = useState<Speech>('getting');
  const [copied, setCopied] = useState(false);

  // Looked at when the card shows, and when the person comes back from their terminal. No timer.
  useEffect(() => {
    if (step !== 0 || settings) return;
    let gone = false;
    const look = () => {
      forget('voice');
      void status('voice').then((s) => gone || setVoice(s.is === 'on'));
      void connect().then((ok) => gone || setAi(ok)).catch((error) => report('App', 'connecting the free AI', error));
    };
    look();
    addEventListener('focus', look);
    return () => { gone = true; removeEventListener('focus', look); };
  }, [step, settings]);

  // The last step lights up the settings button, which otherwise shows only under the pointer.
  useEffect(() => {
    if (step !== 2) return;
    document.documentElement.dataset.peek = '';
    return () => { delete document.documentElement.dataset.peek; };
  }, [step]);

  if (step < 0) return null;
  const end = () => { localStorage.setItem(SEEN, '1'); setStep(-1); };
  const copy = () => void navigator.clipboard.writeText(setup().free)
    .then(() => setCopied(true))
    .catch((error) => report('App', 'copying a setup command', error));
  /** The browser fetches its speech model as the person moves on, so it is there when they speak. */
  const hear = () => void speechMode('en-US').then(async (mode) => {
    if (mode === 'downloading') {
      setSpeech('getting');
      setSpeech((await installed()) ? 'ready' : 'failed');
    } else setSpeech(mode === 'none' ? 'none' : 'ready');
  }).catch((error) => report('App', 'getting speech ready', error));
  const next = () => {
    if (step === 0) hear();
    if (step === STEPS.length - 1) end();
    else setStep(step + 1);
  };

  return (
    <>
      {/* Mouse clicks leave focus alone, so hold-` still reaches the board. */}
      <section className="tour" aria-label="Getting started" onMouseDown={(e) => e.preventDefault()}>
        <small>{step + 1} of {STEPS.length}</small>
        <h2>{STEPS[step]}</h2>
        {step === 0 && <>
          <p>{voice && ai ? 'All set.' : 'Paste the prompt into an AI agent in your terminal. It does the rest.'}</p>
          {!(voice && ai) && <button type="button" className="btn" onClick={copy}>{copied ? 'Copied. Paste it to your agent' : 'Set up with your AI agent'}</button>}
          <p className="tour-state" role="status">
            <span data-on={ai || undefined}><i aria-hidden="true" />{ai ? 'AI ready' : 'AI not yet'}</span>
            <span data-on={voice || undefined}><i aria-hidden="true" />{voice ? 'Voice ready' : 'Voice not yet'}</span>
          </p>
          <button type="button" className="tour-link" onClick={() => setSettings(true)}>I have an API key</button>
        </>}
        {step === 1 && <>
          <p className="tour-say">Try saying <q>Explain auth with JWT and cookies</q></p>
          <p>Say it, let go, it draws. <kbd>X</kbd> explains it.</p>
          <p className="tour-state" role="status"><span data-on={speech === 'ready' || undefined}><i aria-hidden="true" />{SPEECH[speech]}</span></p>
        </>}
        {step === 2 && <p>Point at the notch for Settings (<kbd>,</kbd>) and History. <span className="tour-name"><Icon name="teacher" size={15} />Creases</span>, in the top bar, explains like a YouTuber you pick.</p>}
        <div className="tour-foot">
          {step < STEPS.length - 1 && <button type="button" className="tour-link" onClick={end}>Skip</button>}
          <button type="button" className="btn primary" onClick={next}>{step === STEPS.length - 1 ? 'Done' : 'Next'}</button>
        </div>
      </section>
      {settings && <VoiceSetup onClose={() => setSettings(false)} />}
    </>
  );
}
