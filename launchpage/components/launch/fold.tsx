"use client"

import { useMotionValueEvent, useSpring } from "motion/react"
import { useCallback, useEffect, useId, useRef, useState } from "react"

/* The logo's three panels, the same shapes and colours as public/icon.svg. */
const PANELS = [
  { d: "M72 120l128 48v280L72 400z", from: "#c9d8ff", to: "#5d82e6", line: { x1: 0, y1: 0, x2: 1, y2: 1 } },
  { d: "M200 168l128-72v280l-128 72z", from: "#0c1f62", to: "#2249b8", line: { x1: 0, y1: 1, x2: 1, y2: 0 } },
  { d: "M328 96l112 48v280l-112-48z", from: "#3763da", to: "#132f88", line: { x1: 0, y1: 0, x2: 0, y2: 1 } },
]


/* Folds while hovered (a finger: while held) or reached by keyboard. */
export function useFold() {
  const [folded, set] = useState(false)
  return {
    folded,
    bind: {
      onPointerEnter: () => set(true),
      onPointerLeave: () => set(false),
      onPointerCancel: () => set(false),
      onFocus: (e: React.FocusEvent) => e.target.matches(":focus-visible") && set(true),
      onBlur: () => set(false),
    },
  }
}

/* The right panel as top left, top right, bottom right, bottom left: open, and folded back. */
const OPEN = [[328, 96], [440, 144], [440, 424], [328, 376]]
const SHUT = [[328, 96], [216, 159], [216, 439], [328, 376]]
/* In em: the logo's box (its folded width), the margin after it, and the space left once folded. */
const MARK = 0.538
const MARGIN = 0.4
const TIGHT = 0.05
const OVERHANG = (MARK * 112) / 256
const GAP = MARGIN - OVERHANG

/* The logo beside "Unfold". Hovered, its right panel folds back and the logo becomes the U: "nfold". */
export function Wordmark({ folded }: { folded: boolean }) {
  const id = useId()
  const root = useRef<HTMLSpanElement>(null)
  const amount = useSpring(0, { stiffness: 110, damping: 20, mass: 0.9, restDelta: 0.0004, restSpeed: 0.0004 })

  /* One value drives it all, and every place is worked out from the folding edge. */
  const paint = useCallback((value: number) => {
    const node = root.current
    if (!node) return
    const k = Math.min(1, Math.max(0, value))
    const turn = Math.cos(Math.PI * k)
    const swing = Math.sin(Math.PI * k)
    const points = OPEN.map(([x, y], i) => {
      const tx = turn >= 0 ? 328 + (x - 328) * turn : 328 + (SHUT[i][0] - 328) * -turn
      const ty = turn >= 0 ? y : y + (SHUT[i][1] - y) * -turn
      return `${tx},${x === 328 ? ty : ty + (i === 1 ? -46 : 46) * swing}`
    }).join(" ")
    const flap = node.querySelector("[data-flap]")!
    const dim = node.querySelector<SVGElement>("[data-dim]")!
    flap.setAttribute("points", points)
    dim.setAttribute("points", points)
    dim.style.opacity = String(swing * 0.5)

    const letter = node.querySelector<HTMLElement>(".wm-u")!
    const rest = node.querySelector<HTMLElement>(".wm-rest")!
    const size = parseFloat(getComputedStyle(node).fontSize)
    const wide = letter.offsetWidth
    const edge = (MARK + Math.max(0, turn) * OVERHANG) * size
    const space = (GAP + (TIGHT - GAP) * k) * size
    const left = wide * Math.cos((Math.PI / 2) * k)
    const x = edge + space - (MARK + MARGIN) * size
    /* The U turns on its left side, as the panel turns on its own. */
    letter.style.transform = `translate3d(${x}px,0,0) scaleX(${wide ? left / wide : 1})`
    letter.style.opacity = String(1 - k * k * k)
    rest.style.transform = `translate3d(${x + left - wide}px,0,0)`
  }, [])

  useMotionValueEvent(amount, "change", paint)
  useEffect(() => {
    const to = folded ? 1 : 0
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      amount.jump(to)
      paint(to)
    } else amount.set(to)
  }, [folded, amount, paint])
  useEffect(() => void document.fonts.ready.then(() => paint(amount.get())), [amount, paint])

  return (
    <span className="wm" ref={root} role="img" aria-label="Unfold">
      <svg viewBox="72 96 256 352" overflow="visible" aria-hidden="true">
        <defs>
          {PANELS.map((p, i) => (
            <linearGradient key={i} id={`${id}${i}`} {...p.line}>
              <stop stopColor={p.from} />
              <stop offset="1" stopColor={p.to} />
            </linearGradient>
          ))}
        </defs>
        {/* Under the middle panel, so folding it back hides it. */}
        <polygon data-flap points="328,96 440,144 440,424 328,376" fill={`url(#${id}2)`} />
        <polygon data-dim points="328,96 440,144 440,424 328,376" fill="#02040c" style={{ opacity: 0 }} />
        <path d={PANELS[1].d} fill={`url(#${id}1)`} />
        <path d={PANELS[0].d} fill={`url(#${id}0)`} />
      </svg>
      <span className="wm-u" aria-hidden="true">
        U
      </span>
      <span className="wm-rest" aria-hidden="true">
        nfold
      </span>
    </span>
  )
}
