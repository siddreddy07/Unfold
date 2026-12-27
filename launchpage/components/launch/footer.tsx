"use client"

import { useFold, Wordmark } from "./fold"
import { Pulse } from "./pulse"
import "./bottom.css"

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" })

/* Already signed up: there is no box to go to, so point at the note that says so. */
function join() {
  const box = document.getElementById("email")
  if (box) return box.focus({ preventScroll: true })
  const done = document.querySelector<HTMLElement>(".dock .done")
  if (!done) return
  done.tabIndex = -1
  done.focus({ preventScroll: true })
  if (!calm()) done.animate([{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], { duration: 500, easing: "ease-out" })
}

export function Footer() {
  const small = useFold()

  return (
    <footer className="ft">
      <div className="ft-row">
        <div className="ft-brand">
          <b {...small.bind}>
            <Wordmark folded={small.folded} />
          </b>
          <p>Say it. Watch it unfold.</p>
        </div>
        <nav aria-label="Footer">
          <button type="button" onClick={() => go("board")}>
            Back to the top
          </button>
          <button type="button" onClick={() => go("questions")}>
            Questions
          </button>
          <button type="button" onClick={join}>
            Join the waitlist
          </button>
        </nav>
      </div>
      <Pulse />
      <div className="ft-row ft-legal">
        <p>© 2026 Unfold</p>
        <p>For desktop browsers. Boards stay on your computer.</p>
        <a href="https://winkfold.akoder.xyz" target="_blank" rel="noreferrer">
          Faces by Winkfold, made by adityakodez
        </a>
      </div>
    </footer>
  )
}
