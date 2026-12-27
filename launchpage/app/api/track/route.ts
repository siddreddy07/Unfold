import { after } from "next/server"
import { z } from "zod"
import { SENT } from "@/lib/events"
import { record, visitor } from "@/lib/stats"

const sent = z.object({ event: z.enum(SENT), from: z.string().max(80).regex(/^[\w.-]*$/).optional(), zone: z.string().max(64).optional() })
const done = () => new Response(null, { status: 204 })

export async function POST(request: Request) {
  /* Only this site's own page may count. */
  const origin = request.headers.get("origin")
  if (!origin || new URL(origin).host !== request.headers.get("host")) return done()
  if (Number(request.headers.get("content-length")) > 300) return done()
  const body = sent.safeParse(await request.json().catch(() => null))
  if (!body.success) return done()
  const who = visitor(request.headers, body.data.zone)
  after(() => record(body.data.event, who, body.data.from))
  return done()
}
