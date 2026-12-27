import { after } from "next/server"
import { noteJoin } from "@/lib/activity"
import { connect } from "@/lib/db"
import { refusal, sameInbox } from "@/lib/email"
import { limited } from "@/lib/limit"
import { isOwner } from "@/lib/admin/owner"
import { ALL, FIRST } from "@/lib/places"
import { signup } from "@/lib/schema"
import { ignore, record, visitor } from "@/lib/stats"
import { join } from "@/lib/waitlist"
import { SubscriberModel } from "@/models/subscriber"

const no = (error: string, status = 400) => Response.json({ error }, { status })

/* Never log the connection string: it holds the password. */
function failed(error: unknown) {
  const said = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  console.error("[Unfold] launch page: saving a sign-up", said.replace(/mongodb(\+srv)?:\/\/\S+/g, "<url>"))
  return no("Could not save that. Try again.", 500)
}

export async function POST(request: Request) {
  const from = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"
  const stop = await limited(from)
  if (stop) return no(stop, 429)
  /* Another site's page cannot send JSON here without the browser asking first. */
  if (!request.headers.get("content-type")?.startsWith("application/json")) return no("That could not be read.", 415)
  if (Number(request.headers.get("content-length")) > 1000) return no("That is too long.", 413)
  const text = await request.text()
  if (text.length > 1000) return no("That is too long.", 413)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return no("That email address is not complete.")
  }
  const sent = signup.safeParse(body)
  if (!sent.success) return no(sent.error.issues[0].message)
  const { email, timezone, website } = sent.data
  if (website) return Response.json({ ok: true })
  const who = visitor(request.headers, timezone)
  const why = await refusal(email)
  if (why) {
    after(() => record("refused", who))
    return no(why)
  }
  try {
    await connect()
    const result = await join(SubscriberModel, sameInbox(email), timezone, who.country)
    if (result.result === "full") return Response.json({ error: `All ${ALL} places are taken.`, full: true }, { status: 403 })
    if (result.result === "new") {
      await noteJoin()
      /* Your own sign-up also marks that connection as yours. The join itself is read from MongoDB. */
      if (isOwner(email)) after(() => ignore(who.ip))
    }
    return Response.json({ ok: true, first: result.seat <= FIRST })
  } catch (error) {
    return failed(error)
  }
}
