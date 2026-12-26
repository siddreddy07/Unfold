import { noteJoin } from "@/lib/activity"
import { connect } from "@/lib/db"
import { refusal, sameInbox } from "@/lib/email"
import { limited } from "@/lib/limit"
import { ALL, FIRST } from "@/lib/places"
import { signup } from "@/lib/schema"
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
  const why = await refusal(email)
  if (why) return no(why)
  try {
    await connect()
    const result = await join(SubscriberModel, sameInbox(email), timezone)
    if (result.result === "full") return Response.json({ error: `All ${ALL} places are taken.`, full: true }, { status: 403 })
    if (result.result === "new") await noteJoin()
    return Response.json({ ok: true, first: result.seat <= FIRST })
  } catch (error) {
    return failed(error)
  }
  return Response.json({ ok: true })
}
