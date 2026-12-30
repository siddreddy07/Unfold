/** Runs the tinyasr speech engine (WebAssembly) off the page's thread. One session for each press of the key. */
interface Engine {
  memory: WebAssembly.Memory;
  tinyasr_alloc(n: number): number;
  tinyasr_dealloc(p: number, n: number): void;
  tinyasr_clock(): number;
  tinyasr_load(model: number, n: number, vad: number, vn: number, err: number, en: number): number;
  tinyasr_session_new(models: number, lang: number, clock: number, beam: number, lowCpu: number, err: number, en: number): number;
  tinyasr_session_push(session: number, pcm: number, samples: number): number;
  tinyasr_session_set_context(session: number, title: number, description: number, caption: number, score: number): void;
  tinyasr_session_free(session: number): void;
  tinyasr_file_new(models: number, lang: number, beam: number, err: number, en: number): number;
  tinyasr_file_set_context(file: number, title: number, description: number, caption: number, score: number): void;
  tinyasr_file_push(file: number, pcm: number, samples: number): void;
  tinyasr_file_next(file: number): number;
  tinyasr_file_finish(file: number): void;
  tinyasr_file_free(file: number): void;
}
export type ToWorker =
  | { type: 'load'; engines: ArrayBuffer[]; vad: ArrayBuffer; model: ArrayBuffer }
  | { type: 'start'; hints: string } | { type: 'audio'; pcm: Float32Array } | { type: 'stop' } | { type: 'drop' };
export interface Word { text: string; join?: boolean }
export type Heard = { type: 'commit' | 'replace'; words: Word[] } | { type: 'partial'; open: Word[]; tail: Word[] };
export type FromWorker = { type: 'ready' } | { type: 'events'; events: Heard[] } | { type: 'done'; words: Word[] } | { type: 'error'; message: string };

let x: Engine, models = 0, session = 0;
/** The whole recording, heard again at the end: more accurate than the live words, and quicker than finishing them. */
let recorded: Float32Array[] = [], hints = '';
/** The loudest piece so far, and how many quiet ones have come in a row. */
let loudest = 0, quiet = 0;
/**
 * At a pause the live pass hears the whole sentence again, which takes seconds on an ordinary laptop and is
 * thrown away here. So it is never given more than a fifth of a second of quiet; the last pass gets it all.
 */
function pause(pcm: Float32Array) {
  const loud = Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length);
  loudest = Math.max(loudest, loud);
  quiet = loud < Math.max(0.003, loudest * 0.1) ? quiet + 1 : 0;
  return quiet > 5;
}
const send = (m: FromWorker) => postMessage(m);
const memory = () => new Uint8Array(x.memory.buffer);
function read(p: number) {
  if (!p) return '';
  const m = memory();
  let end = p;
  while (m[end]) end++;
  return new TextDecoder().decode(m.slice(p, end));
}
function put(bytes: Uint8Array): [number, number] {
  const p = x.tinyasr_alloc(bytes.length);
  memory().set(bytes, p);
  return [p, bytes.length];
}
const free = ([p, n]: [number, number]) => x.tinyasr_dealloc(p, n);
/** Calls something that answers with a pointer, or with why it could not. */
function made(call: (err: number, size: number) => number) {
  const err = x.tinyasr_alloc(512);
  memory()[err] = 0;
  const p = call(err, 512), why = read(err);
  x.tinyasr_dealloc(err, 512);
  if (!p) throw new Error(why || 'the speech engine could not start');
  return p;
}
const events = (p: number) => JSON.parse(read(p) || '[]') as Heard[];
function drop() {
  if (session) x.tinyasr_session_free(session);
  session = 0;
  recorded = [];
  loudest = quiet = 0;
}
const text = (s: string) => put(new TextEncoder().encode(`${s}\0`));
/** Lends the engine a copy of the sound for one call. */
function lend<T>(pcm: Float32Array, call: (p: number) => T) {
  const size = pcm.length * 4, p = x.tinyasr_alloc(size);
  new Float32Array(x.memory.buffer, p, pcm.length).set(pcm);
  try { return call(p); } finally { x.tinyasr_dealloc(p, size); }
}

function whole(): Word[] {
  const lang = text('en'), file = made((err, size) => x.tinyasr_file_new(models, lang[0], 1, err, size)), known = text(hints), words: Word[] = [];
  x.tinyasr_file_set_context(file, known[0], 0, 0, 0);
  const drain = () => { for (let p; (p = x.tinyasr_file_next(file));) words.push(...(JSON.parse(read(p)) as Word[])); };
  // Five seconds at a time, so the memory the engine needs stays small.
  for (const chunk of recorded) { lend(chunk, (p) => x.tinyasr_file_push(file, p, chunk.length)); drain(); }
  x.tinyasr_file_finish(file);
  drain();
  x.tinyasr_file_free(file);
  free(known);
  free(lang);
  return words;
}

onmessage = async ({ data: m }: MessageEvent<ToWorker>) => {
  try {
    if (m.type === 'load') {
      const env = { env: { now: () => performance.now() / 1000 } };
      // The faster build first: an engine that cannot run it gets the plain one.
      let failed: unknown;
      for (const bytes of m.engines) {
        try { x = (await WebAssembly.instantiate(bytes, env)).instance.exports as unknown as Engine; failed = undefined; break; } catch (e) { failed = e; }
      }
      if (failed) throw failed;
      const model = put(new Uint8Array(m.model)), vad = put(new Uint8Array(m.vad));
      models = made((err, size) => x.tinyasr_load(...model, ...vad, err, size));
      free(model);
      free(vad);
      send({ type: 'ready' });
    } else if (m.type === 'start') {
      drop();
      hints = m.hints;
      const lang = text('en'), known = text(hints);
      // Greedy and in its low-CPU mode: otherwise an ordinary laptop falls behind the person speaking.
      session = made((err, size) => x.tinyasr_session_new(models, lang[0], x.tinyasr_clock(), 1, 1, err, size));
      x.tinyasr_session_set_context(session, known[0], 0, 0, 0);
      free(known);
      free(lang);
    } else if (m.type === 'audio') {
      if (!session) return;
      recorded.push(m.pcm);
      if (pause(m.pcm)) return;
      const heard = lend(m.pcm, (p) => events(x.tinyasr_session_push(session, p, m.pcm.length)));
      if (heard.length) send({ type: 'events', events: heard });
    } else if (m.type === 'stop') {
      send({ type: 'done', words: recorded.length ? whole() : [] });
      drop();
    } else drop();
  } catch (error) {
    send({ type: 'error', message: (error as Error).message });
  }
};
