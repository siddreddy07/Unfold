/* The Upstash Redis client. Server only. Null until both settings are there. */
import { Redis } from "@upstash/redis"

export const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null
