import { report } from '../../ai/trace';

/** The one way a note leaves the contact page, and the reads that page shows. See api/. */
export type Kind = 'feature' | 'testimonial' | 'help';
export interface Note { kind: Kind; text: string; name?: string }
export interface Shown { name: string; text: string }

export async function send(note: Note): Promise<{ sent: true } | { sent: false; why: string }> {
  try {
    const res = await fetch('/api/note', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(note), signal: AbortSignal.timeout(15_000) });
    if (res.ok) return { sent: true };
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(error ?? `The server answered ${res.status}.`);
  } catch (error) {
    report('App', 'sending your contact note', error);
    return { sent: false, why: (error as Error).message };
  }
}

async function read<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(path, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch (error) {
    report('App', `reading ${path}`, error);
    return null;
  }
}
export const testimonials = async () => (await read<{ list: Shown[] }>('/api/testimonials'))?.list ?? [];
export const numbers = () => read<{ online: number; creases: number }>('/api/pulse');
