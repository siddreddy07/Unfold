/**
 * Speech to text on this computer with tinyasr: about 35 MB, downloaded once and kept in its own cache.
 * Where it cannot run, or stops working, speech.ts uses the browser's recogniser instead.
 */
import type { FromWorker, Heard, ToWorker, Word } from './tiny.worker';
import { report } from './trace';

const CACHE = 'unfold-speech-1';
/** One fixed version of the model, so a change there cannot break the app. */
const MODEL = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/';
const FILES = {
  engines: ['speech/tinyasr-relaxed.wasm', 'speech/tinyasr.wasm'],
  vad: `${MODEL}silero_vad.onnx.gz`,
  model: `${MODEL}en-ru-uk.tzf.gz`,
};
const ALL = [...FILES.engines, FILES.vad, FILES.model];
/** The smallest program that uses the vector instructions the engine is built with. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/** Failed in this visit: it is not tried again until the page is opened afresh. */
let broken = false;
export function tinyWorks() {
  return !broken && localStorage.getItem('unfold.tiny') !== 'off' && 'caches' in window && 'DecompressionStream' in window
    && 'AudioWorkletNode' in window && !!navigator.mediaDevices && typeof WebAssembly === 'object' && WebAssembly.validate(SIMD);
}
function giveUp(step: string, error: unknown) {
  broken = true;
  worker?.terminate();
  worker = loading = undefined;
  report('Hold to talk', step, error);
}

/**
 * The second pass did not come in time. What was heard live is used, and the worker, still busy, is started
 * afresh for the next press. With nothing heard live, this computer cannot run it.
 */
function tooSlow(live: string) {
  if (!live) return giveUp('turning speech into text', new Error('this computer is too slow for it'));
  console.warn('[Unfold] Hold to talk › turning speech into text: too slow, so the live words were used');
  worker?.terminate();
  worker = loading = undefined;
}

export async function tinySaved() {
  const cache = await caches.open(CACHE);
  return (await Promise.all(ALL.map((url) => cache.match(url)))).every(Boolean);
}

/** Bytes of the speech files on this computer so far, and who wants to hear as they arrive. */
let got = 0;
const watchers = new Set<() => void>();
const more = (bytes: number) => { got += bytes; watchers.forEach((tell) => tell()); };
/** Whole megabytes, out of the "about 35" that is promised. */
export const TINY_MB = 35;
export const tinyMB = () => Math.min(TINY_MB, Math.round(got / 1e6));
export function watchTiny(tell: () => void) {
  watchers.add(tell);
  return () => { watchers.delete(tell); };
}

let fetching: Promise<boolean> | undefined;
/** Downloads whatever is missing. False if it could not. */
export function fetchTiny() {
  return (fetching ??= (async () => {
    got = 0;
    const cache = await caches.open(CACHE);
    for (const url of ALL) {
      const had = await cache.match(url);
      if (had) { more((await had.blob()).size); continue; }
      const reply = await fetch(url);
      if (!reply.ok) throw new Error(`${reply.status} for ${url.split('/').pop()}`);
      // Counted on its way into the cache.
      const counted = reply.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(chunk, to) { more(chunk.byteLength); to.enqueue(chunk); } }));
      await cache.put(url, new Response(counted, { headers: reply.headers }));
    }
    return true;
  })().catch((error) => { giveUp('downloading the speech model', error); return false; }));
}

let worker: Worker | undefined, loading: Promise<boolean> | undefined;
let heard: (m: FromWorker) => void = () => {};
const post = (m: ToWorker, move: Transferable[] = []) => worker?.postMessage(m, move);

/** The saved bytes, unpacked. */
async function saved(url: string) {
  const reply = await (await caches.open(CACHE)).match(url);
  if (!reply) throw new Error('a speech file is missing');
  const blob = await reply.blob(), head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  if (head[0] !== 0x1f || head[1] !== 0x8b) return blob.arrayBuffer();
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** Loads the saved model, once. False if this browser cannot run it after all. */
export function warmTiny() {
  return (loading ??= (async () => {
    const [vad, model, ...engines] = await Promise.all([FILES.vad, FILES.model, ...FILES.engines].map(saved));
    worker = new Worker(new URL('./tiny.worker.ts', import.meta.url), { type: 'module' });
    await new Promise<void>((ok, no) => {
      const late = setTimeout(() => no(new Error('it took too long to start')), 20_000);
      worker!.onerror = (e) => no(new Error(e.message || 'the speech worker did not start'));
      worker!.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === 'ready') { clearTimeout(late); ok(); } else if (data.type === 'error') no(new Error(data.message));
      };
      post({ type: 'load', engines, vad, model }, [vad, model, ...engines]);
    });
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => heard(data);
    return true;
  })().catch((error) => { giveUp('starting speech recognition', error); return false; }));
}

const join = (words: Word[]) => words.map((w, i) => (i && !w.join ? ' ' : '') + w.text).join('').replace(/\s+/g, ' ').trim();

/** The same shape as the browser's `listen`, with the loudness for the glow: one microphone does both. */
export function listenTiny(hints: string[], onText: (text: string) => void, onFail: (error: string) => void) {
  let frozen: Word[] = [], open: Word[] = [], text = '', level = 0, seconds = 0, closed = false, finished: () => void = () => {};
  let release = () => {};
  const done = new Promise<void>((ok) => { finished = ok; });
  const take = (events: Heard[]) => {
    for (const e of events) {
      if (e.type === 'commit') { frozen = [...frozen, ...e.words]; open = []; }
      else if (e.type === 'replace') { frozen = e.words; open = []; }
      else if (e.type === 'partial') open = [...e.open, ...e.tail];
    }
    const next = join([...frozen, ...open]);
    if (next !== text) onText((text = next));
  };
  heard = (m) => {
    if (m.type === 'events') take(m.events);
    else if (m.type === 'done') { take([{ type: 'replace', words: m.words }]); finished(); }
    else if (m.type === 'error') { giveUp('listening', new Error(m.message)); finished(); onFail(m.message); }
  };
  post({ type: 'start', hints: hints.join(', ') });
  const opened = (async () => {
    // Unprocessed sound: the model learned from raw recordings.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new AudioContext();
    release = () => { release = () => {}; stream.getTracks().forEach((t) => t.stop()); void ctx.close(); };
    await ctx.audioWorklet.addModule('speech/mic.js');
    if (closed) return release();
    const node = new AudioWorkletNode(ctx, 'unfold-mic');
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      level = Math.min(1, Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length) * 5);
      seconds += data.length / ctx.sampleRate;
      post({ type: 'audio', pcm: data }, [data.buffer]);
    };
    ctx.createMediaStreamSource(stream).connect(node);
    if (ctx.state === 'suspended') await ctx.resume();
  })().catch((error: Error) => { release(); onFail(error.name === 'NotAllowedError' ? 'not-allowed' : error.message); });
  const close = () => { closed = true; release(); };
  return {
    level: () => level,
    async stop() {
      // The end of the last word is still on its way from the microphone.
      await opened;
      await new Promise((ok) => setTimeout(ok, 150));
      close();
      post({ type: 'stop' });
      let late = 0;
      // The whole recording is heard again, so a long one is given longer.
      await Promise.race([done, new Promise<void>((ok) => { late = window.setTimeout(() => { tooSlow(text); ok(); }, 8000 + seconds * 1000); })]);
      clearTimeout(late);
      heard = () => {};
      return text;
    },
    abort() { close(); heard = () => {}; post({ type: 'drop' }); },
  };
}
