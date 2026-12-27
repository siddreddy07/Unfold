"use client"

import { useEffect, useState } from "react"
import { useFold, Wordmark } from "./fold"
import { useJoined } from "./subscribe"

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })

/* A plain bar with no box: logo and button. */
export function Nav() {
  const joined = useJoined()
  const mark = useFold()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const look = () => setScrolled(scrollY > 12)
    look()
    addEventListener("scroll", look, { passive: true })
    return () => removeEventListener("scroll", look)
  }, [])

  return (
    <nav className="nav" data-scrolled={scrolled || undefined} aria-label="Main">
      <button type="button" className="home" {...mark.bind} onClick={() => go("board")}>
        <Wordmark folded={mark.folded} />
      </button>
      {!joined && (
        <button type="button" className="cta" onClick={() => document.getElementById("email")?.focus()}>
          <span className="cta-long">Join the waitlist</span>
          <span className="cta-short">Join waitlist</span>
        </button>
      )}
    </nav>
  )
}
