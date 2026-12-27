"use client"

/* Magic UI's globe, with two changes: our own markers, and it turns to a chosen place. */
import { useEffect, useRef } from "react"
import createGlobe from "cobe"

export type Spot = { location: [number, number]; size: number }

/* The angles that bring a latitude and longitude to the front. */
const facing = ([lat, lon]: [number, number]) => [Math.PI - ((lon * Math.PI) / 180 - Math.PI / 2), (lat * Math.PI) / 180] as const
const TURN = Math.PI * 2

export function Globe({ markers, focus, className }: { markers: Spot[]; focus: [number, number] | null; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  /* Read by the drawing loop, so a new count never rebuilds the globe. */
  const now = useRef({ markers, focus })
  const spin = useRef({ phi: focus ? facing(focus)[0] : 3.2, theta: 0.25, drag: null as number | null })

  useEffect(() => {
    now.current = { markers, focus }
  }, [markers, focus])

  useEffect(() => {
    const canvas = canvasRef.current!
    if (!canvas.getContext("webgl2") && !canvas.getContext("webgl")) return
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
    let width = canvas.offsetWidth
    const sized = new ResizeObserver(() => (width = canvas.offsetWidth))
    sized.observe(canvas)

    const globe = createGlobe(canvas, {
      devicePixelRatio: 2,
      width: width * 2,
      height: width * 2,
      phi: spin.current.phi,
      theta: spin.current.theta,
      dark: 1,
      diffuse: 1.6,
      mapSamples: 18000,
      mapBrightness: 5,
      baseColor: [0.3, 0.3, 0.33],
      markerColor: [0.44, 0.55, 1],
      glowColor: [0.13, 0.13, 0.16],
      markers: now.current.markers,
      onRender: (state) => {
        const s = spin.current
        const to = now.current.focus
        if (s.drag === null) {
          if (to) {
            const [phi, theta] = facing(to)
            const gap = ((((phi - s.phi) % TURN) + TURN + Math.PI) % TURN) - Math.PI
            s.phi += calm ? gap : gap * 0.07
            s.theta += calm ? theta - s.theta : (theta - s.theta) * 0.07
          } else if (!calm) s.phi += 0.003
        }
        state.phi = s.phi
        state.theta = s.theta
        state.markers = now.current.markers
        state.width = width * 2
        state.height = width * 2
      },
    })
    canvas.style.opacity = "1"
    return () => {
      sized.disconnect()
      globe.destroy()
    }
  }, [])

  const end = () => (spin.current.drag = null)
  return (
    <canvas
      ref={canvasRef}
      className={className}
      aria-hidden="true"
      onPointerDown={(e) => {
        spin.current.drag = e.clientX
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={(e) => {
        const s = spin.current
        if (s.drag === null) return
        s.phi += (e.clientX - s.drag) / 180
        s.drag = e.clientX
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  )
}
