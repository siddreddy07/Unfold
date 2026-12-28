import { body, failed, json, KEYS, limited, mine, notes, redis, slow, tally } from './_lib.js';

/** A note from the contact page. */
export async function POST(request: Request) {
  try {
    const sent = await body(request);
    const kind = String(sent?.kind ?? '') as 'feature' | 'testimonial' | 'help', text = String(sent?.text ?? '').trim(), name = String(sent?.name ?? '').trim().slice(0, 60);
    if (!['feature', 'testimonial', 'help'].includes(kind) || !text || text.length > 2000) return json(400, { error: 'Write a few words first.' });
    const wait = (await limited(request, 'note', 3, 600)) || (await limited(request, 'note-day', 10, 86_400));
    if (wait) return slow(wait);
    await (await notes()).create({ kind, text, name: name || undefined });
    await mine(request).then(async (own) => { if (!own) await tally([[`note:${kind}`, 1]]); }).catch((error) => console.error('[Unfold] counting a note:', error));
    // The next visitor reads the list afresh.
    if (kind === 'testimonial') await redis().del(KEYS.testimonials);
    return json(201, { ok: true });
  } catch (error) {
    return failed('saving a note', error);
  }
}
