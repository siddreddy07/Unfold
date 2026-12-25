/** Teachers: people whose way of explaining is learned from one of their videos. Words only, no voice. */

export const MAX_TEACHERS = 3;
/** How many videos one teacher is learned from. */
export const MAX_VIDEOS = 3;
export const MAX_RULES = 10;
export const MAX_RULE = 160;
export const MAX_SECONDS = 15 * 60;

export interface Video { id: string; url: string; title: string; channel: string; seconds: number }

export interface Transcript {
  /** What was said, as the captions have it. */
  text: string;
  language: string;
  /** Written by the creator, or YouTube's automatic captions. */
  how: 'captions' | 'auto';
  /** Words a minute while speaking, from the caption timings. */
  wpm?: number;
}

export interface Learned { video: Video; transcript: Transcript }

export interface Face {
  style: 'bauhaus' | 'pixels';
  /** Which of the faces that the name gives. */
  pick: number;
}

export interface Teacher extends Learned {
  id: string;
  name: string;
  face: Face;
  /** Videos beyond the first. */
  more?: Learned[];
  /** How they teach, once read from the transcripts. */
  card?: import('./style').StyleCard;
  /** The user's own corrections. */
  rules?: string[];
  createdAt: number;
  updatedAt: number;
}

export const lessons = (t: Teacher): Learned[] => [t, ...(t.more ?? [])];

/** Their words a minute over every video, or 0 if there is nothing believable to go by. */
export function pace(t: Teacher): number {
  const each = lessons(t).map(({ video, transcript }) => transcript?.wpm
    // Fetched before timings were measured: the whole length of the video, pauses and all.
    || (transcript?.text && video?.seconds ? transcript.text.trim().split(/\s+/).length / (video.seconds / 60) : 0))
    .filter((n) => n >= 60 && n <= 300);
  return each.length ? Math.round(each.reduce((a, b) => a + b) / each.length) : 0;
}

/** Words that open or check a thought. Only these are counted, so no subject can slip in. */
const OPENERS = ['so', 'now', 'and', 'but', 'okay', 'right', 'see', 'look', 'again', 'basically', 'because', 'hey', 'all right', 'now if', 'so what', 'so again', 'and again', 'but again', 'let me', 'so let me', 'now let me', 'let us', "let's", 'you see', 'you know', 'so if', 'and that', 'now that', 'suppose', 'first', 'next', 'finally'];
const CHECKS = /\b(right|okay|you know|you see|got it|makes sense|isn't it|yes or no)\s*\?/gi;

const most = (found: string[], keep: number) => {
  const counts = new Map<string, number>();
  for (const f of found) counts.set(f, (counts.get(f) ?? 0) + 1);
  // Three times is a habit.
  return [...counts].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, keep).map(([f]) => f);
};

/** How they speak, counted from every transcript: what they open sentences with and check on you with. */
export function habits(t: Teacher): { starts: string[]; checks: string[] } {
  const said = lessons(t).map((l) => l.transcript?.text ?? '').join(' ');
  const starts = said.split(/(?<=[.?!])\s+/).flatMap((sentence) => {
    const words = sentence.toLowerCase().replace(/[^\p{L}\p{M}' ]+/gu, ' ').trim().split(/\s+/);
    // The longest opening that is on the list.
    for (let n = 3; n > 0; n--) { const head = words.slice(0, n).join(' '); if (OPENERS.includes(head)) return [head]; }
    return [];
  });
  return { starts: most(starts, 5), checks: most([...said.matchAll(CHECKS)].map((m) => `${m[1].toLowerCase()}?`), 3) };
}

/** The stages a video goes through, in order. */
export const STEPS = ['checking', 'transcribing'] as const;
export type Step = (typeof STEPS)[number];

export class PipelineError extends Error {
  constructor(
    message: string,
    /** When asking again can work, for a limit. */
    public retryAt = 0,
  ) {
    super(message);
  }
}

export interface LearnOptions {
  signal: AbortSignal;
  onStep(step: Step): void;
}

/** The id in any ordinary YouTube address, or null. */
export function videoId(url: string): string | null {
  const m = /^\s*(?:https?:\/\/)?(?:(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?![\w-])/.exec(url);
  return m ? m[1] : null;
}
