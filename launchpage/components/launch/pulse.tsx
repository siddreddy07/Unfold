"use client"

import { useActivity } from "./activity"

/* A live dot and how many have joined. It stays away until there is something worth saying: ten or more. */
export function Pulse() {
  const now = useActivity()
  if (!now || now.total < 10) return null

  return (
    <p className="pulse" role="status" data-recent={now.lastHour > 0 || undefined}>
      <i aria-hidden="true" />
      {now.total} joined
    </p>
  )
}
