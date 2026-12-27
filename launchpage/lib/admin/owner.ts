/* Your own addresses are left out of every number. Set in ADMIN_EMAIL and ADMIN_IGNORE_EMAILS. */
import { sameInbox } from "../email"

export function isOwner(email: string) {
  const mine = [process.env.ADMIN_EMAIL, ...(process.env.ADMIN_IGNORE_EMAILS ?? "").split(",")]
  const one = sameInbox(email.trim().toLowerCase())
  return mine.some((m) => m && sameInbox(m.trim().toLowerCase()) === one)
}
