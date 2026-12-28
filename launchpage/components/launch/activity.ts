"use client"

/* How the waitlist stands: asked once a visit (and after joining), never on a timer. */
import { useSyncExternalStore } from "react"
import type { Activity } from "@/lib/activity"

let now: Activity | null = null
let asked = false
const listeners = new Set<() => void>()

export async function look(fresh = false) {
  try {
    const res = await fetch(fresh ? `/api/activity?after=${Date.now()}` : "/api/activity")
    const data: Activity | null = res.ok ? await res.json() : null
    if (!data) return
    now = data
    listeners.forEach((f) => f())
  } catch (error) {
    console.error("[Unfold] launch page: reading the sign-up count", error)
  }
}

function listen(f: () => void) {
  listeners.add(f)
  if (!asked) {
    asked = true
    look()
  }
  return () => void listeners.delete(f)
}

export const useActivity = () => useSyncExternalStore(listen, () => now, () => null)
