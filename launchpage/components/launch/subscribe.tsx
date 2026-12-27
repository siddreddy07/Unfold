"use client"

import dynamic from "next/dynamic"
import { useRef, useState, useSyncExternalStore } from "react"
import { createPortal } from "react-dom"
import { ALL, FIRST, NEXT } from "@/lib/places"
import { look, useActivity } from "./activity"
import { Logo } from "./logo"

/* Both forms on the page say the same thing once one of them has worked. */
/* Loaded only once somebody has joined. */
const Confetti = dynamic(() => import("@/components/ui/confetti").then((m) => m.Confetti), { ssr: false })
/* The mark's blues and white. */
const BLUES = ["#ffffff", "#b9ccff", "#7a9bff", "#3b68e8", "#2447b8"]

/* This browser remembers that it joined, never the address. */
const KEPT = "unfold:waitlist"
let joined: "" | "early" | "late" = ""
/* True only for a join made on this visit: that one is announced and takes the focus. */
let fresh = false
let read = false
function kept() {
  if (read) return joined
  read = true
  try {
    const saved = localStorage.getItem(KEPT)
    if (saved === "early" || saved === "late") joined = saved
  } catch (e) {
    console.warn("[Unfold] launch page: remembering the waitlist", e)
  }
  return joined
}
function keep(place: "early" | "late") {
  joined = place
  fresh = true
  try {
    localStorage.setItem(KEPT, place)
  } catch (e) {
    console.warn("[Unfold] launch page: remembering the waitlist", e)
  }
}
const listeners = new Set<() => void>()
const listen = (f: () => void) => {
  listeners.add(f)
  return () => void listeners.delete(f)
}

export const useJoined = () => useSyncExternalStore(listen, kept, () => "")

export function Subscribe({ id }: { id: string }) {
  const done = useJoined()
  const now = useActivity()
  const late = !!now && now.total >= FIRST
  const [state, setState] = useState<"idle" | "sending">("idle")
  const [error, setError] = useState("")
  const [full, setFull] = useState(false)
  /* Until the script has loaded, the form must not send by itself: the address would land in the URL. */
  const ready = useSyncExternalStore(listen, () => true, () => false)
  const busy = useRef(false)
  const box = useRef<HTMLDivElement>(null)
  /* Set by the form that did the joining: where the confetti starts, as a share of the screen's height. */
  const [cheer, setCheer] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  /* A slip the server spotted: the right address is offered as a button. */
  const meant = /^Did you mean (\S+)\?$/.exec(error)?.[1]

  function accept(address: string) {
    input.current!.value = address
    setError("")
    input.current!.focus()
  }

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy.current) return
    const data = new FormData(event.currentTarget)
    const email = String(data.get("email") ?? "").trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setError("That email address is not complete.")
      return
    }
    setError("")
    busy.current = true
    setState("sending")
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, website: data.get("website") }),
        signal: AbortSignal.timeout(20_000),
      })
      if (!res.ok) {
        const said = await res.json().catch(() => null)
        if (said?.full) return setFull(true)
        throw new Error(said?.error)
      }
      const early = (await res.json().catch(() => null))?.first !== false
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setCheer(box.current!.getBoundingClientRect().top / innerHeight)
        setTimeout(() => setCheer(null), 5000)
      }
      keep(early ? "early" : "late")
      listeners.forEach((f) => f())
      look(true)
    } catch (e) {
      /* A refusal from the server is expected; anything else is a fault. */
      const refused = e instanceof Error && e.name === "Error" && e.message
      ;(refused ? console.warn : console.error)("[Unfold] launch page: subscribing", e)
      const name = e instanceof Error ? e.name : ""
      if (name === "Error" && (e as Error).message) setError((e as Error).message)
      else if (!navigator.onLine) setError("You are offline. Try again when you are connected.")
      else if (name === "TimeoutError") setError("That took too long. Try again.")
      else setError("Could not send. Try again.")
    } finally {
      busy.current = false
      setState("idle")
    }
  }

  return (
    <div className="subscribe" ref={box}>
      {cheer !== null &&
        createPortal(
          <Confetti
            aria-hidden="true"
            style={{ position: "fixed", inset: 0, width: "100%", height: "100%", zIndex: 50, pointerEvents: "none" }}
            globalOptions={{ resize: true, useWorker: false }}
            options={{ origin: { x: 0.5, y: cheer }, particleCount: innerWidth < 600 ? 70 : 120, spread: 80, startVelocity: innerHeight < 500 ? 28 : 44, ticks: 180, colors: BLUES }}
          />,
          document.body
        )}
      {full ? (
        <div className="done full" role="status" tabIndex={-1} ref={(el) => el?.focus({ preventScroll: true })}>
          <span>All {ALL} places are taken.</span>
        </div>
      ) : done ? (
        <div className="kept" role="status" tabIndex={-1} ref={(el) => void (fresh && el?.focus({ preventScroll: true }))}>
          <Logo className="kept-mark" />
          <p>
            <b>See you when it unfolds.</b>
            <span>{done === "early" ? "Your place is saved. We’ll email you." : `You’re on the list. Only the first ${FIRST} are emailed.`}</span>
          </p>
        </div>
      ) : (
        <form method="post" onSubmit={send} noValidate aria-busy={state === "sending"}>
          <label className="sr-only" htmlFor={id}>
            Email address
          </label>
          <input ref={input} id={id} name="email" type="email" readOnly={state === "sending"} onInput={() => setError("")} autoComplete="email" placeholder="you@email.com" aria-invalid={!!error} aria-describedby={`${id}-note`} />
          <input className="trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
          <button type="submit" className="button" disabled={!ready || state === "sending"}>
            {state === "sending" && <i className="spin" aria-hidden="true" />}
            {state === "sending" ? "Joining…" : "Join the waitlist"}
          </button>
        </form>
      )}
      <p className="note" id={`${id}-note`} data-error={!!error} data-warn={(!error && !done && !full && late) || undefined} aria-live="polite">
        {meant ? (
          <>
            Did you mean{" "}
            <button type="button" onClick={() => accept(meant)}>
              {meant}
            </button>
            ?
          </>
        ) : (
          error || (done || full ? "" : late ? `The first ${FIRST} places, the ones we email, are gone. You can still join the next ${NEXT}.` : `The first ${FIRST} get an email when it opens.`)
        )}
      </p>
    </div>
  )
}
