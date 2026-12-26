"use client"

import { useMotionValue, useMotionValueEvent, useScroll } from "motion/react"
import { Covered_By_Your_Grace } from "next/font/google"
import { useCallback, useEffect, useRef } from "react"
import { FoldLogo, useFold, Wordmark } from "./fold"
import { Pulse } from "./pulse"
import "./bottom.css"

/* Only for the goodbye line. */
const goodbye = Covered_By_Your_Grace({ weight: "400", subsets: ["latin"] })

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
  const other = useRef<HTMLDivElement>(null)
  /* How folded the large logo is: fully as it arrives, open at the very bottom of the page. */
  const to = useMotionValue(1)
  const { scrollY } = useScroll()

  const aim = useCallback(() => {
    const root = other.current
    if (!root) return
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return to.jump(0)
    const logo = root.querySelector(".ft-logo")!.getBoundingClientRect()
    const end = document.documentElement.scrollHeight - innerHeight
    const middle = scrollY.get() + logo.top + logo.height / 2
    /* Fully open while the logo is still in the middle of the screen, or at the end of the page if that comes first. */
    const done = Math.min(end, middle - innerHeight * 0.45)
    const start = Math.min(middle - innerHeight * 0.85, done - 240)
    /* It stays shut for the first part, long enough to be seen closed, then opens. */
    const open = ((scrollY.get() - start) / (done - start - 2) - 0.3) / 0.7
    to.set(1 - Math.min(1, Math.max(0, open)))
  }, [scrollY, to])

  useMotionValueEvent(scrollY, "change", aim)
  useEffect(() => {
    /* The page changes height when an answer opens. */
    const sized = new ResizeObserver(aim)
    sized.observe(document.body)
    aim()
    return () => sized.disconnect()
  }, [aim])
  const small = useFold()

  return (
    <footer className="ft">
      <div className="ft-other" ref={other}>
        <h2 className="sr-only">See you on the other side.</h2>
        <FoldLogo className="ft-logo" to={to} font={goodbye.style.fontFamily} />
      </div>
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
