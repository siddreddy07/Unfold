// The maker's dashboard: one person signs in, with the same email, password and secret as the launch page's.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { body, failed, json, KEYS, limited, notes, ONLINE_MS, redis, slow } from './_lib.js';

const COOKIE = 'unfold_app_admin', DAYS = 30, SHOWN = 30, LATEST = 20;
/** The counts are read at most this often; in between, the same reading is given again. */
const GAP = 120, READING = 'unfold:app-admin:reading';

const ready = () => !!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD && process.env.ADMIN_SECRET);
/* The password is part of what is signed, so a new password signs everyone out. */
const sign = (text: string) => createHmac('sha256', process.env.ADMIN_SECRET!).update(`app|${text}|${process.env.ADMIN_PASSWORD}`).digest();
/* Compared through a hash, so neither length nor content shows in the time it takes. */
const same = (a: string, b: string) => timingSafeEqual(sign(a), sign(b));

function signedIn(request: Request) {
  if (!ready()) return false;
  const [until = '', mark = ''] = (new RegExp(`(?:^|; )${COOKIE}=([^;]+)`).exec(request.headers.get('cookie') ?? '')?.[1] ?? '').split('.');
  const want = Buffer.from(sign(until).toString('base64url')), got = Buffer.from(mark);
  return Number(until) > Date.now() && got.length === want.length && timingSafeEqual(got, want);
}

const cookie = (request: Request, value: string, age: number) =>
  `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=${age}${request.headers.get('x-forwarded-proto') === 'https' ? '; Secure' : ''}`;

/** The maker's connection is left out of every count, here and on the launch page. */
async function ignore(request: Request) {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0].trim();
  if (ip) await redis().sadd('unfold:ignored', createHash('sha256').update(`${process.env.ADMIN_SECRET}|${ip}`).digest('base64url').slice(0, 16));
}

/** Five tries in ten minutes and twenty a day from one connection, a hundred an hour from everyone. */
async function stopped(request: Request) {
  const own = (await limited(request, 'admin', 5, 600)) || (await limited(request, 'admin-day', 20, 86_400));
  if (own) return own;
  const [all] = await redis().multi().incr('unfold:limit:admin-all').expire('unfold:limit:admin-all', 3600, 'NX').exec<[number, number]>();
  return all > 100 ? 3600 : 0;
}

/** Signing in, or out. */
export async function POST(request: Request) {
  try {
    const sent = await body(request, 800);
    if (!sent) return json(400, { error: 'bad request' });
    if (sent.out) return json(200, { ok: true }, { 'set-cookie': cookie(request, '', 0) });
    if (!ready()) return json(503, { error: 'Sign-in is not set up on the server.' });
    // If Redis is down this throws, so nobody gets to guess without a count.
    const wait = await stopped(request);
    if (wait) return slow(wait);
    const email = same(String(sent.email ?? '').trim().toLowerCase(), process.env.ADMIN_EMAIL!.trim().toLowerCase());
    const password = same(String(sent.password ?? ''), process.env.ADMIN_PASSWORD!);
    if (!email || !password) return json(401, { error: 'That email or password is wrong.' });
    await ignore(request);
    const until = String(Date.now() + DAYS * 86_400_000);
    return json(200, { ok: true }, { 'set-cookie': cookie(request, `${until}.${sign(until).toString('base64url')}`, DAYS * 86_400) });
  } catch (error) {
    return failed('signing in', error);
  }
}

const numbers = (hash: unknown) => Object.fromEntries(Object.entries((hash ?? {}) as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0]));

const KINDS = ['feature', 'testimonial', 'help'] as const;

/** How many notes of each kind there are. Their words are not read. */
async function noteCounts() {
  const all = await notes();
  const found = await Promise.all(KINDS.map((kind) => all.countDocuments({ kind })));
  return Object.fromEntries(KINDS.map((kind, i) => [kind, found[i]]));
}

/** Only the newest of one kind, or of them all, however many there are. */
async function latest(kind: string) {
  const all = await notes(), one = KINDS.find((k) => k === kind), filter = one ? { kind: one } : {};
  const [found, total] = await Promise.all([
    all.find(filter, { _id: 0, kind: 1, text: 1, name: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(LATEST).lean(),
    all.countDocuments(filter),
  ]);
  return { list: found.map((n) => ({ kind: n.kind, text: n.text, name: n.name ?? '', at: +n.createdAt })), total };
}

/** The counts, read when the dashboard opens; with ?notes=, one tab of notes, read when that tab is opened. */
export async function GET(request: Request) {
  if (!signedIn(request)) return json(401, { error: 'Sign in first.' });
  try {
    const kind = new URL(request.url).searchParams.get('notes');
    if (kind) return json(200, await latest(kind));
    await ignore(request);
    const [held, left] = await redis().multi().get(READING).ttl(READING).exec<[object | null, number]>();
    if (held) return json(200, { ...held, wait: Math.max(1, left) });
    const dates = Array.from({ length: SHOWN }, (_, i) => new Date(Date.now() - (SHOWN - 1 - i) * 86_400_000).toISOString().slice(0, 10));
    const batch = redis().multi().zcount(KEYS.online, Date.now() - ONLINE_MS, '+inf').get(KEYS.creases).hgetall(KEYS.totals).pfcount(KEYS.visitors).hgetall(KEYS.countries);
    for (const date of dates) batch.hgetall(KEYS.day(date)).pfcount(KEYS.dayVisitors(date));
    const [counts, list] = await Promise.all([
      batch.exec<unknown[]>(),
      // The counts still show if the notes cannot be read.
      noteCounts().catch((error) => { console.error('[Unfold] dashboard: reading notes:', error); return null; }),
    ]);
    const [online, creases, totals, visitors, countries, ...days] = counts;
    const reading = {
      at: Date.now(), online: Number(online), creases: Number(creases ?? 0), visitors: Number(visitors), totals: numbers(totals), countries: numbers(countries),
      days: dates.map((date, i) => ({ date, visitors: Number(days[i * 2 + 1]), counts: numbers(days[i * 2]) })),
      notes: list,
    };
    await redis().set(READING, reading, { ex: GAP });
    return json(200, { ...reading, wait: GAP });
  } catch (error) {
    return failed('reading the dashboard', error);
  }
}
