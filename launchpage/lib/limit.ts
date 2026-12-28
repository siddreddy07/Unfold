/*
 * The rate limit, counted in Redis (Upstash) so every server sees the same numbers.
 * Without the two Upstash settings it counts in this server's memory, which is enough on
 * your own computer and only a light guard on a live site.
 */
import { Ratelimit } from "@upstash/ratelimit"
import { redis } from "./redis"

const RULES = [
  { most: 5, window: "1 m", ms: 60_000, say: "Too many tries. Wait a minute." },
  { most: 20, window: "1 d", ms: 86_400_000, say: "Too many tries today. Come back tomorrow." },
] as const

const store = redis
const shared = store ? RULES.map((r) => new Ratelimit({ redis: store, limiter: Ratelimit.slidingWindow(r.most, r.window), prefix: `unfold:join:${r.window.replace(" ", "")}` })) : null
if (!shared) console.warn("[Unfold] launch page: no Redis settings, so the rate limit is kept in memory")

/* The stand-in: the times of each visitor's recent tries. */
const tries = new Map<string, number[]>()
function local(from: string) {
  const now = Date.now()
  const recent = (tries.get(from) ?? []).filter((t) => now - t < RULES[1].ms)
  recent.push(now)
  /* Full: forget only the oldest, so a flood of made-up addresses cannot wipe everyone's count. */
  if (tries.size >= 5000 && !tries.has(from)) tries.delete(tries.keys().next().value!)
  tries.set(from, recent.slice(-RULES[1].most - 1))
  return RULES.find((r) => recent.filter((t) => now - t < r.ms).length > r.most)?.say ?? null
}

/* The reason to stop this visitor, or null. */
export async function limited(from: string): Promise<string | null> {
  if (!shared) return local(from)
  try {
    for (const [i, limiter] of shared.entries()) if (!(await limiter.limit(from)).success) return RULES[i].say
    return null
  } catch (error) {
    /* Redis being down must not close the waitlist: the memory count takes over. */
    console.error("[Unfold] launch page: checking the rate limit", error instanceof Error ? error.message : error)
    return local(from)
  }
}
