import { count } from '../pulse';
import { useEffect, useRef, useState } from 'react';
import { describe, diagramBuilder, ignored, order } from '../ai/diagram';
import { draw, offTopic } from '../ai/draw';
import { narrator } from '../ai/explain';
import { addEntry, type Entry } from '../ai/log';
import { AiError, IDS, loadConfig, patienceFor, PROVIDERS, saveConfig, setBlock, type AiConfig, type ProviderId } from '../ai/providers';
import { getReady, installed, listen, meter, speechMode, VOCABULARY } from '../ai/speech';
import { listenTiny, tinyWorks, TINY_MB, tinyMB, watchTiny } from '../ai/tiny';
import { report } from '../ai/trace';
import type { Editor } from '../editor/editor';
import { unionBounds } from '../shapes/geometry';
import { isLinear, type Box, type El } from '../shapes/types';
import type { Session } from '../storage/session';
import { VoiceHistory } from './History';
import { Elapsed, Icon, Ring, LogoRing, Tip } from './Icons';
import { copyStart } from './Helper';
import { VoiceSetup } from './VoiceSetup';
import { useStore } from './hooks';

type State = 'idle' | 'listening' | 'thinking' | 'done' | 'error';
interface Action { label: string; run(): void }
/** `` ` `` because Fn never reaches a web page: the keyboard handles it itself. */
const KEY = 'Backquote';
const wait = (until: number) => {
  const s = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  return s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`;
};

/** A time said the way a person would: 850 ms, 2.4 s, 24 s, 1 min 5 s. */
const spent = (ms: number) => {
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  if (ms < 9950) return `${(ms / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};

export function Notch({ editor, session }: { editor: Editor; session: Session }) {
  const [state, setState] = useState<State>('idle');
  const [text, setText] = useState('');
  const [actions, setActions] = useState<Action[]>([]);
  /** The message is how long a drawing took, so it gets the stopwatch. */
  const [timed, setTimed] = useState(false);
  /** The words have gone to the AI, so the clock is running. */
  const [asked, setAsked] = useState(false);
  /** A speech model arriving, or just arrived: how much of it is in, where that can be known. */
  const [fetching, setFetching] = useState<{ value?: number }>();
  const [setup, setSetup] = useState(false);
  const [history, setHistory] = useState(false);
  const [limit, setLimit] = useState<{ name: string; until: number }>();
  const [, tick] = useState(0);
  const [who, setWho] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number; name: string; box?: Box }>();
  const stop = useRef<() => void>(() => {});
  const cancel = useRef<() => void>(() => {});
  const start = useRef<() => void>(() => {});
  const level = useRef<() => number>(() => 0);
  useStore(editor);

  // A limit counts down on the closed notch, so it is seen before anyone starts to talk.
  const check = useRef(async () => {
    const c = await loadConfig(), block = c.blocks[c.provider];
    setLimit(block?.why === 'limit' ? { name: PROVIDERS[c.provider].name, until: block.until } : undefined);
  });
  useEffect(() => { void check.current(); }, [setup]);
  // A saved speech model is loaded ahead of time, so the first press does not wait for it.
  useEffect(() => {
    void getReady('en-US').catch((error) => report('Hold to talk', 'getting ready', error));
  }, []);
  useEffect(() => {
    if (!limit) return;
    const t = setInterval(() => (Date.now() >= limit.until ? setLimit(undefined) : tick((n) => n + 1)), 1000);
    return () => clearInterval(t);
  }, [limit]);

  useEffect(() => {
    let timer = 0, busy = false, held = false, abort: AbortController | null = null;
    const rest = (next: State, message: string, ms: number, offers: Action[] = []) => {
      setState(next);
      setText(message);
      setActions(offers);
      setTimed(false);
      setFetching(undefined);
      clearTimeout(timer);
      timer = window.setTimeout(() => { setState('idle'); setActions([]); }, ms);
    };
    /** Drops whatever is in hand: nothing more is sent, and nothing half drawn stays. */
    const dropped = (message: string) => rest('done', message, 1800);
    cancel.current = () => { if (held || busy) { held = false; abort?.abort(); } };
    const switchTo = async (c: AiConfig, id: ProviderId) => saveConfig({ ...c, provider: id });
    const others = (c: AiConfig) => IDS.filter((id) => id !== c.provider && c.keys[id] && !c.blocks[id]);
    const settings: Action = { label: 'Settings', run: () => { setState('idle'); setSetup(true); } };

    /** Sends words already spoken. Used after listening, and again for Retry without repeating them. */
    const send = async (said: string, heard: number, local: boolean, released: number, control = new AbortController()) => {
      busy = true;
      narrator.close();
      // Set before anything is awaited, so Esc always has something to cancel.
      abort = control;
      setActions([]);
      clearTimeout(timer);
      setState('thinking');
      setText(said);
      setTimed(false);
      const c = await loadConfig();
      if (control.signal.aborted) { busy = false; dropped('Stopped. Nothing was added.'); return; }
      const id = c.provider, name = PROVIDERS[id].name, model = c.models[id] || PROVIDERS[id].model;
      const since = () => Math.round(performance.now() - released);
      const boardId = session.board!.id;
      const entry: Entry = { at: Date.now(), provider: name, model, said, reply: '', failedAt: 'model', local, tokensIn: 0, tokensOut: 0, heard, first: 0, total: 0 };
      const record = (error?: string) => {
        entry.total = since();
        if (error) entry.error = error;
        else delete entry.failedAt;
        void addEntry(boardId, entry).catch(() => {});
      };
      const base = editor.elements, board = editor.opened;
      // Every request is a drawing of its own: the AI is not shown the board, so it cannot join or change one.
      const known = describe([]);
      const build = diagramBuilder(base, known, { ...editor.style, fill: 'none' }, editor.toWorld(editor.size.w / 2, editor.size.h / 2), Math.max(800, editor.size.w - 220));
      // Shapes appear one at a time, even when a provider sends the whole reply in one piece.
      const had = new Set(base.map((e) => e.id)), shown = new Set<string>();
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      let target = base, pacer = 0, drawn: () => void = () => {};
      const step = () => {
        pacer = 0;
        if (editor.opened !== board || control.signal.aborted) return drawn();
        const waiting = order(base, target).filter((e) => !shown.has(e.id));
        for (const e of still ? waiting : waiting.slice(0, 1)) shown.add(e.id);
        if (!entry.first && shown.size) entry.first = since();
        // Frame the finished drawing first, so the view holds still while it fills in.
        editor.preview(target);
        reveal(editor, target.filter((e) => !had.has(e.id)));
        editor.preview(target.filter((e) => had.has(e.id) || shown.has(e.id)));
        const fresh = order(base, target), boxes = fresh.filter((e) => !isLinear(e) && e.kind !== 'text'), seen = boxes.filter((e) => shown.has(e.id));
        const last = seen.at(-1);
        if (last) {
          const p = editor.toScreen({ x: last.x, y: last.y }), z = editor.view.zoom;
          setProgress({ done: seen.length, total: boxes.length, name: last.text ?? '', box: { x: p.x, y: p.y, w: last.w * z, h: last.h * z } });
        }
        // An arrow follows its box quickly; the next box waits long enough to be seen.
        if (waiting.length > 1 && !still) pacer = window.setTimeout(step, waiting[1].kind === 'arrow' ? 90 : 240);
        else drawn();
      };
      let late = false;
      // Silence from the provider must not leave the notch spinning.
      let patience = window.setTimeout(() => { late = true; abort?.abort(); }, patienceFor(id));
      editor.locked = true;
      setProgress(undefined);
      setWho(name);
      try {
        // The clock the person sees starts when the words go to the AI.
        const sent = performance.now();
        setAsked(true);
        const usage = await draw({ id, key: c.keys[id]!, model, signal: abort.signal }, said, known.text, (lines) => {
          clearTimeout(patience);
          patience = window.setTimeout(() => { late = true; abort?.abort(); }, patienceFor(id));
          // Another board was opened: drop this reply.
          if (editor.opened !== board) return abort?.abort();
          entry.reply = lines;
          target = build(lines);
          if (!pacer) step();
        });
        Object.assign(entry, usage);
        if (editor.opened !== board) return setState('idle');
        entry.failedAt = 'drawing';
        const off = offTopic(entry.reply);
        const lost = off ? [] : ignored(entry.reply, known.els);
        if (lost.length) report('Hold to talk', 'reading the reply', `Ignored ${lost.length} ${lost.length === 1 ? 'line' : 'lines'}: ${lost.join(' | ')}`);
        if (order(base, target).some((e) => !shown.has(e.id))) await new Promise<void>((ok) => { drawn = ok; if (!pacer) step(); });
        if (editor.opened !== board) return setState('idle');
        if (control.signal.aborted) { editor.preview(base); record('Cancelled.'); return dropped('Stopped. Nothing was added.'); }
        editor.preview(target);
        if (!editor.keep(base)) {
          if (off) {
            record('Not something to draw.');
            return rest('error', 'I only draw. Try “how a login works”.', 6000);
          }
          record('The reply had nothing that could be drawn.');
          return rest('error', 'Nothing to draw from that. Try naming the parts.', 6000, [{ label: 'Retry', run: () => void send(said, 0, local, performance.now()) }]);
        }
        const before = new Set(base);
        entry.sketch = editor.elements.filter((e) => !before.has(e));
        record();
        const drawnBoxes = entry.sketch.filter((e) => !isLinear(e) && e.kind !== 'text').length;
        const used = `${(entry.tokensIn + entry.tokensOut).toLocaleString()} tokens`;
        const time = spent(performance.now() - sent);
        count('drawing');
        count(`provider:${id}`);
        if (drawnBoxes) count('boxes', drawnBoxes);
        rest('done', `${entry.first ? `Drawn in ${time} · ${drawnBoxes} ${drawnBoxes === 1 ? 'box' : 'boxes'}` : `Updated in ${time}`} · ${used}`, 6000);
        setTimed(true);
      } catch (error) {
        const cancelled = abort.signal.aborted && !late;
        if (editor.opened === board) editor.preview(base);
        const failed = late ? new AiError('network', `${name} did not answer in time`) : error instanceof AiError ? error : new AiError('other', (error as Error).message);
        record(cancelled ? 'Cancelled.' : failed.message);
        if (!cancelled) report('Hold to talk', entry.failedAt === 'drawing' ? 'drawing the reply' : `asking ${name}`, failed);
        if (cancelled) return editor.opened === board ? dropped('Stopped. Nothing was added.') : setState('idle');
        // Remember what will keep failing, so the next press says so at once.
        if (failed.problem === 'limit' || failed.problem === 'key' || failed.problem === 'credit') {
          const until = failed.retryAt || Date.now() + 600_000;
          await setBlock(id, { until, why: failed.problem === 'limit' ? 'limit' : failed.message });
          void check.current();
        }
        const again = (provider?: ProviderId): Action => ({
          label: provider ? `Send with ${PROVIDERS[provider].name}` : 'Retry',
          run: () => void (async () => {
            if (provider) await switchTo(await loadConfig(), provider);
            void check.current();
            await send(said, 0, local, performance.now());
          })(),
        });
        const fresh = await loadConfig();
        // Closed or restarted since it was set up: the one line that starts it is a press away.
        const off: Action[] = id === 'opencode' && /is not running/.test(failed.message)
          ? [{ label: 'Copy start command', run: () => void copyStart().then(() => rest('done', 'Copied. Run it, keep it open, then try again.', 8000, [again()])).catch((why) => report('App', 'copying a setup command', why)) }]
          : [];
        const offers = [...off, ...others(fresh).slice(0, 2).map(again), ...(fresh.blocks[id] ? [] : [again()]), settings];
        rest('error', `${failed.message}${failed.retryAt ? `. Ready in ${wait(failed.retryAt)}` : ''}. Your words are kept.`, 30_000, offers);
      } finally {
        clearTimeout(patience);
        clearTimeout(pacer);
        busy = false;
        setProgress(undefined);
        setAsked(false);
        editor.locked = false;
      }
    };

    start.current = () => {
      if (busy || held || editor.locked) return;
      let step = 'getting ready';
      held = true;
      clearTimeout(timer);
      // The microphone must not hear the lesson.
      narrator.pause();
      void (async () => {
        const c = await loadConfig();
        const lang = 'en-US';
        const id = c.provider, block = c.blocks[id];
        // Everything that can be known to fail is said now, before any talking.
        const no = (message: string, offers: Action[] = [settings]) => { held = false; report('Hold to talk', step, message); rest('error', message, 8000, offers); };
        if (!c.keys[id]) { held = false; setState('idle'); setSetup(true); return; }
        if (!navigator.onLine) return no('You are offline. Voice drawing needs the internet.', []);
        if (block) {
          const switches = others(c).slice(0, 2).map((other): Action => ({
            label: `Use ${PROVIDERS[other].name}`,
            run: () => void switchTo(c, other).then(() => { void check.current(); // Not over the top of a new recording that has already begun.
              if (!held && !busy) rest('done', `Now using ${PROVIDERS[other].name}. Hold the key and speak.`, 3000); }),
          }));
          return no(block.why === 'limit' ? `${PROVIDERS[id].name} limit reached. Ready in ${wait(block.until)}.` : `${block.why}. Check it in settings.`, [...switches, settings]);
        }
        step = 'starting speech recognition';
        const mode = await speechMode(lang);
        if (!held) return;
        if (mode === 'downloading') {
          held = false;
          // Only our own download can be measured: the browser says nothing until its model has arrived.
          const ours = tinyWorks();
          const say = () => {
            rest('done', `Wait, downloading speech · ${ours ? `${tinyMB()} of ${TINY_MB} MB` : 'about 200 MB'}`, 600_000);
            setFetching({ value: ours ? tinyMB() / TINY_MB : undefined });
          };
          say();
          // Not over the top of something that has begun since.
          const stop = ours ? watchTiny(() => { if (!held && !busy) say(); }) : () => {};
          void installed().then((ready) => {
            stop();
            if (held || busy) return;
            if (ready) {
              rest('done', 'Speech is ready. Hold ` and speak.', 6000);
              return setFetching({ value: 1 });
            }
            report('Hold to talk', 'downloading the speech model', 'It did not finish');
            rest('error', 'The speech download did not finish. Try again.', 6000);
          });
          return;
        }
        if (mode === 'none') return no('This browser cannot recognise speech on this computer.');

        setText('');
        setActions([]);
        setState('listening');
        step = 'listening';
        const began = performance.now();
        let failed = '';
        const words = editor.elements.flatMap((e) => (e.text ? [e.text] : []));
        const fail = (error: string) => {
          failed = error === 'not-allowed' ? 'Microphone access was blocked.' : `Speech recognition failed (${error}).`;
          report('Hold to talk', 'listening', failed);
          stop.current();
        };
        // tinyasr hears through its own microphone; the browser's recogniser needs a second one for the glow.
        const tiny = mode === 'tiny' ? listenTiny([...VOCABULARY, ...words.slice(0, 40)], setText, fail) : undefined;
        const ear = tiny ?? listen(lang, mode === 'device', words, setText, fail);
        const mic = tiny ? { level: tiny.level, stop() {} } : meter();
        level.current = mic.level;
        const go = await new Promise<boolean>((ok) => {
          stop.current = () => ok(true);
          abort = new AbortController();
          abort.signal.addEventListener('abort', () => ok(false));
        });
        held = false;
        mic.stop();
        if (!go) { ear.abort(); dropped('Cancelled. Nothing was sent.'); return; }
        const released = performance.now();
        // A tap with nothing said is not something broken.
        const spoke = released - began > 1000;
        busy = true;
        setState('thinking');
        const control = abort!;
        step = 'turning speech into text';
        const said = await ear.stop();
        busy = false;
        if (control.signal.aborted) return dropped('Cancelled. Nothing was sent.');
        if (failed) return rest('error', failed, 6000);
        if (!said && spoke) report('Hold to talk', step, 'No words were heard');
        if (!said) return rest('error', 'I did not catch that. Hold the key while you speak.', 2600);
        step = 'sending your words';
        await send(said, Math.round(performance.now() - released), mode !== 'online', released, control);
      })().catch((error: Error) => {
        report('Hold to talk', step, error);
        held = busy = false;
        editor.locked = false;
        rest('error', `Hold to talk failed while ${step}: ${error.message}`, 8000, [settings]);
      });
    };

    const down = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea') || document.querySelector('dialog:modal') || editor.editing;
      if (e.code === 'Escape' && (held || busy)) { e.stopImmediatePropagation(); cancel.current(); return; }
      // The notch's two windows. H alone is the Pan tool, so history takes Shift with it.
      const plain = !typing && !held && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (e.key === ',' && plain) { e.preventDefault(); setSetup(true); return; }
      if (e.key.toLowerCase() === 'h' && e.shiftKey && plain) { e.preventDefault(); e.stopImmediatePropagation(); setHistory(true); return; }
      if (e.code !== KEY || typing || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      if (!e.repeat) start.current();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== KEY || !held) return;
      stop.current();
      held = false;
    };
    const blur = () => { if (held) { held = false; abort?.abort(); } };
    addEventListener('keydown', down, true);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    return () => { removeEventListener('keydown', down, true); removeEventListener('keyup', up); removeEventListener('blur', blur); clearTimeout(timer); abort?.abort(); };
  }, [editor, session]);

  const drawing = state === 'thinking' && progress;
  const label = drawing ? `Drawing ${progress.name}` : state === 'idle' ? (limit ? `${limit.name} limit: ${wait(limit.until)}` : 'Hold ` and speak')
    : state === 'listening' ? (text.length > 90 ? `…${text.slice(-90)}` : text || 'Listening') : text;
  return (
    <>
      <div className="notch" data-state={state} data-fetching={(fetching && state === 'done') || undefined} data-actions={actions.length ? '' : undefined}>
        <button
          className="notch-main"
          aria-label="Speak a diagram: hold this button or the backtick key"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current(); }}
          onPointerUp={() => stop.current()}
          onPointerCancel={() => stop.current()}
        >
          {state === 'thinking' && <Ring name={who || 'Groq'} value={progress && progress.done / progress.total} />}
          {fetching && state === 'done' && <LogoRing value={fetching.value} />}
          <span className="notch-label" role="status">{timed && state === 'done' && <Icon name="timer" size={14} />}{label}</span>
          {drawing && <span className="notch-count">{progress.done} of {progress.total}</span>}
          {state === 'thinking' && asked && <Elapsed />}
        </button>
        {(state === 'listening' || state === 'thinking') && <Glow key={state} level={state === 'listening' ? level : undefined} />}
        {actions.length > 0 && <div className="notch-actions">{actions.map((a) => <button key={a.label} onClick={a.run}>{a.label}</button>)}</div>}
        {(state === 'listening' || state === 'thinking') && (
          <button className="notch-stop" title="Esc" onClick={() => cancel.current()}>
            <Icon name="close" size={12} />{state === 'listening' ? 'Cancel' : 'Stop'}
          </button>
        )}
        <button className="notch-log" aria-keyshortcuts="Shift+H" onClick={() => setHistory(true)}>History<Tip name="History" keys="Shift H" /></button>
        <button className="notch-gear" aria-label="Settings" aria-keyshortcuts="," onClick={() => setSetup(true)}>···<Tip name="Settings" keys="," /></button>
      </div>
      {drawing && progress.box && (
        <span className="spot" aria-hidden="true" style={{ translate: `${progress.box.x - 8}px ${progress.box.y - 8}px`, width: progress.box.w + 16, height: progress.box.h + 16 }} />
      )}
      {history && session.board && <VoiceHistory editor={editor} boardId={session.board.id} name={session.board.name} onClose={() => setHistory(false)} />}
      {setup && <VoiceSetup onClose={() => setSetup(false)} />}
    </>
  );
}

/** Moves to the new drawing if any of it is off screen, never closer than 100%. Older ones do not shrink the view. */
function reveal(editor: Editor, fresh: El[]) {
  const b = unionBounds(fresh);
  if (!b) return;
  const a = editor.toScreen({ x: b.x, y: b.y }), z = editor.toScreen({ x: b.x + b.w, y: b.y + b.h });
  if (a.x < 0 || a.y < 56 || z.x > editor.size.w || z.y > editor.size.h) {
    editor.fit(0, 0, fresh);
    if (editor.view.zoom > 1) editor.resetZoom();
  }
}

/** A soft light hugging the notch. It only brightens and dims: nothing moves. */
function Glow({ level }: { level?: { current: () => number } }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    // Without a voice to follow (thinking), or with reduced motion, it holds still.
    if (!level || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 0, heard = 0, shown = 0, before = performance.now();
    const paint = (t: number) => {
      const dt = Math.min(t - before, 50);
      before = t;
      const now = level.current();
      // Smoothed twice and slow to fall, so single syllables never show as bumps.
      heard += (now - heard) * (1 - Math.exp(-dt / (now > heard ? 140 : 700)));
      shown += (heard - shown) * (1 - Math.exp(-dt / 220));
      ref.current!.style.opacity = String(0.45 + Math.min(1, shown * 1.4) * 0.55);
      frame = requestAnimationFrame(paint);
    };
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [level]);
  return <span className="notch-glow" aria-hidden="true"><span ref={ref} /></span>;
}
