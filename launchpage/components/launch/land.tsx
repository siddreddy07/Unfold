"use client"

import { useGSAP } from "@gsap/react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import "./land.css"

gsap.registerPlugin(useGSAP, ScrollTrigger)

/* Each part below the first screen rises into place, once, as it is reached. */
export function Land() {
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      const rise = (targets: string, trigger: string, more: gsap.TweenVars = {}) =>
        gsap.from(targets, { y: 48, autoAlpha: 0, duration: 0.9, ease: "expo.out", clearProps: "transform,opacity,visibility", scrollTrigger: { trigger, start: "top 86%", once: true }, ...more })
      rise(".fq > h2", ".fq > h2")
      rise(".fq-leaf", ".fq-fold", { y: 70, stagger: 0.08 })
      rise(".ft-row:not(.ft-legal) > *", ".ft-row", { stagger: 0.12, y: 32 })
      rise(".ft-legal > *", ".ft-legal", { stagger: 0.08, y: 16, scrollTrigger: { trigger: ".ft-legal", start: "top bottom", once: true } })
    })
  })
  return null
}
