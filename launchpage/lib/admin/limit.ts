/*
 * Sign-in tries: 5 in ten minutes and 20 a day from one connection, and 100 an hour from
 * everyone together, so many connections cannot guess at once. Counted in Redis, and in
 * this server's memory when Redis is missing or down.
 */
import { Ratelimit } from "@upstash/ratelimit"
import { redis } from "../redis"

const RULES = [
  { most: 5, window: "10 m", ms: 600_000, all: false, say: "Too many tries. Wait ten minutes." },
  { most: 20, window: "1 d", ms: 86_400_000, all: false, say: "Too many tries today. Come back tomorrow." },
  { most: 100, window: "1 h", ms: 3_600_000, all: true, say: "Sign-in is paused for an hour: too many tries." },
] as const

const shared = redis ? RULES.map((r, i) => new Ratelimit({ redis: redis!, limiter: Ratelimit.slidingWindow(r.most, r.window), prefix: `unfold:admin:${i}` })) : null

const tries = new Map<string, number[]>()
function local(key: string, rule: (typeof RULES)[number]) {
  const now = Date.now()
  const recent = [...(tries.get(key) ?? []).filter((t) => now - t < rule.ms), now].slice(-rule.most - 1)
  if (tries.size >= 2000 && !tries.has(key)) tries.delete(tries.keys().next().value!)
  tries.set(key, recent)
  return recent.length <= rule.most
}

/* The reason to stop this try, or null. A stopped try does not count toward everyone's share. */
export async function stopped(ip: string): Promise<string | null> {
  for (const [i, rule] of RULES.entries()) {
    const key = rule.all ? "everyone" : ip
    let ok: boolean
    try {
      ok = shared ? (await shared[i].limit(key)).success : local(`${i}:${key}`, rule)
    } catch (error) {
      console.error("[Unfold] dashboard: counting sign-in tries", error instanceof Error ? error.message : error)
      ok = local(`${i}:${key}`, rule)
    }
    if (!ok) return rule.say
  }
  return null
}
