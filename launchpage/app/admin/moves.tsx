"use client"

/* The dashboard's small movements. All of them rest for anyone who asks for less motion. */
import { useGSAP } from "@gsap/react"
import gsap from "gsap"
import { useRef } from "react"

gsap.registerPlugin(useGSAP)

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches
export const EASE = [0.23, 1, 0.32, 1] as const

/* The entrances play once, when the dashboard opens. After a change of tab everything is simply there:
   replaying them is what made switching stutter. */
let moved = false
export const settle = () => void (moved = true)
export const settled = () => moved || calm()

/* A number that runs up to itself, and from the old one to the new after a reload. */
export function Num({
  value,
  suffix = "",
}: {
  value: number
  suffix?: string
}) {
  const el = useRef<HTMLSpanElement>(null)
  const shown = useRef(0)
  const text = (n: number) =>
    `${Math.round(n).toLocaleString("en-US")}${suffix}`
  useGSAP(
    () => {
      /* A new figure after a reload still runs up to itself. */
      if (calm() || (moved && !shown.current))
        return void (shown.current = value)
      const at = { n: shown.current }
      el.current!.textContent = text(at.n)
      gsap.to(at, {
        n: value,
        duration: 0.9,
        ease: "power3.out",
        onUpdate: () =>
          void (el.current!.textContent = text((shown.current = at.n))),
      })
    },
    { dependencies: [value] }
  )
  return <span ref={el}>{text(value)}</span>
}

/* Uncovers its drawing from the left, as a line being drawn. */
export function useDraw<T extends Element>(delay = 0) {
  const ref = useRef<T>(null)
  useGSAP(() => {
    if (!settled())
      gsap.fromTo(
        ref.current,
        { clipPath: "inset(-20% 100% -20% 0%)" },
        {
          clipPath: "inset(-20% -2% -20% 0%)",
          duration: 1.1,
          delay,
          ease: "power2.inOut",
          clearProps: "clipPath",
        }
      )
  })
  return ref
}

/* The board fills from its first seat outwards, and answers the pointer with a ripple. */
export function useSeats(across: [string, number][]) {
  const root = useRef<HTMLDivElement>(null)
  const { contextSafe } = useGSAP(
    () => {
      /* On a phone the seats are simply there: moving six hundred of them stutters. */
      if (
        settled() ||
        matchMedia("(pointer: coarse), (max-width: 900px)").matches
      )
        return
      for (const [block, columns] of across) {
        const cells = gsap.utils.toArray<HTMLElement>(`${block} .ad-seat`)
        gsap.from(cells, {
          scale: 0,
          opacity: 0,
          duration: 0.45,
          ease: "back.out(2)",
          stagger: {
            grid: [Math.ceil(cells.length / columns), columns],
            from: "start",
            amount: 0.8,
          },
          clearProps: "transform,opacity",
        })
      }
    },
    { scope: root }
  )
  const ripple = contextSafe((e: React.PointerEvent) => {
    const seat = (e.target as HTMLElement).closest<HTMLElement>(".ad-seat")
    if (!seat || e.pointerType !== "mouse" || calm()) return
    const from = seat.getBoundingClientRect()
    for (const cell of seat.parentElement!.children) {
      const to = cell.getBoundingClientRect()
      const away =
        Math.hypot(to.left - from.left, to.top - from.top) / from.width
      if (away > 2.6) continue
      gsap.fromTo(
        cell,
        { scale: 1 },
        {
          scale: 1 + 0.3 * (1 - away / 3),
          duration: 0.16,
          delay: away * 0.035,
          yoyo: true,
          repeat: 1,
          ease: "sine.out",
          overwrite: true,
        }
      )
    }
  })
  return { root, ripple }
}
