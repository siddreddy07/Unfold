// Shared by the three small server routes. Vercel does not publish files that start with "_".
import { createHash } from 'node:crypto';
import { Redis } from '@upstash/redis';
import mongoose from 'mongoose';

export const redis = () => new Redis({ url: process.env.UPSTASH_REDIS_REST_URL!, token: process.env.UPSTASH_REDIS_REST_TOKEN! });

export const KEYS = {
  /** A copy of the newest testimonials. MongoDB is the record; this is rebuilt from it when it expires. */
  testimonials: 'unfold:testimonials',
  /** Anonymous visitor ids, scored by when they were last seen. */
  online: 'unfold:online',
  /** A running total, so it has no expiry. */
  creases: 'unfold:creases',
  /** Pages opened from each country, by its two letters. Never an address. */
  countries: 'unfold:countries',
  /** Every count since the start, and every visitor ever (roughly). Neither expires. */
  totals: 'unfold:totals',
  visitors: 'unfold:visitors',
  /** The same two for one day (UTC), for charts. */
  day: (date: string) => `unfold:day:${date}`,
  dayVisitors: (date: string) => `unfold:visitors:${date}`,
};
export const TTL = { testimonials: 60 * 60 * 24, online: 60 * 15, day: 60 * 60 * 24 * 400 };
/** Seen this recently counts as online. */
export const ONLINE_MS = 10 * 60_000;

const schema = new mongoose.Schema({
  kind: { type: String, enum: ['feature', 'testimonial', 'help'], required: true },
  text: { type: String, required: true, maxlength: 2000 },
  name: { type: String, maxlength: 60 },
}, { timestamps: { createdAt: true, updatedAt: false } });

export async function notes() {
  if (mongoose.connection.readyState !== 1) await mongoose.connect(process.env.DB_URL!, { serverSelectionTimeoutMS: 8000 });
  return (mongoose.models.UnfoldNote ?? mongoose.model('UnfoldNote', schema, 'unfold_notes')) as mongoose.Model<mongoose.InferSchemaType<typeof schema> & { createdAt: Date }>;
}

const address = (request: Request) => request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local';

/**
 * The maker's own connections, which are never counted: those in MY_IPS, and those the launch page's
 * dashboard lists when it is signed in to (`unfold:ignored`, hashed with the same ADMIN_SECRET).
 */
export async function mine(request: Request): Promise<boolean> {
  const ip = address(request);
  if ((process.env.MY_IPS ?? '').split(',').some((own) => own.trim() === ip)) return true;
  const secret = process.env.ADMIN_SECRET;
  return !!secret && !!(await redis().sismember('unfold:ignored', createHash('sha256').update(`${secret}|${ip}`).digest('base64url').slice(0, 16)));
}

/** The visitor's address, kept only as a short fingerprint and only as long as a limit lasts. */
const who = (request: Request) => createHash('sha256').update(`${process.env.ADMIN_SECRET}|${address(request)}`).digest('hex').slice(0, 16);

/** Programs that load pages: search engines, link previews, screenshot and speed checkers. */
export const robot = (request: Request) => /(?<!cu)bot\b|crawl|spider|headless|preview|screenshot|lighthouse|facebookexternalhit/i.test(request.headers.get('user-agent') ?? '');

/**
 * One visitor, however often their storage is cleared or they open a private window: the connection and
 * browser, scrambled with a secret. It only ever goes into a counter, which cannot give it back.
 */
export const person = (request: Request) => createHash('sha256').update(`${process.env.ADMIN_SECRET}|${address(request)}|${request.headers.get('user-agent')}`).digest('base64url').slice(0, 22);

/** Seconds to wait if this visitor has asked `most` times in the window, else 0. */
export async function limited(request: Request, what: string, most: number, seconds: number): Promise<number> {
  const key = `unfold:limit:${what}:${who(request)}`;
  // The expiry is set with the first count and not pushed back by later ones.
  const [count] = await redis().multi().incr(key).expire(key, seconds, 'NX').exec<[number, number]>();
  return count > most ? seconds : 0;
}

/** Why something failed: the words `reason` in src/ai/trace.ts can send. */
const WHY = 'offline|not-running|wrong-password|bad-key|limit|no-credit|paid-voice|no-voice|no-model|too-slow|no-answer|unreachable|mic-blocked|no-mic|no-words|skipped-lines|empty-reply|bad-audio|too-long|server-error|refused|(type|range|reference|syntax|security|quota-exceeded|invalid-state|not-supported|abort)-error|other';
/** Every count there is. Anything else sent in is ignored, so nobody can fill the database with names. */
const EVENT = new RegExp(`^(open:(home|canvas|docs|contact|soon)|drawing|boxes|explain|voice:(edge|elevenlabs|deepgram)|provider:(groq|gemini|openrouter|openai|claude|anthropic|opencode)|camera|export:(png|svg|json)|board|crease|video|note:(feature|testimonial|help)|failed:(explain|hold-to-talk|creases|app):[a-z0-9-]{1,60}|why:(explain|hold-to-talk|creases|app):[a-z0-9-]{1,60}:(${WHY}))$`);

export async function tally(events: unknown, visitor?: string, country?: string | null) {
  const good = (Array.isArray(events) ? events.slice(0, 8) : [])
    .filter((e): e is [string, number] => Array.isArray(e) && EVENT.test(String(e[0])))
    .map(([name, by]) => [name, Math.min(Math.max(Math.round(Number(by)) || 1, 1), 200)] as const);
  if (!good.length && !visitor) return;
  const date = new Date().toISOString().slice(0, 10), day = KEYS.day(date), seen = KEYS.dayVisitors(date);
  const batch = redis().multi();
  for (const [name, by] of good) batch.hincrby(KEYS.totals, name, by).hincrby(day, name, by);
  if (good.length) batch.expire(day, TTL.day);
  const opened = good.filter(([name]) => name.startsWith('open:')).length;
  if (opened && /^[A-Z]{2}$/.test(country ?? '')) batch.hincrby(KEYS.countries, country!, opened);
  if (visitor) batch.pfadd(KEYS.visitors, visitor).pfadd(seen, visitor).expire(seen, TTL.day);
  await batch.exec();
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });
export const slow = (seconds: number) => json(429, { error: 'Too many at once. Try again a little later.' }, { 'retry-after': String(seconds) });

/** A small JSON body from this site's own pages, or null. */
export async function body(request: Request, most = 6000): Promise<Record<string, unknown> | null> {
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== (request.headers.get('x-forwarded-host') ?? request.headers.get('host'))) return null;
  try {
    const text = await request.text();
    const value: unknown = text.length <= most ? JSON.parse(text) : null;
    return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const failed = (step: string, error: unknown) => {
  console.error(`[Unfold] ${step}:`, error);
  return json(500, { error: 'The server could not do that. Try again later.' });
};
