/*
 * How many have joined lately, kept in Redis: one entry for each new sign-up, holding a
 * random id and the time. No address goes in. Server only.
 */
import { randomUUID } from "node:crypto"
import { SubscriberModel } from "@/models/subscriber"
import { connect } from "./db"
import { redis } from "./redis"

const KEY = "unfold:joins"
/* Sign-ups are kept here for one hour, and the whole key goes if nobody joins for one. */
const HOUR = 3_600_000

export async function noteJoin() {
  if (!redis) return
  try {
    const now = Date.now()
    await redis.pipeline().zadd(KEY, { score: now, member: randomUUID() }).zremrangebyscore(KEY, 0, now - HOUR).expire(KEY, HOUR / 1000).exec()
  } catch (error) {
    /* They are on the list already; only the count misses out. */
    console.error("[Unfold] launch page: counting a sign-up", error instanceof Error ? error.message : error)
  }
}

export type Activity = { lastHour: number; total: number }

/* The total is the list itself; Redis says how many of those were in the last hour. */
export async function activity(): Promise<Activity> {
  await connect()
  const now = Date.now()
  const [total, lastHour] = await Promise.all([SubscriberModel.countDocuments(), redis ? redis.zcount(KEY, now - HOUR, now + 60_000).catch(() => 0) : 0])
  return { total, lastHour: Math.min(lastHour, total) }
}
