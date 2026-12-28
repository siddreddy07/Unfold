import { body, failed, json, KEYS, limited, mine, ONLINE_MS, person, redis, robot, slow, tally, TTL } from './_lib.js';

/** Two numbers and nothing else: how many are here, and how many Creases have been made. */
export async function GET(request: Request) {
  try {
    const wait = await limited(request, 'read', 60, 60);
    if (wait) return slow(wait);
    const [online, creases] = await Promise.all([redis().zcount(KEYS.online, Date.now() - ONLINE_MS, '+inf'), redis().get<number>(KEYS.creases)]);
    return json(200, { online, creases: Number(creases ?? 0) });
  } catch (error) {
    return failed('reading the numbers', error);
  }
}

/** "I am here", with a random id and nothing about the person, and the names of what was just done. */
export async function POST(request: Request) {
  try {
    const sent = await body(request, 800);
    const id = String(sent?.id ?? '');
    if (!/^[a-z0-9-]{8,40}$/i.test(id)) return json(400, { error: 'bad request' });
    const wait = await limited(request, 'pulse', 60, 60);
    if (wait) return slow(wait);
    if (robot(request) || await mine(request)) return json(200, { ok: true });
    const now = Date.now();
    await redis().multi().zadd(KEYS.online, { score: now, member: id }).zremrangebyscore(KEYS.online, 0, now - ONLINE_MS).expire(KEYS.online, TTL.online).exec();
    let events = Array.isArray(sent!.events) ? (sent!.events as unknown[]) : [];
    const made = events.some((e) => Array.isArray(e) && e[0] === 'crease');
    if (made) {
      if (await limited(request, 'made', 10, 86_400)) events = events.filter((e) => !Array.isArray(e) || e[0] !== 'crease');
      else await redis().incr(KEYS.creases);
    }
    // Vercel says which country a request came from.
    await tally(events, person(request), request.headers.get('x-vercel-ip-country'));
    return json(200, { ok: true });
  } catch (error) {
    return failed('counting a visit', error);
  }
}
