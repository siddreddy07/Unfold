/** The teachers on this computer. They stay until deleted. */
import { getSetting, setSetting } from '../storage/db';
import { prune, tight } from './style';
import { lessons, MAX_TEACHERS, type Teacher } from './types';

export interface Roster { teachers: Teacher[]; picked: string }

export async function readRoster(): Promise<Roster> {
  const roster = await getSetting<Roster>('teachers', { teachers: [], picked: '' });
  return { ...roster, teachers: roster.teachers.map((t) => (t.card ? { ...t, card: tight(t.card) } : t)) };
}

const watching = new Set<(roster: Roster) => void>();

/** Calls back with the teachers now, and after every change. Returns the way to stop. */
export function watchRoster(fn: (roster: Roster) => void): () => void {
  watching.add(fn);
  void readRoster().then(fn);
  return () => { watching.delete(fn); };
}

/** The teacher explanations should sound like, if one is chosen. */
export async function chosenTeacher(): Promise<Teacher | undefined> {
  const { teachers, picked } = await readRoster();
  return teachers.find((t) => t.id === picked);
}

async function write(teachers: Teacher[], picked: string): Promise<Roster> {
  // Nobody is a choice too. Deleting the chosen one passes to the next.
  const roster = { teachers, picked: !picked || teachers.some((t) => t.id === picked) ? picked : teachers[0]?.id ?? '' };
  await setSetting('teachers', roster);
  for (const fn of watching) fn(roster);
  return roster;
}

/** Adds or replaces. A new teacher is chosen at once. */
export async function saveTeacher(teacher: Teacher): Promise<Roster> {
  const { teachers, picked } = await readRoster();
  const at = teachers.findIndex((t) => t.id === teacher.id);
  if (at >= 0) {
    const old = teachers[at];
    // Rules are the user's own, so they stay. The card and the other videos only go with the same first video.
    const same = old.video.id === teacher.video.id;
    return write(teachers.with(at, { rules: old.rules, card: same ? old.card : undefined, more: same ? old.more : undefined, ...teacher }), picked);
  }
  if (teachers.length >= MAX_TEACHERS) throw new Error(`You can keep ${MAX_TEACHERS} teachers. Delete one first.`);
  return write([...teachers, teacher], teacher.id);
}

/** Changes part of a saved teacher, leaving whatever else was changed meanwhile. */
export async function patchTeacher(id: string, patch: Partial<Pick<Teacher, 'card' | 'rules' | 'transcript' | 'more'>>): Promise<Roster> {
  const { teachers, picked } = await readRoster();
  return write(teachers.map((t) => (t.id === id ? { ...t, ...patch } : t)), picked);
}

/** Forgets one of several videos, and what only it taught. */
export async function dropVideo(id: string, videoId: string): Promise<Roster> {
  const { teachers, picked } = await readRoster();
  return write(teachers.map((t) => {
    const [first, ...more] = t.id === id ? lessons(t).filter((l) => l.video.id !== videoId) : [];
    if (!first) return t;
    const card = t.card && prune(t.card, [first, ...more].map((l) => l.transcript.text));
    return { ...t, video: first.video, transcript: first.transcript, more, card };
  }), picked);
}

export async function removeTeacher(id: string): Promise<Roster> {
  const { teachers, picked } = await readRoster();
  return write(teachers.filter((t) => t.id !== id), picked);
}

export async function pickTeacher(id: string): Promise<Roster> {
  return write((await readRoster()).teachers, id);
}
