/**
 * Plays a script one sentence at a time and knows which word is being said.
 * A sentence is a `Clip`: audio from a voice service, or a silent clock when there is none.
 */
export interface Cue {
  targets: string[];
  text: string;
  /** How to say it, for voices that can. */
  mood?: string;
  /** Extra silence after it, in seconds. */
  pause?: number;
}

export interface Clip {
  /** Seconds, at normal speed. */
  duration: number;
  /** For a paid voice: true when this cost no credits now. */
  saved?: boolean;
  /** Seconds played so far. */
  time(): number;
  /** Where the word being said starts, if the voice reports it. */
  at?(): number;
  play(): Promise<void> | void;
  pause(): void;
  stop(): void;
  setRate(rate: number): void;
  setMuted(muted: boolean): void;
}

export interface Source {
  load(text: string, mood?: string): Promise<Clip>;
  /** Fetches the next sentence early, so there is no gap before it. */
  prefetch?(text: string, mood?: string): void;
}

export type Status = 'off' | 'writing' | 'playing' | 'paused' | 'ended' | 'error';
export interface Offer { label: string; run(): void }

/** Time between sentences. */
const BREATH = 450, TICK = 80;

/** How long a word takes compared with the others, in milliseconds at normal speed. */
export const wordMs = (word: string) => 200 + word.length * 45 + (/[.,!?;:]$/.test(word) ? 180 : 0);
export const speakingSeconds = (text: string) => (text.match(/\S+/g) ?? []).reduce((sum, w) => sum + wordMs(w), 0) / 1000;

/** Characters in one caption: about two lines on screen, three at the very most, and quick for the voice to make. */
export const CAPTION = 130;

/** A long line in pieces, cut where a speaker would breathe. Nothing is left out. */
export function short(text: string, most = CAPTION): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length > most) {
    const head = rest.slice(0, most + 1);
    // The end of a sentence, else a comma, else before a joining word, else between words.
    const at = [/[.!?;] /g, /, /g, / (?=(?:and|so|but|because|then) )/g, / /g]
      .map((mark) => [...head.matchAll(mark)].map((m) => m.index + m[0].trimEnd().length).filter((i) => i >= most / 3).at(-1))
      .find((i) => i !== undefined) ?? most;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  return rest ? [...out, rest] : out;
}

/** Keeps talking pace with no sound. */
export function silentClip(text: string): Clip {
  const duration = speakingSeconds(text);
  let rate = 1, played = 0, since = 0;
  const time = () => Math.min(duration, played + (since ? ((Date.now() - since) / 1000) * rate : 0));
  const pause = () => { played = time(); since = 0; };
  return {
    duration,
    time,
    play: () => { since ||= Date.now(); },
    pause,
    stop: pause,
    setRate: (next) => { const on = since; pause(); rate = next; if (on) since = Date.now(); },
    setMuted: () => {},
  };
}

/** Where the word being said starts, given how far through the sentence the voice is (0 to 1). */
export function wordAt(text: string, fraction: number): number {
  const words = [...text.matchAll(/\S+/g)];
  let left = fraction * words.reduce((sum, w) => sum + wordMs(w[0]), 0);
  for (const w of words) {
    left -= wordMs(w[0]);
    if (left < 0) return w.index;
  }
  return text.length;
}

export class Narrator {
  status: Status = 'off';
  cues: Cue[] = [];
  index = 0;
  /** Where the current word starts in the current sentence. */
  at = 0;
  /** False while the script is still arriving. */
  complete = false;
  muted = false;
  rate = 1;
  /** The teacher's own speed, on top of the chosen one. */
  pace = 1;
  /** Shown instead of captions after a failure, or beside them as a note. */
  message = '';
  /** Why there is no sound, if there should be. */
  noVoice = '';
  /** Whether the sentence's sound was already paid for. Unset for a free voice. */
  saved: boolean | undefined;
  voice = '';
  offers: Offer[] = [];
  /** The provider writing the script. */
  who = '';
  /** The teacher it is written like, if any. */
  as = '';
  /** Which board this belongs to. */
  board = -1;
  /** Stops the script request when the player is closed. */
  abort: AbortController | null = null;
  version = 0;

  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private clip: Clip | null = null;
  /** Goes up whenever playback is interrupted, so a late clip or timer is ignored. */
  private turn = 0;
  private waiting = false;

  constructor(private source: Source) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  emit() { this.version++; this.listeners.forEach((fn) => fn()); }

  get cue(): Cue | undefined { return this.cues[this.index]; }

  /** Gets ready for a script that is about to be written. */
  writing(who: string, board: number) {
    this.close();
    Object.assign(this, { status: 'writing', who, board, as: '' });
    this.emit();
  }

  /**
   * Takes the script so far. The lesson then waits to be played: whoever asked may have walked away,
   * and a paid voice is not spent on an empty chair.
   */
  feed(cues: Cue[], complete: boolean) {
    if (this.status === 'off' || this.status === 'error') return;
    this.cues = cues;
    this.complete = complete;
    if (this.status === 'writing' && cues.length) this.status = 'paused';
    else if (this.waiting && this.status === 'playing') void this.run();
    this.emit();
  }

  fail(message: string, offers: Offer[] = []) {
    this.drop();
    Object.assign(this, { status: 'error', message, offers, cues: [] });
    this.emit();
  }

  toggle() {
    if (this.status === 'playing') return this.pause();
    if (this.status === 'ended') { this.drop(); this.index = 0; this.at = 0; }
    else if (this.status !== 'paused') return;
    this.status = 'playing';
    void this.run();
    this.emit();
  }

  pause() {
    if (this.status !== 'playing') return;
    this.halt();
    this.status = 'paused';
    this.emit();
  }

  step(by: number) {
    if (!this.cues.length) return;
    this.drop();
    this.saved = undefined;
    this.index = Math.max(0, Math.min(this.cues.length - 1, this.index + by));
    this.at = 0;
    if (this.status === 'ended') this.status = 'paused';
    if (this.status === 'playing') void this.run();
    this.emit();
  }

  /** Muted, the voice and the captions carry on. */
  setMuted(muted: boolean) { this.muted = muted; this.clip?.setMuted(muted); this.emit(); }
  setRate(rate: number) { this.rate = rate; this.clip?.setRate(rate * this.pace); this.emit(); }

  /** The sentence is said again in the new voice. */
  setVoice(voice: string) {
    this.voice = voice;
    this.saved = undefined;
    this.drop();
    this.at = 0;
    if (this.status === 'playing') void this.run();
    this.emit();
  }

  close() {
    this.drop();
    this.abort?.abort();
    this.abort = null;
    Object.assign(this, { status: 'off', cues: [], index: 0, at: 0, complete: false, message: '', noVoice: '', saved: undefined, offers: [], pace: 1 });
    this.emit();
  }

  private halt() {
    this.turn++;
    this.waiting = false;
    clearTimeout(this.timer);
    this.clip?.pause();
  }

  private drop() {
    this.halt();
    this.clip?.stop();
    this.clip = null;
  }

  /** Plays the current sentence, from where it was paused if it was. */
  private async run() {
    this.halt();
    const cue = this.cue, turn = this.turn;
    if (!cue) {
      // The next sentence has not arrived yet, or there is none.
      if (!this.complete) { this.waiting = true; return; }
      this.status = 'ended';
      this.index = Math.max(0, this.cues.length - 1);
      this.at = this.cues[this.index]?.text.length ?? 0;
      return this.emit();
    }
    if (!this.clip) {
      let clip: Clip;
      try {
        clip = await this.source.load(cue.text, cue.mood);
        this.noVoice = '';
      } catch (error) {
        this.noVoice = `${(error as Error).message}. Captions only.`;
        clip = silentClip(cue.text);
      }
      if (turn !== this.turn) return clip.stop();
      this.clip = clip;
      this.saved = clip.saved;
      this.emit();
    }
    const clip = this.clip;
    clip.setRate(this.rate * this.pace);
    clip.setMuted(this.muted);
    try {
      await clip.play();
    } catch {
      // The browser would not start the sound.
      if (turn !== this.turn) return;
      this.clip = silentClip(cue.text);
      this.noVoice = 'The sound could not be played. Captions only.';
      return void this.run();
    }
    if (turn !== this.turn) return;
    const next = this.cues[this.index + 1];
    if (next) this.source.prefetch?.(next.text, next.mood);
    const tick = () => {
      const done = clip.time() >= clip.duration - 0.02;
      const at = done ? cue.text.length : clip.at?.() ?? wordAt(cue.text, clip.time() / clip.duration);
      if (at !== this.at) { this.at = at; this.emit(); }
      this.timer = setTimeout(done ? () => {
        this.drop();
        this.index++;
        this.at = 0;
        void this.run();
        this.emit();
      } : tick, done ? BREATH + ((cue.pause ?? 0) * 1000) / this.rate : TICK);
    };
    tick();
  }
}
