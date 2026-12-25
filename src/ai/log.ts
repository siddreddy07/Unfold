import { isLinear, type El } from '../shapes/types';
import { getSetting, setSetting } from '../storage/db';
import { speakingSeconds } from './narrator';

/** One spoken request, as it went. Kept with its board, in this browser only. */
export interface Entry {
  at: number;
  provider: string;
  model: string;
  said: string;
  /** The lines the model sent back: what it did. */
  reply: string;
  error?: string;
  /** Where a failed request stopped. */
  failedAt?: 'speech' | 'model' | 'drawing';
  local: boolean;
  /** A script written to explain shapes, not a request to draw them. */
  explain?: boolean;
  /** The shapes and arrows this request made (or explained), kept so its sketch can still be seen. */
  sketch?: El[];
  tokensIn: number;
  tokensOut: number;
  /** Milliseconds: key released to words settled, then to first shape, then to finished. */
  heard: number;
  first: number;
  total: number;
}

export const logKey = (boardId: string) => `log:${boardId}`;
export const readLog = (boardId: string) => getSetting<Entry[]>(logKey(boardId), []);
export async function addEntry(boardId: string, entry: Entry) {
  await setSetting(logKey(boardId), [entry, ...(await readLog(boardId))].slice(0, 200));
}

/** One diagram in history: what drawing it took, and every script written about it. */
export interface Card {
  key: number;
  /** When anything last happened to it. */
  at: number;
  drawn?: Entry;
  /** Oldest first. */
  scripts: Entry[];
}

/** Scripts saved before entries were marked have only their fixed words to go by. */
const isScript = (e: Entry) => e.explain || e.said === 'Explain this board';
const shapes = (e?: Entry) => e?.sketch?.filter((s) => !isLinear(s)).map((s) => s.id) ?? [];

/** Files each script under the diagram holding most of what it explains. The log is newest first. */
export function cards(log: Entry[]): Card[] {
  const all: Card[] = [];
  for (const e of [...log].reverse()) {
    if (!isScript(e)) { all.push({ key: e.at, at: e.at, drawn: e, scripts: [] }); continue; }
    const about = shapes(e);
    let home: Card | undefined, most = 0;
    for (const card of all) {
      const own = new Set(shapes(card.drawn ?? card.scripts[0]));
      const shared = about.filter((id) => own.has(id)).length;
      // Half or more, so a script about several diagrams is not charged to just one of them.
      if (shared >= most && shared * 2 >= about.length && shared) { home = card; most = shared; }
    }
    if (home) { home.scripts.push(e); home.at = e.at; } else all.push({ key: e.at, at: e.at, scripts: [e] });
  }
  return all.sort((a, b) => b.at - a.at);
}

const stamp = (seconds: number) => new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',');

/** The captions to paste somewhere: when each starts, and its words. The same estimate as the .srt. */
export function timed(lines: string[]): string {
  let at = 0;
  return lines.map((line) => {
    const from = Math.floor(at);
    at += speakingSeconds(line) + 0.45;
    return `${String(Math.floor(from / 60)).padStart(2, '0')}:${String(from % 60).padStart(2, '0')} ${line}`;
  }).join('\n');
}

/** Subtitles as an .srt file. Times are estimated from the words, at normal speed. */
export function srt(lines: string[]): string {
  let at = 0;
  return lines.map((line, i) => {
    const from = at, to = at + speakingSeconds(line);
    at = to + 0.45;
    return `${i + 1}\n${stamp(from)} --> ${stamp(to)}\n${line}\n`;
  }).join('\n');
}
