/*
 * Visits and clicks, kept in Redis with no expiry. Only the waitlist lives in MongoDB.
 *
 * `unfold:hits` is one hash: who, when (to the hour), what and from where, against how many
 * times. No address or IP is in it, only one-way hashes. Your own connections are listed in
 * `unfold:ignored` and left out when reading, so signing in also hides what you did before.
 *
 * Only the live site records: everything on your own computer is you. Server only.
 */
import { createHash } from "node:crypto"
import { countryOfZone } from "./admin/places"
import { type Event } from "./events"
import { redis } from "./redis"

const LIVE = process.env.VERCEL_ENV === "production" || process.env.TRACK_LOCAL === "1"
const HITS = "unfold:hits"
const RECENT = "unfold:recent"
const IGNORED = "unfold:ignored"

/* The cookie that marks your own browser: set when you sign in to the dashboard. */
export const OWNER = "unfold_owner"
export const ZONE = "Asia/Kolkata"

const hash = (text: string) => createHash("sha256").update(`${process.env.ADMIN_SECRET ?? "unfold"}|${text}`).digest("base64url").slice(0, 16)

export type Visitor = { ip: string; agent: string; country: string; owner: boolean }

/* The country comes from the connection; if the host cannot tell, from the browser's time zone. */
export function visitor(headers: Headers, zone?: string): Visitor {
  const seen = headers.get("x-vercel-ip-country") ?? ""
  return {
    ip: headers.get("x-forwarded-for")?.split(",")[0].trim() || "local",
    agent: headers.get("user-agent") ?? "",
    country: /^[A-Z]{2}$/.test(seen) ? seen : zone ? countryOfZone(zone) : "??",
    owner: new RegExp(`(^|;\\s*)${OWNER}=1`).test(headers.get("cookie") ?? ""),
  }
}

export async function ignore(ip: string) {
  if (LIVE) await redis?.sadd(IGNORED, hash(ip))
}

const BOT = /bot|crawl|spider|preview|headless|lighthouse|facebookexternalhit|curl|wget|python|monitor/i
const day = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(at)
const hour = (at: number) => Number(new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" }).format(at))

export async function record(event: Event, who: Visitor, from = "") {
  if (!redis || !LIVE || who.owner || !who.agent || BOT.test(who.agent)) return
  try {
    const at = Date.now()
    const ip = hash(who.ip)
    const minute = `unfold:rate:${ip}:${Math.floor(at / 60_000)}`
    const [mine, tries] = await redis.pipeline().sismember(IGNORED, ip).incr(minute).expire(minute, 90).exec<[number, number, number]>()
    if (mine || tries > 40) return
    const phone = /Mobi|Android|iPhone|iPad/i.test(who.agent) ? 1 : 0
    /* `from` is last, and is only letters, digits, dots and dashes. */
    const field = [ip, hash(`${who.ip}|${who.agent}`), day(at), hour(at), event, who.country, phone, event === "visit" ? from || "Direct" : ""].join("|")
    await redis
      .pipeline()
      .hincrby(HITS, field, 1)
      .lpush(RECENT, { at, ip, event, country: who.country, phone })
      .ltrim(RECENT, 0, 59)
      .exec()
  } catch (error) {
    /* A lost count must never break the page. */
    console.error("[Unfold] launch page: counting a visit", error instanceof Error ? error.message : error)
  }
}

export type Hit = { person: string; day: string; hour: number; event: string; country: string; phone: boolean; from: string; n: number }
export type Recent = { at: number; event: Event; country: string; phone: boolean }

/* Everything counted, without your own connections. */
export async function stats(): Promise<{ hits: Hit[]; recent: Recent[] }> {
  if (!redis) throw new Error("Redis is not set up")
  const [mine, latest] = await redis.pipeline().smembers(IGNORED).lrange(RECENT, 0, 59).exec<[string[], (Recent & { ip: string })[]]>()
  const skip = new Set(mine.map(String))
  const hits: Hit[] = []
  /* Read in pieces, so it stays within one request's size however large it grows. */
  let cursor = "0"
  do {
    const [next, pairs] = await redis.hscan(HITS, cursor, { count: 1000 })
    cursor = String(next)
    for (let i = 0; i < pairs.length; i += 2) {
      const [ip, person, d, h, event, country, phone, from] = String(pairs[i]).split("|")
      if (!skip.has(ip)) hits.push({ person, day: d, hour: Number(h), event, country, phone: phone === "1", from, n: Number(pairs[i + 1]) })
    }
  } while (cursor !== "0")
  const recent = latest.filter((r) => !skip.has(r.ip)).slice(0, 30)
  return { hits, recent: recent.map(({ at, event, country, phone }) => ({ at, event, country, phone: !!phone })) }
}
