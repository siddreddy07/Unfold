"use client"

import { type MotionValue, useMotionValueEvent, useSpring } from "motion/react"
import { useCallback, useEffect, useId, useRef, useState } from "react"

/* The logo's three panels, the same shapes and colours as public/icon.svg. Each has its slant,
   so words lie on the surface: x, y is its top left corner and k how far it drops per unit. */
const PANELS = [
  { d: "M72 120l128 48v280L72 400z", x: 72, y: 120, w: 128, k: 0.375, from: "#c9d8ff", to: "#5d82e6", line: { x1: 0, y1: 0, x2: 1, y2: 1 }, ink: "#08103f", words: ["See", "you"] },
  { d: "M200 168l128-72v280l-128 72z", x: 200, y: 168, w: 128, k: -0.5625, from: "#0c1f62", to: "#2249b8", line: { x1: 0, y1: 1, x2: 1, y2: 0 }, ink: "#fff", words: ["on", "the"] },
  { d: "M328 96l112 48v280l-112-48z", x: 328, y: 96, w: 112, k: 48 / 112, from: "#3763da", to: "#132f88", line: { x1: 0, y1: 0, x2: 0, y2: 1 }, ink: "#fff", words: ["other", "side."] },
]

/* Only the right panel folds, about its crease with the middle one. It is a little narrower than the
   middle panel, so as it turns over it widens and leans until it covers that panel exactly, its edge
   touching the left panel. */
const WIDEN = 128 / 112
const LEAN = 24 / 112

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

/* The large logo. `to` is how folded it should be, from 0 to 1. */
export function FoldLogo({ to, className, font }: { to: MotionValue<number>; className?: string; font?: string }) {
  const id = useId()
  const svg = useRef<SVGSVGElement>(null)
  /* A spring carries it between one scroll step and the next. */
  const amount = useSpring(to, { stiffness: 80, damping: 20, mass: 0.7, restDelta: 0.0005, restSpeed: 0.0005 })

  const paint = useCallback((f: number) => {
    const root = svg.current
    if (!root) return
    const angle = f * Math.PI
    const turn = Math.cos(angle)
    const width = turn < 0 ? turn * WIDEN : turn
    const lean = (LEAN * (1 - turn)) / 2 - (22 * Math.sin(angle)) / 112
    const flap = root.querySelector("[data-flap]")!
    if (Math.abs(f) < 0.001) flap.removeAttribute("transform")
    else flap.setAttribute("transform", `translate(328 0) matrix(${width} ${lean} 0 1 0 0) translate(-328 0)`)
    /* Past edge-on we see its back. */
    root.querySelector("[data-front]")!.setAttribute("visibility", turn > 0 ? "visible" : "hidden")
    root.querySelector("[data-back]")!.setAttribute("visibility", turn > 0 ? "hidden" : "visible")
    root.querySelector("[data-shade]")!.setAttribute("opacity", String(Math.max(0, 0.45 * Math.sin(angle))))
  }, [])

  useMotionValueEvent(amount, "change", paint)
  useEffect(() => paint(amount.get()), [amount, paint])

  const panel = (p: (typeof PANELS)[number], i: number) => (
    <g key={i}>
      <path d={p.d} fill={`url(#${id}${i})`} />
      {font && (
        <g className="ft-words" transform={`matrix(1 ${p.k} 0 1 ${p.x} ${p.y})`} fill={p.ink} textAnchor="middle" style={{ fontFamily: font }}>
          {p.words.map((word, n) => (
            <text key={word} x={p.w / 2} y={132 + n * 52}>
              {word}
            </text>
          ))}
        </g>
      )}
    </g>
  )

  return (
    <svg ref={svg} className={className} viewBox="72 96 368 352" overflow="visible" aria-hidden="true">
      <defs>
        {PANELS.map((p, i) => (
          <linearGradient key={i} id={`${id}${i}`} {...p.line}>
            <stop stopColor={p.from} />
            <stop offset="1" stopColor={p.to} />
          </linearGradient>
        ))}
      </defs>
      {PANELS.slice(0, 2).map(panel)}
      <g data-flap>
        <g data-front>{panel(PANELS[2], 2)}</g>
        <path data-back d={PANELS[2].d} fill={`url(#${id}2)`} visibility="hidden" />
        {/* Catches less light while it is edge-on. */}
        <path data-shade d={PANELS[2].d} fill="#02030a" opacity="0" />
      </g>
    </svg>
  )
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
