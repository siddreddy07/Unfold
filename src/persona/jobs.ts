/** Learning from a video and reading a style, carried on in the background so nobody waits at a form. */
import { count } from '../pulse';
import { report } from '../ai/trace';
import { learn } from './pipeline';
import { patchTeacher, readRoster, saveTeacher } from './store';
import { CardError, readStyle } from './style';
import { lessons, MAX_VIDEOS, videoId, type Face, type PipelineError, type Step, type Teacher } from './types';

export type Stage = Step | 'style';
export const SAYS: Record<Stage, string> = { checking: 'Checking the video', transcribing: 'Getting their captions', style: 'Picking up their style' };

export interface Spec { id: string; name: string; face: Face; url: string; createdAt: number }
export interface Job extends Spec {
  stage: Stage;
  /** Why it stopped, if it did. */
  problem: string;
  /** The problem is a missing AI key. */
  needsKey?: boolean;
}

let jobs: readonly Job[] = [];
const controls = new Map<string, AbortController>();
const watching = new Set<(jobs: readonly Job[]) => void>();
const listening = new Set<(message: string) => void>();

/** Closing or reloading the tab ends the work, so the browser asks first. */
const hold = (e: Event) => e.preventDefault();

function set(next: readonly Job[]) {
  jobs = next;
  if (typeof window !== 'undefined') window[jobs.some((j) => !j.problem) ? 'addEventListener' : 'removeEventListener']('beforeunload', hold);
  for (const fn of watching) fn(jobs);
}
const update = (id: string, patch: Partial<Job>) => set(jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)));

export function watchJobs(fn: (jobs: readonly Job[]) => void): () => void {
  watching.add(fn);
  fn(jobs);
  return () => { watching.delete(fn); };
}

/** Called with a line to show when a teacher is ready, or could not be. */
export function onNews(fn: (message: string) => void): () => void {
  listening.add(fn);
  return () => { listening.delete(fn); };
}
const tell = (message: string) => { for (const fn of listening) fn(message); };

export function cancelJob(id: string) {
  controls.get(id)?.abort();
  controls.delete(id);
  set(jobs.filter((j) => j.id !== id));
}

/** Every transcript still kept for a teacher. */
const texts = (t: Teacher) => lessons(t).map((l) => l.transcript.text).filter(Boolean);

/** Learns from one more video of theirs, then reads the style over all of them. */
export async function addVideo(teacher: Teacher, url: string): Promise<void> {
  const { id, name, face, createdAt } = teacher;
  cancelJob(id);
  const control = new AbortController();
  controls.set(id, control);
  const { signal } = control;
  set([...jobs, { id, name, face, url, createdAt, stage: 'checking', problem: '' }]);
  try {
    if (lessons(teacher).some((l) => l.video.id === videoId(url))) throw new Error(`${name} is already learned from that video.`);
    const learned = await learn(url, { signal, onStep: (stage) => update(id, { stage }) });
    if (signal.aborted) return;
    const now = (await readRoster()).teachers.find((t) => t.id === id);
    if (!now || lessons(now).length >= MAX_VIDEOS) return cancelJob(id);
    const more = [...(now.more ?? []), learned];
    await patchTeacher(id, { more });
    update(id, { stage: 'style' });
    const card = await readStyle(texts({ ...now, more }), signal);
    if (signal.aborted) return;
    await patchTeacher(id, { card });
    cancelJob(id);
    tell(`${name} has learned from ${more.length + 1} videos.`);
  } catch (error) {
    if (signal.aborted) return;
    report('Creases', `adding a video: ${SAYS[jobs.find((j) => j.id === id)?.stage ?? 'checking'].toLowerCase()}`, error);
    update(id, { problem: (error as Error).message, needsKey: error instanceof CardError && error.needsKey });
    tell(`${name}: that video did not go through. Open Creases to see why.`);
  }
}

/** Reads the style again from the saved transcripts. */
export async function restyle(teacher: Teacher): Promise<void> {
  const { id, name, face, video, createdAt } = teacher;
  cancelJob(id);
  const control = new AbortController();
  controls.set(id, control);
  set([...jobs, { id, name, face, url: video.url, createdAt, stage: 'style', problem: '' }]);
  try {
    const card = await readStyle(texts(teacher), control.signal);
    if (control.signal.aborted) return;
    await patchTeacher(id, { card });
    cancelJob(id);
    tell(`${name}'s style is read.`);
  } catch (error) {
    if (control.signal.aborted) return;
    report('Creases', 'reading their style', error);
    update(id, { problem: (error as CardError).message, needsKey: error instanceof CardError && error.needsKey });
    tell(`${name}'s style could not be read. Open Creases to see why.`);
  }
}

export async function startJob({ id, name, face, url, createdAt }: Spec): Promise<void> {
  cancelJob(id);
  const control = new AbortController();
  controls.set(id, control);
  const { signal } = control;
  set([...jobs, { id, name, face, url, createdAt, stage: 'checking', problem: '' }]);
  try {
    const learned = await learn(url, { signal, onStep: (stage) => update(id, { stage }) });
    if (signal.aborted) return;
    // Saved as soon as there are words, so nothing learned is lost if the rest fails.
    const fresh = !(await readRoster()).teachers.some((t) => t.id === id);
    await saveTeacher({ ...learned, id, name, face, createdAt, updatedAt: Date.now() });
    if (fresh) count('crease');
    update(id, { stage: 'style' });
    let note = '';
    try {
      const saved = (await readRoster()).teachers.find((t) => t.id === id);
      const card = await readStyle(saved ? texts(saved) : [learned.transcript.text], signal);
      if (!signal.aborted) await patchTeacher(id, { card });
    } catch (error) {
      report('Creases', 'reading their style', error);
      note = error instanceof CardError && error.needsKey ? ' Add an AI key to read their style.' : ' Their style can be read from Creases.';
    }
    if (signal.aborted) return;
    cancelJob(id);
    tell(`${name} is ready to teach.${note}`);
  } catch (error) {
    if (signal.aborted) return;
    const failed = error as PipelineError;
    report('Creases', SAYS[jobs.find((j) => j.id === id)?.stage ?? 'checking'].toLowerCase(), failed);
    const wait = failed.retryAt ? ` Ready in ${Math.max(1, Math.ceil((failed.retryAt - Date.now()) / 1000))} s.` : '';
    update(id, { problem: failed.message + wait });
    tell(`${name} could not be learned. Open Creases to see why.`);
  }
}
