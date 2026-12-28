import type { Model } from "mongoose"
import type { Subscriber } from "../models/subscriber"
import { ALL } from "./places"

/* "new" is a place taken just now; "joined" was there already. */
export type Result = { result: "new" | "joined"; seat: number } | { result: "full" }

/* One at a time within a server, so its own requests do not fight over the same seat. */
let queue: Promise<unknown> = Promise.resolve()

export function join(list: Model<Subscriber>, email: string, timezone: string, country = "??", places = ALL): Promise<Result> {
  const turn = queue.then(() => take(list, email, timezone, country, places))
  queue = turn.catch(() => {})
  return turn
}

/*
 * Each person holds a numbered seat, and no two can hold the same one: the database refuses.
 * So exactly the first hundred are the first hundred, however many arrive at once.
 */
async function take(list: Model<Subscriber>, email: string, timezone: string, country: string, places: number): Promise<Result> {
  /* The unique indexes have to exist before the first address goes in. */
  await list.init()
  for (let attempt = 0; attempt < 30; attempt++) {
    const there = await list.findOne({ email }, { seat: 1 }).lean()
    if (there) return { result: "joined", seat: there.seat }
    const last = await list.findOne({}, { seat: 1 }).sort({ seat: -1 }).lean()
    const seat = (last?.seat ?? 0) + 1
    if (seat > places) return { result: "full" }
    try {
      await list.create({ email, timezone, seat, ...(country !== "??" && { country }) })
      return { result: "new", seat }
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error
      /* Another server took that seat, or this address, a moment ago: look again. */
      await new Promise((done) => setTimeout(done, Math.random() * 80))
    }
  }
  throw new Error("Could not find a free seat")
}
