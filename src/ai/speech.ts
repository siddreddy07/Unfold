/** Speech to text while the key is held: tinyasr (tiny.ts) where it runs, else the browser's own recogniser. */
import { fetchTiny, tinySaved, tinyWorks, warmTiny } from './tiny';
import { report } from './trace';

interface Recognition extends EventTarget {
  lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean; phrases?: unknown[];
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
interface RecognitionClass {
  new (): Recognition;
  available?(o: { langs: string[]; processLocally: boolean }): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  install?(o: { langs: string[]; processLocally: boolean }): Promise<boolean>;
}
const scope = () => window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass; SpeechRecognitionPhrase?: new (p: string, b: number) => unknown };
const Impl = () => scope().SpeechRecognition ?? scope().webkitSpeechRecognition;

export type Mode = 'tiny' | 'device' | 'online' | 'downloading' | 'none';

/** The browser's download of its speech model. It says when it ends, never how far it has got. */
let installing: Promise<boolean> = Promise.resolve(false);
export const installed = () => installing;

/** A download that ended without a model: the browser's online service is used instead. */
let failed = false;

/** Loads a saved tinyasr model ahead of the first press, unless the browser's own model will be used anyway. */
export async function getReady(lang: string) {
  if (tinyWorks() && (await own(lang)) !== 'available' && (await tinySaved())) await warmTiny();
}

/** The browser's own model for this language, on this computer: installed, to be had, or neither. */
const own = async (lang: string) => Impl()?.available?.({ langs: [lang], processLocally: true }).catch(() => 'unavailable' as const);

/**
 * Where speech would be recognised. The browser's own model if it is already installed: it is quicker and
 * nothing has to be fetched. Else tinyasr; while it downloads the person is asked to wait. Where
 * tinyasr cannot run: the browser fetches its model if it can, and else uses its online service.
 */
export async function speechMode(lang: string): Promise<Mode> {
  const R = Impl(), state = await own(lang);
  if (state === 'available') return 'device';
  if (tinyWorks()) {
    if (await tinySaved()) {
      if (await warmTiny()) return 'tiny';
    } else {
      const download = fetchTiny();
      installing = download;
      return 'downloading';
    }
  }
  if (!R) return 'none';
  if ((state === 'downloadable' || state === 'downloading') && !failed) {
    installing = R.install?.({ langs: [lang], processLocally: true }).catch(() => false) ?? Promise.resolve(false);
    void installing.then((ready) => { failed = !ready; });
    return 'downloading';
  }
  return 'online';
}

// Words a general recogniser tends to miss.
export const VOCABULARY = ['API gateway', 'load balancer', 'microservice', 'database', 'cache', 'Redis', 'Kafka', 'queue', 'webhook', 'flowchart', 'frontend', 'backend', 'Postgres', 'CDN', 'auth'];
let phrasesWork = true;

export function listen(lang: string, local: boolean, words: string[], onText: (text: string) => void, onFail: (error: string) => void) {
  const R = Impl()!;
  const rec = new R();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  if (local) rec.processLocally = true;
  const Phrase = scope().SpeechRecognitionPhrase;
  if (local && Phrase && phrasesWork && 'phrases' in rec) rec.phrases = [...VOCABULARY, ...words.slice(0, 40)].map((w) => new Phrase(w, 3));
  // The recogniser may stop by itself in a long pause; carry on until the key is let go.
  let text = '', before = '', stopping = false, fatal = false, ended: () => void = () => {}, first: () => void = () => {};
  const done = new Promise<void>((ok) => { ended = ok; });
  rec.onresult = (e) => { text = [before, ...Array.from(e.results, (r) => r[0].transcript)].join(' ').replace(/\s+/g, ' ').trim(); onText(text); if (text) first(); };
  rec.onerror = (e) => {
    if (e.error === 'phrases-not-supported') phrasesWork = false;
    if (e.error === 'aborted' || e.error === 'no-speech') return;
    fatal = true;
    onFail(e.error);
  };
  rec.onend = () => {
    if (stopping || fatal) return ended();
    before = text;
    rec.start();
  };
  rec.start();
  return {
    /**
     * Takes what has been heard as soon as it settles, within a third of a second. With nothing heard yet,
     * as with a short sentence and a slow line, the first words are given two seconds to arrive.
     */
    async stop() {
      stopping = true;
      rec.stop();
      const settle = () => Promise.race([done, new Promise((ok) => setTimeout(ok, 320))]);
      if (text) await settle();
      else {
        await Promise.race([done, new Promise<void>((ok) => { first = ok; setTimeout(ok, 2000); })]);
        if (text) await settle();
      }
      rec.onresult = rec.onerror = rec.onend = null;
      return text;
    },
    abort() { rec.onresult = rec.onerror = rec.onend = null; rec.abort(); },
  };
}

/** Loudness of the voice, for the moving line. Nothing is recorded. */
export function meter() {
  let level = 0, stopped = false, release = () => {};
  void navigator.mediaDevices?.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } }).then((stream) => {
    const ctx = new AudioContext(), analyser = ctx.createAnalyser(), data = new Uint8Array(512);
    analyser.fftSize = data.length;
    ctx.createMediaStreamSource(stream).connect(analyser);
    release = () => { stream.getTracks().forEach((t) => t.stop()); void ctx.close(); };
    if (stopped) return release();
    const read = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(data);
      level = Math.min(1, Math.sqrt(data.reduce((s, v) => s + (v - 128) ** 2, 0) / data.length) / 32);
      requestAnimationFrame(read);
    };
    read();
  }).catch((error) => report('Hold to talk', 'opening the microphone', error));
  return { level: () => level, stop() { stopped = true; release(); } };
}
