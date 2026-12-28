import { useEffect, useState } from 'react';
import { report } from '../ai/trace';
import { forget, setup, status } from './Helper';
import { VoiceSetup, type Tab } from './VoiceSetup';
import './tour.css';

const SEEN = 'unfold.toured';
const STEPS = ['Choose your AI', 'Set up the free voice', 'Hold ` and speak', 'Have it explained', 'Creases'];

/** Five short steps, the first time the board is opened. It covers nothing and never comes back. */
export function Tour() {
  const [step, setStep] = useState(() => (localStorage.getItem(SEEN) ? -1 : 0));
  const [settings, setSettings] = useState<Tab>();
  const [voice, setVoice] = useState<'checking' | 'on' | 'off'>('checking');
  const [copied, setCopied] = useState(false);
  const [asked, setAsked] = useState(0);

  // The voice is asked about when its step shows, and again only on request.
  useEffect(() => {
    if (step !== 1) return;
    let gone = false;
    setVoice('checking');
    void status('voice').then((s) => gone || setVoice(s.is === 'on' ? 'on' : 'off'));
    return () => { gone = true; };
  }, [step, asked]);

  if (step < 0) return null;
  const end = () => { localStorage.setItem(SEEN, '1'); setStep(-1); };
  const copy = () => void navigator.clipboard.writeText(setup().forAI)
    .then(() => setCopied(true))
    .catch((error) => report('App', 'copying a setup command', error));
  const last = step === STEPS.length - 1;

  return (
    <>
      {/* Mouse clicks leave focus alone, so hold-` still reaches the board. */}
      <section className="tour" aria-label="Getting started" onMouseDown={(e) => e.preventDefault()}>
        <small>{step + 1} of {STEPS.length}</small>
        <h2>{STEPS[step]}</h2>
        {step === 0 && <>
          <p>Pick a provider and add your key. It draws and explains.</p>
          <button type="button" className="btn" onClick={() => setSettings('ai')}>Open AI settings</button>
        </>}
        {step === 1 && <>
          <p className="tour-voice" data-is={voice} role="status"><i aria-hidden="true" />
            {voice === 'checking' ? 'Checking…' : voice === 'on' ? 'Voice is online. Nothing to do.' : 'Voice is offline.'}</p>
          {voice === 'off' && <>
            <p>Paste this to any AI agent. It sets up the voice and YouTube transcripts.</p>
            <div className="tour-row">
              <button type="button" className="btn" onClick={copy}>{copied ? 'Copied' : 'Copy for your AI'}</button>
              <button type="button" className="tour-link" onClick={() => { forget('voice'); setAsked((n) => n + 1); }}>Check again</button>
            </div>
          </>}
          <button type="button" className="tour-link" onClick={() => setSettings('voice')}>Voice settings</button>
        </>}
        {step === 2 && <>
          <div className="tour-demo" aria-hidden="true">
            <q>Explain auth with JWT and cookies</q>
            <svg viewBox="0 0 260 62">
              <g><rect x="1" y="18" width="62" height="28" rx="8" /><text x="32" y="36">Browser</text></g>
              <path d="M66 32h27m-6-5l6 5-6 5" />
              <g><rect x="96" y="18" width="62" height="28" rx="8" /><text x="127" y="36">Server</text></g>
              <path d="M161 32h27m-6-5l6 5-6 5" />
              <g><rect x="191" y="18" width="68" height="28" rx="8" /><text x="225" y="36">JWT cookie</text></g>
            </svg>
          </div>
          <p>Say it, then let go. It draws.</p>
        </>}
        {step === 3 && <p>Press <kbd>X</kbd>, then Play. It talks you through the diagram.</p>}
        {step === 4 && <p>Add a YouTube link in Creases, and it explains the way that person does.</p>}
        <div className="tour-foot">
          {!last && <button type="button" className="tour-link" onClick={end}>Skip</button>}
          <button type="button" className="btn primary" onClick={() => (last ? end() : setStep(step + 1))}>{last ? 'Done' : 'Next'}</button>
        </div>
      </section>
      {settings && <VoiceSetup start={settings} onClose={() => setSettings(undefined)} />}
    </>
  );
}
