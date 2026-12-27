"use client"

import { useEffect, useRef, useState } from "react"
import { createMark } from "@/lib/mark"
import { Film } from "./film"
import { Logo } from "./logo"

/* Hold to unfold: the same gesture as talking to the board. */
export function Stage() {
  const host = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  /* held: a finger is down. wanted: where the board is heading. since: when the press began. */
  const hold = useRef({ held: false, wanted: 0, since: 0, broken: false })
  const [open, setOpen] = useState(false)
  const [flat, setFlat] = useState(false)
  /* No WebGL: the plain logo shows and there is nothing to hold. */
  const [broken, setBroken] = useState(false)

  const press = () => {
    const h = hold.current
    if (h.broken || document.querySelector(".film[open]")) return
    if (h.wanted === 1) {
      h.wanted = 0
      setOpen(false)
      return
    }
    h.held = true
    h.since = performance.now()
  }

  useEffect(() => {
    const h = hold.current
    const release = () => {
      if (!h.held) return
      h.held = false
      /* A quick tap opens it all the way. */
      if (performance.now() - h.since < 250) {
        h.wanted = 1
        setOpen(true)
      }
    }
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement
    const down = (e: KeyboardEvent) => e.code === "Backquote" && !e.repeat && !typing(e) && press()
    const up = (e: KeyboardEvent) => e.code === "Backquote" && release()
    addEventListener("pointerup", release)
    addEventListener("pointercancel", release)
    addEventListener("blur", release)
    addEventListener("keydown", down)
    addEventListener("keyup", up)

    let mark: ReturnType<typeof createMark> | null = null
    let frame = 0
    let gone = false
    let seen = true
    let p = 0
    let ring = -1
    let tx = 0
    let ty = 0
    let mx = 0
    let my = 0
    let last = performance.now()
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || calm) return
      mx = (e.clientX / innerWidth - 0.5) * 0.22
      my = (e.clientY / innerHeight - 0.5) * 0.12
    }
    addEventListener("pointermove", move)
    const sized = new ResizeObserver(() => mark?.resize())
    const view = new IntersectionObserver(([e]) => (seen = e.isIntersecting))

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const dt = Math.min(now - last, 250) / 1000
      last = now
      const target = h.held ? 1 : h.wanted
      p = calm ? target : target > p ? Math.min(target, p + dt / 1.3) : Math.max(target, p - dt / 0.7)
      if (p === 1 && h.wanted !== 1 && h.held) {
        h.wanted = 1
        h.held = false
        setOpen(true)
      }
      setFlat(p > 0.97)
      /* The ring and its glow repaint only when they would look different. */
      const shown = Math.round(p * 100) / 100
      if (shown !== ring) button.current?.style.setProperty("--p", String((ring = shown)))
      tx += (mx - tx) * 0.06
      ty += (my - ty) * 0.06
      /* Nothing to draw while the video covers it. */
      if (seen && !document.querySelector(".film[open]")) mark?.render(p, tx, ty, calm ? 0 : Math.sin(now / 1400) * 0.05)
    }

    const family = getComputedStyle(document.documentElement).getPropertyValue("--font-hand") || "cursive"
    document.fonts
      .load(`82px ${family}`)
      .catch(() => {})
      .then(() => {
        if (gone || !host.current) return
        try {
          mark = createMark(host.current, family)
        } catch (error) {
          console.error("[Unfold] launch page: starting the 3D mark", error)
          host.current.dataset.flat = "true"
          h.broken = true
          h.wanted = 0
          setOpen(false)
          setBroken(true)
          return
        }
        mark.resize()
        sized.observe(host.current)
        view.observe(host.current)
        frame = requestAnimationFrame(tick)
      })

    return () => {
      gone = true
      cancelAnimationFrame(frame)
      sized.disconnect()
      view.disconnect()
      mark?.dispose()
      removeEventListener("pointerup", release)
      removeEventListener("pointercancel", release)
      removeEventListener("blur", release)
      removeEventListener("keydown", down)
      removeEventListener("keyup", up)
      removeEventListener("pointermove", move)
    }
  }, [])

  return (
    <main className="hero" id="board">
      <div className="word" aria-hidden="true">
        Unfold
      </div>
      <header className="intro">
        <h1>Say it. Watch it unfold.</h1>
        <p>A whiteboard that draws what you say, then explains it.</p>
        <Film />
      </header>
      {/* A mouse can hold the mark itself; a finger uses the button, so the page still scrolls. */}
      <div className="stage" ref={host} onPointerDown={(e) => e.pointerType === "mouse" && e.button === 0 && press()} role="img" aria-label={broken ? "The Unfold mark: three hinged panels" : "Three hinged panels that open into a board showing the water cycle"}>
        <Logo className="fallback" />
      </div>
      <div className="act">
        <p className="said" data-on={flat} aria-live="polite">
          {flat ? "The sun lifts the sea. It cools into cloud. It falls as rain." : ""}
        </p>
        {!broken && (
          <button
            ref={button}
            type="button"
            className="hold"
            onPointerDown={(e) => e.button === 0 && press()}
            onKeyDown={(e) => {
              if (e.key !== " " && e.key !== "Enter") return
              e.preventDefault()
              if (!e.repeat) press()
            }}
            onKeyUp={(e) => {
              if ((e.key === " " || e.key === "Enter") && hold.current.held) {
                /* Keys release like a finger does. */
                dispatchEvent(new Event("pointerup"))
              }
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <i />
            {open ? "Fold it back" : "Hold to unfold"}
          </button>
        )}
      </div>
    </main>
  )
}
