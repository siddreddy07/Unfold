"use client"

import { useGSAP } from "@gsap/react"
import gsap from "gsap"
import { useActionState, useRef, useState } from "react"
import { Logo } from "@/components/launch/logo"
import { signIn } from "../admin/actions"

gsap.registerPlugin(useGSAP)

export function SignIn() {
  const [error, send, sending] = useActionState(signIn, "")
  /* Kept here, so a refusal does not empty the box. */
  const [email, setEmail] = useState("")
  const sheet = useRef<HTMLFormElement>(null)
  /* A refusal shakes the sheet. It runs after each try, so a second refusal shakes again. */
  useGSAP(
    () => {
      if (!error || sending || matchMedia("(prefers-reduced-motion: reduce)").matches) return
      gsap.fromTo(sheet.current, { x: -10 }, { x: 0, duration: 0.5, ease: "elastic.out(1, 0.3)", clearProps: "transform" })
    },
    { dependencies: [error, sending] }
  )
  return (
    <main className="ad-gate">
      <form action={send} ref={sheet}>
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
