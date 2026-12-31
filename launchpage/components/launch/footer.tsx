"use client"

import { useEffect, useRef, useSyncExternalStore } from "react"
import { Wordmark } from "./fold"
import { Pulse } from "./pulse"
import "./bottom.css"

export function Footer() {
  const end = useRef<HTMLDivElement>(null)
  /* The page is built ahead of time, so the reader's year replaces the built one once it loads. */
  const year = useSyncExternalStore(
    () => () => {},
    () => new Date().getFullYear(),
    () => 2026,
  )

  /* At the end of the page the waitlist bar steps up, clear of the big name. */
  useEffect(() => {
    const view = new IntersectionObserver(([e]) => document.documentElement.toggleAttribute("data-end", e.isIntersecting))
    view.observe(end.current!)
    return () => view.disconnect()
  }, [])

  return (
    <footer className="ft">
      <Pulse />
      <div className="ft-row ft-legal">
        <p>© {year} Unfold</p>
        <p>For desktop browsers. Boards stay on your computer.</p>
        <a className="ft-x" href="https://x.com/siddreddy007" target="_blank" rel="noreferrer">
          Follow me on
          <svg viewBox="0 0 24 24" role="img" aria-label="X">
            <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
          </svg>
          for updates
        </a>
        {/* The portfolio's share card opens out in three leaves, the way the logo does. */}
        <a className="ft-by" href="https://siddharth-reddy.cv" target="_blank" rel="noreferrer" aria-label="Made with love by Siddharth: siddharth-reddy.cv">
          <span>
            Made with <em>❤️</em> by <b>Siddharth</b>
          </span>
          <span className="ft-card" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        </a>
      </div>
      {/* The logo and name, its foot just past the bottom edge of the page. */}
      <div className="ft-big" ref={end}>
        <Wordmark folded={false} />
      </div>
    </footer>
  )
}
