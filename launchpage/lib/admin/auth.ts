/* One person signs in. The cookie is signed, so it cannot be made up; a new password ends it. */
import { createHmac, timingSafeEqual } from "node:crypto"
import { cookies } from "next/headers"

export const SESSION = "unfold_admin"
export const DAYS = 30

export const ready = () => !!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD && process.env.ADMIN_SECRET)

const sign = (text: string) => createHmac("sha256", process.env.ADMIN_SECRET!).update(`${text}|${process.env.ADMIN_PASSWORD}`).digest()
/* Compared through a hash, so neither length nor content shows in the time it takes. */
const same = (a: string, b: string) => timingSafeEqual(sign(a), sign(b))

export function right(email: string, password: string) {
  if (!ready()) return false
  const a = same(email.trim().toLowerCase(), process.env.ADMIN_EMAIL!.toLowerCase())
  const b = same(password, process.env.ADMIN_PASSWORD!)
  return a && b
}

export function token() {
  const until = String(Date.now() + DAYS * 86_400_000)
  return `${until}.${sign(until).toString("base64url")}`
}

export async function signedIn() {
  if (!ready()) return false
  const [until, mark = ""] = ((await cookies()).get(SESSION)?.value ?? "").split(".")
  if (!(Number(until) > Date.now())) return false
  const want = Buffer.from(sign(until).toString("base64url"))
  const got = Buffer.from(mark)
  return got.length === want.length && timingSafeEqual(got, want)
}
