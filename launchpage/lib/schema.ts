/* What the form may send. */
import { z } from "zod"

const known = (zone: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone })
    return true
  } catch {
    return false
  }
}

const EMAIL = "That email address is not complete."
const ZONE = "Your time zone could not be read."

/* Every refusal has its own words: zod's defaults are not for visitors. */
export const signup = z.object(
  {
    email: z.string(EMAIL).trim().toLowerCase().max(254, EMAIL).pipe(z.email(EMAIL)),
    timezone: z.string(ZONE).max(64, ZONE).refine(known, ZONE),
    /* A field people never see: only a script fills it in. */
    website: z.string(EMAIL).max(200, EMAIL).optional(),
  },
  EMAIL
)
