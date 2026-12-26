"use client"

import { useEffect, useState } from "react"
import { useFold, Wordmark } from "./fold"
import { useJoined } from "./subscribe"

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })

/* A plain bar with no box: logo, links, button. */
export function Nav() {
  const [at, setAt] = useState("board")
  const joined = useJoined()
  const mark = useFold()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const look = () => setScrolled(scrollY > 12)
    look()
    addEventListener("scroll", look, { passive: true })
    return () => removeEventListener("scroll", look)
  }, [])

  useEffect(() => {
    const view = new IntersectionObserver(([e]) => setAt(e.isIntersecting ? "questions" : "board"), { rootMargin: "0px 0px -55% 0px" })
    const questions = document.getElementById("questions")
    if (questions) view.observe(questions)
    return () => view.disconnect()
  }, [])

  return (
    <nav className="nav" data-scrolled={scrolled || undefined} aria-label="Main">
      <button type="button" className="home" {...mark.bind} onClick={() => go("board")}>
        <Wordmark folded={mark.folded} />
      </button>
      <div className="links">
        <button type="button" className="link board-link" aria-current={at === "board" || undefined} onClick={() => go("board")}>
          The board
        </button>
        <button type="button" className="link" aria-current={at === "questions" || undefined} onClick={() => go("questions")}>
          Questions
        </button>
      </div>
      <button type="button" className="cta" onClick={() => (document.getElementById("email") ?? document.querySelector<HTMLElement>(".dock .done"))?.focus()}>
        <span>{joined ? "You’re on the list" : "Join the waitlist"}</span>
      </button>
    </nav>
  )
}
