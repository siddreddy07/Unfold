/*
 * Who may join the waitlist. Server only (it uses node:dns): nothing here reaches the
 * browser, so it cannot be switched off from the developer tools.
 */
import { resolve4, resolveMx } from "node:dns/promises"
import MailChecker from "mailchecker"

/* Addresses nobody reads, or that are a machine's and not a person's. */
const NOBODY = new Set(["abuse", "admin", "donotreply", "hostmaster", "mailer-daemon", "no-reply", "noreply", "null", "postmaster", "root", "spam", "test", "webmaster"])

/* Throwaway services the list in mailchecker misses, checked 28 Dec 2026. */
const THROWAWAY = new Set("tempmail.com minuteinbox.com luxusmail.org cleantempmail.com vjuum.com laafd.com txcct.com qiott.com wuuvo.com kzccv.com icznn.com ezztt.com dpptd.com rteet.com nqmo.com".split(" "))
/* Their mail servers: a new domain of theirs is caught before anyone lists it. */
const THROWAWAY_SERVERS = ["minuteinbox.com", "solpay.gg", "mail.td", "mail.tm", "mailinator.com", "guerrillamail.com", "yopmail.com"]

/* Slips of the finger on the big mail services. */
const SLIPS: Record<string, string> = {
  "gamil.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmial.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmal.com": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.con": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
}

const SHAPE = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/
const NONE = new Set(["ENOTFOUND", "ENODATA"])

/* "throwaway", "none" when the domain certainly takes no mail, else "ok": a slow or broken lookup never turns a person away. */
async function mail(domain: string): Promise<"ok" | "none" | "throwaway"> {
  const limit = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("slow")), 3000))])
  try {
    const mx = await limit(resolveMx(domain))
    /* A lone "." is how a domain says it accepts no mail at all. */
    const servers = mx.map((r) => r.exchange.toLowerCase()).filter((host) => host && host !== ".")
    if (servers.some((host) => THROWAWAY_SERVERS.some((bad) => host === bad || host.endsWith(`.${bad}`)))) return "throwaway"
    return servers.length ? "ok" : "none"
  } catch (error) {
    if (!NONE.has((error as NodeJS.ErrnoException).code ?? "")) return "ok"
    try {
      await limit(resolve4(domain))
      return "ok"
    } catch (e) {
      return NONE.has((e as NodeJS.ErrnoException).code ?? "") ? "none" : "ok"
    }
  }
}

/* The reason to refuse an address, or null if it is welcome. */
export async function refusal(email: string): Promise<string | null> {
  if (email.length > 254 || !SHAPE.test(email) || email.indexOf("@") > 64) return "That email address is not complete."
  const [name, domain] = email.split("@")
  if (SLIPS[domain]) return `Did you mean ${name}@${SLIPS[domain]}?`
  if (NOBODY.has(name.split("+")[0])) return "Please use your own email address."
  const temporary = "Temporary email addresses are not accepted."
  if (THROWAWAY.has(domain) || !MailChecker.isValid(email)) return temporary
  const found = await mail(domain)
  return found === "throwaway" ? temporary : found === "none" ? "That address cannot receive email." : null
}

/* Gmail ignores dots and anything after a plus, so one inbox is stored one way. Others are kept as typed. */
export function sameInbox(email: string) {
  const [name, domain] = email.split("@")
  return domain === "gmail.com" || domain === "googlemail.com" ? `${name.split("+")[0].replace(/\./g, "")}@gmail.com` : email
}
