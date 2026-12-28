import { useEffect, useState } from 'react';
import { edge, VOICE_URL, VOICES } from '../ai/tts';
import { report } from '../ai/trace';
import { HELPER } from '../persona/pipeline';
import './helper.css';

type Kind = 'voice' | 'captions';
type State = { is: 'testing' } | { is: 'on' } | { is: 'off'; why: string };

/** Whether it is running and answers this site. Asks the helper only: nothing is sent further. */
async function health(kind: Kind) {
  const res = await fetch(`${kind === 'voice' ? VOICE_URL : HELPER}/health`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`The helper answered ${res.status}`);
}

/** The Test button. Each throws unless the helper on this computer answered this site. */
const TESTS: Record<Kind, () => Promise<unknown>> = {
  // A real word is spoken (and not played), so Microsoft being reachable is tested too. It costs nothing.
  voice: () => edge('Ready.', VOICES[0][0]),
  captions: () => health('captions').catch(() => { throw new Error('The transcript helper did not answer'); }),
};

/** What each helper last answered, kept until the page is closed. */
const known: Partial<Record<Kind, Promise<State>>> = {};

/** Asked once after the page loads, and remembered. Not running is an ordinary answer, so it is not reported. */
export const status = (kind: Kind) => (known[kind] ??= health(kind).then((): State => ({ is: 'on' }), (): State => ({ is: 'off', why: '' })));

/** Asks again the next time. */
export const forget = (kind: Kind) => { delete known[kind]; };

/** How to get the helper running: uv first, then the script, which the site itself serves. */
export function setup() {
  const windows = navigator.userAgent.includes('Windows');
  const install = windows ? 'powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"' : 'curl -LsSf https://astral.sh/uv/install.sh | sh';
  // The helper is told to answer only this site.
  const site = location.origin;
  const run = `uv run ${new URL(`${import.meta.env.BASE_URL}unfold-helper.py`, location.href).href} --allow ${site}`;
  const forAI = `Set up the Unfold helper on this computer. It gives a free voice (edge-tts) and reads YouTube transcripts. 1) If uv is not installed, install it: ${install}  2) Then start the helper and leave it running: ${run}  It serves only this computer, on ports 5050 and 5051. Show me the script first if I ask.`;
  // What the first-visit tour copies: the person's own AI agent does the free set-up in their terminal.
  const free = `Set up the free Unfold helper on this computer: the voice, YouTube transcripts and OpenCode. 1) If uv is not installed, install it: ${install}  2) Make sure Node.js is installed (OpenCode needs it). 3) Start the helper and leave it running: ${run} --opencode  It serves only this computer, on ports 5050, 5051 and 4096. Show me the script first if I ask.`;
  return { windows, install, run, forAI, free };
}

/** Whether the free helper on this computer is running, and how to start it. */
export function Helper({ kind }: { kind: Kind }) {
  const [state, setState] = useState<State>({ is: 'testing' });
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState('');

  // Asked the first time it is shown. After that only Test asks again.
  useEffect(() => { let gone = false; void status(kind).then((next) => gone || setState(next)); return () => { gone = true; }; }, [kind]);

  const test = async () => {
    setState({ is: 'testing' });
    try {
      await TESTS[kind]();
      known[kind] = Promise.resolve({ is: 'on' });
      setState({ is: 'on' });
      setOpen(false);
    } catch (error) {
      report(kind === 'voice' ? 'Explain' : 'Creases', 'testing the helper', error);
      const off: State = { is: 'off', why: (error as Error).message };
      known[kind] = Promise.resolve(off);
      setState(off);
      setOpen(true);
    }
  };

  const { windows, install, run, forAI } = setup();
  const copy = (name: string, text: string) => void navigator.clipboard?.writeText(text)
    .then(() => { setCopied(name); setTimeout(() => setCopied(''), 1500); })
    .catch((error) => report('App', 'copying a setup command', error));
  const command = (name: string, text: string) => (
    <button type="button" className="helper-cmd" onClick={() => copy(name, text)}><code>{text}</code><span>{copied === name ? 'Copied' : 'Copy'}</span></button>
  );
  const what = kind === 'voice' ? 'Voice helper' : 'Transcript helper';

  return (
    <div className="helper" data-is={state.is}>
      {/* The easy way comes first: the person's own AI agent does the whole set-up. */}
      {state.is === 'off' && (
        <button type="button" className="btn primary helper-ai" onClick={() => copy('ai', forAI)}>
          {copied === 'ai' ? 'Copied. Paste it to your AI, then press Test' : 'Copy prompt for your AI'}
        </button>
      )}
      <div className="helper-row">
        <span className="helper-state" role="status">
          <i aria-hidden="true" />
          {state.is === 'on' ? `${what} is online` : state.is === 'off' ? `${what} is offline` : `Checking the ${what.toLowerCase()}…`}
        </span>
        {/* Test is always there: the helper may have been closed since it was last asked. */}
        <button type="button" className="btn" disabled={state.is === 'testing'} onClick={() => void test()}>Test</button>
        {state.is === 'off' && <button type="button" className="helper-how" aria-expanded={open} onClick={() => setOpen(!open)}>By hand</button>}
      </div>
      {state.is === 'off' && state.why && <p className="helper-why">{state.why}.</p>}
      {open && state.is === 'off' && (
        <div className="helper-steps">
          <p>About 2 minutes, once. Open {windows ? 'PowerShell' : 'a terminal'} and run:</p>
          <p className="step">1. Install uv (skip it if you have it), then open a new window.</p>
          {command('install', install)}
          <p className="step">2. Start the helper, and keep the window open.</p>
          {command('run', run)}
          <p>If the browser asks to let this site reach your computer, press <b>Allow</b>. Then press <b>Test</b>.</p>
        </div>
      )}
    </div>
  );
}
