"use client"

/* Counts visits and clicks from one place, so no other component has to know about it. */
import { useEffect } from "react"
import type { Click, Event } from "@/lib/events"

const PARTS: [string, Click][] = [
  [".cta", "cta"],
  [".film-button", "video"],
  [".hold", "unfold"],
  [".fq-leaf button", "faq"],
  [".ft-x", "x"],
  [".ft-by", "portfolio"],
]

function send(event: Event, from?: string) {
  navigator.sendBeacon("/api/track", new Blob([JSON.stringify({ event, from, zone: Intl.DateTimeFormat().resolvedOptions().timeZone })], { type: "application/json" }))
}

/* ?ref=name wins; otherwise the site they came from. */
function cameFrom() {
  const tagged = new URLSearchParams(location.search).get("ref")
  if (tagged) return tagged.replace(/[^\w.-]/g, "").slice(0, 80)
  try {
    const host = new URL(document.referrer).hostname.replace(/^www\./, "")
    return host === location.hostname ? "" : host.slice(0, 80)
  } catch {
    return ""
  }
}

let visited = false

export function Track() {
  useEffect(() => {
    if (!visited) send("visit", cameFrom())
    visited = true

    const click = (e: MouseEvent) => {
      const at = e.target as Element
      const part = PARTS.find(([selector]) => at.closest?.(selector))
      if (part) send(part[1])
    }
    const focus = (e: FocusEvent) => (e.target as Element).matches?.('.subscribe input[type="email"]') && send("focus")
    const submit = (e: globalThis.Event) => (e.target as Element).closest?.(".subscribe") && send("submit")
    addEventListener("click", click, true)
    addEventListener("focusin", focus)
    addEventListener("submit", submit, true)
    return () => {
      removeEventListener("click", click, true)
      removeEventListener("focusin", focus)
      removeEventListener("submit", submit, true)
    }
  }, [])
  return null
}
