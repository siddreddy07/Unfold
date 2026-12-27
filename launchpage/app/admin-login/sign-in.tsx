"use client"

import { useActionState, useState } from "react"
import { Logo } from "@/components/launch/logo"
import { signIn } from "../admin/actions"

export function SignIn() {
  const [error, send, sending] = useActionState(signIn, "")
  /* Kept here, so a refusal does not empty the box. */
  const [email, setEmail] = useState("")
  return (
    <main className="ad-gate">
      <form action={send}>
        <Logo className="ad-gate-mark" />
        <h1>Dashboard</h1>
        <label>
          Email
          <input name="email" type="email" maxLength={254} autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input name="password" type="password" maxLength={200} autoComplete="current-password" required />
        </label>
        <button type="submit" className="ad-fill" disabled={sending}>
          {sending ? "Signing in…" : "Sign in"}
        </button>
        <p role="alert">{error}</p>
      </form>
    </main>
  )
}
