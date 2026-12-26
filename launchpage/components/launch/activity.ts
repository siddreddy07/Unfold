"use client"

/* How the waitlist stands, asked once and shared by the footer and the form. */
import { useSyncExternalStore } from "react"
import type { Activity } from "@/lib/activity"

let now: Activity | null = null
let timer: ReturnType<typeof setInterval> | undefined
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
  if (!timer) {
    look()
    timer = setInterval(() => document.hidden || look(), 30_000)
  }
  return () => {
    listeners.delete(f)
    if (listeners.size) return
    clearInterval(timer)
    timer = undefined
  }
}

export const useActivity = () => useSyncExternalStore(listen, () => now, () => null)
