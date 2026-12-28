import { failed, json, KEYS, limited, notes, redis, slow, TTL } from './_lib.js';

interface Shown { name: string; text: string }

/** The newest testimonials, from Redis. */
export async function GET(request: Request) {
  try {
    const wait = await limited(request, 'read', 60, 60);
    if (wait) return slow(wait);
    let list = await redis().get<Shown[]>(KEYS.testimonials);
    if (!list) {
      const found = await (await notes()).find({ kind: 'testimonial' }, { name: 1, text: 1, _id: 0 }).sort({ createdAt: -1 }).limit(12).lean();
      list = found.map((n) => ({ name: n.name || 'Someone', text: n.text }));
      await redis().set(KEYS.testimonials, list, { ex: TTL.testimonials });
    }
    return json(200, { list });
  } catch (error) {
    return failed('reading testimonials', error);
  }
}
