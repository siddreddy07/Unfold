"use client"

import { useGSAP } from "@gsap/react"
import gsap from "gsap"
import { ScrollTrigger } from "gsap/ScrollTrigger"
import "./land.css"

gsap.registerPlugin(useGSAP, ScrollTrigger)

/* A phone's address bar coming and going is not a new layout: nothing is measured again for it. */
ScrollTrigger.config({ ignoreMobileResize: true })

/* Each part below the first screen rises into place, once, as it is reached. */
export function Land() {
  useGSAP(() => {
    gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
      const rise = (selector: string, y = 40) => {
        /* A reload part way down the page leaves what is already on screen, or above it, where it is. */
        const below = gsap.utils.toArray<HTMLElement>(selector).filter((el) => el.getBoundingClientRect().top > innerHeight)
        if (!below.length) return
        gsap.set(below, { y, autoAlpha: 0 })
        ScrollTrigger.batch(below, {
          start: "top 92%",
          once: true,
          onEnter: (seen) => gsap.to(seen, { y: 0, autoAlpha: 1, duration: 0.8, ease: "expo.out", stagger: 0.08, overwrite: true, clearProps: "transform,opacity,visibility" }),
        })
      }
      rise(".fq > h2")
      rise(".fq-leaf", 56)
      /* The very end can never scroll up to the line, so the last rows stay put. */
    })
  })
  return null
}
