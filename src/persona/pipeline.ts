/**
 * From a video address to what was said in it: the captions YouTube already has, read by
 * public/unfold-helper.py. No key and no AI call; a browser cannot fetch them itself.
 */
import { take } from './limits';
import { PipelineError, videoId, type Learned, type LearnOptions, type Transcript } from './types';
import { lookUp } from './youtube';

export const HELPER: string = import.meta.env?.VITE_TRANSCRIPT_URL || 'http://127.0.0.1:5051';

interface Reply { text?: string; language?: string; auto?: boolean; wpm?: number; error?: string }

/** The transcript in the helper's answer, refusing one with hardly anything in it. */
export function readReply(reply: Reply): Transcript {
  const text = (reply.text ?? '').trim();
  if (text.length < 80) throw new PipelineError('There is hardly any speech in those captions. Choose a video where one person talks.');
  return { text, language: reply.language ?? '', how: reply.auto ? 'auto' : 'captions', ...(reply.wpm ? { wpm: reply.wpm } : {}) };
}

async function captions(id: string, signal: AbortSignal): Promise<Reply> {
  let res: Response;
  try {
    res = await fetch(`${HELPER}/transcript`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }), signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]) });
  } catch {
    signal.throwIfAborted();
    throw new PipelineError('The transcript helper is not running. Set it up with the box above your Creases.');
  }
  const reply = (await res.json().catch(() => ({}))) as Reply;
  if (res.ok) return reply;
  const retry = res.status === 429 ? Date.now() + Number(res.headers.get('retry-after') || 30) * 1000 : 0;
  throw new PipelineError(reply.error || `The caption helper could not do that (${res.status}).`, retry);
}

export async function learn(url: string, { signal, onStep }: LearnOptions): Promise<Learned> {
  const id = videoId(url);
  if (!id) throw new PipelineError('That is not a YouTube video address.');

  signal.throwIfAborted();
  onStep('checking');
  const wait = await take();
  if (wait) throw new PipelineError(`Too many videos at once. Try again in ${Math.ceil(wait / 60_000)} min.`);
  const video = await lookUp(id, url, signal);

  signal.throwIfAborted();
  onStep('transcribing');
  const reply = await captions(id, signal);
  signal.throwIfAborted();
  return { video, transcript: readReply(reply) };
}
