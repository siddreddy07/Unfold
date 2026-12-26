/* One connection, kept between requests and across hot reloads. Server only. */
import mongoose from "mongoose"

const kept = globalThis as typeof globalThis & { db?: Promise<typeof mongoose> }

export function connect() {
  const url = process.env.DB_URL
  if (!url) throw new Error("DB_URL is not set")
  kept.db ??= mongoose.connect(url, { dbName: "unfold", serverSelectionTimeoutMS: 8000 }).catch((error) => {
    /* Try again on the next request. */
    kept.db = undefined
    throw error
  })
  return kept.db
}
