"use server"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { DAYS, ready, right, SESSION, token } from "@/lib/admin/auth"
import { stopped } from "@/lib/admin/limit"
import { ignore, OWNER, visitor } from "@/lib/stats"

export async function signIn(_: string, form: FormData): Promise<string> {
  if (!ready()) return "Sign-in is not set up: add ADMIN_EMAIL, ADMIN_PASSWORD and ADMIN_SECRET."
  const who = visitor(await headers())
  const stop = await stopped(who.ip)
  if (stop) return stop
  if (!right(String(form.get("email") ?? ""), String(form.get("password") ?? ""))) return "That email or password is wrong."

  const jar = await cookies()
  const safe = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production" }
  jar.set(SESSION, token(), { ...safe, path: "/admin", maxAge: DAYS * 86_400 })
  /* This browser is yours from now on: nothing it does is counted, signed in or not. */
  jar.set(OWNER, "1", { ...safe, path: "/", maxAge: 400 * 86_400 })
  await ignore(who.ip).catch((error) => console.error("[Unfold] dashboard: leaving your connection out", error instanceof Error ? error.message : error))
  redirect("/admin")
}

export async function signOut() {
  ;(await cookies()).delete({ name: SESSION, path: "/admin" })
  redirect("/admin-login")
}
