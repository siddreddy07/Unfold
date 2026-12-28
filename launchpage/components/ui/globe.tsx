"use client"

/* Magic UI's globe with our own markers on top: a beam of light standing on each country and its flag
   above it, both worked out each frame from the angles the globe is drawn with. */
import { useEffect, useRef } from "react"
import createGlobe from "cobe"
import { Globe as Earth } from "lucide-react"
import { Badge } from "@/components/ui/badge"

export type Spot = {
  code: string
  name: string
  n: number
  location: [number, number]
  /* 0 to 1: how tall its beam stands. */
  weight: number
  active: boolean
}

/* The angles that bring a latitude and longitude to the front. */
const facing = ([lat, lon]: [number, number]) =>
  [
    Math.PI - ((lon * Math.PI) / 180 - Math.PI / 2),
    (lat * Math.PI) / 180,
  ] as const
const TURN = Math.PI * 2
/* The globe's radius, as a share of half the canvas (cobe's own number). */
const R = 0.8

/* Where a place is now: x and y from the centre in half-canvas units (y down), z towards the viewer. */
function project([lat, lon]: [number, number], phi: number, theta: number) {
  const a = (lat * Math.PI) / 180
  const o = (lon * Math.PI) / 180 - Math.PI
  const x = -Math.cos(a) * Math.cos(o)
  const y = Math.sin(a)
  const z = Math.cos(a) * Math.sin(o)
  const c = Math.cos(theta)
  const d = Math.cos(phi)
  const e = Math.sin(theta)
  const f = Math.sin(phi)
  return [
    d * x + f * z,
    -(f * e * x + c * y - d * e * z),
    -f * c * x + e * y + d * c * z,
  ] as const
}

export function Flag({ code }: { code: string }) {
  return /^[A-Z]{2}$/.test(code) ? (
    <span className={`fi fi-${code.toLowerCase()}`} aria-hidden="true" />
  ) : (
    <Earth className="fi-none" aria-hidden="true" />
  )
}

export function Globe({
  markers,
  focus,
  onPick,
}: {
  markers: Spot[]
  focus: [number, number] | null
  onPick: (code: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const beamsRef = useRef<HTMLCanvasElement>(null)
  const plates = useRef(new Map<string, HTMLSpanElement>())
  /* Read by the drawing loop, so a new count never rebuilds the globe. */
  const now = useRef({ markers, focus })
  /* over: the pointer is on a flag, so the globe waits for it. */
  const spin = useRef({
    phi: focus ? facing(focus)[0] : 3.2,
    theta: 0.25,
    drag: null as number | null,
    over: false,
  })

  useEffect(() => {
    now.current = { markers, focus }
  }, [markers, focus])

  useEffect(() => {
    let stop: (() => void) | undefined
    const start = () => {
      const canvas = canvasRef.current!
      const beams = beamsRef.current!
      if (!canvas.getContext("webgl2") && !canvas.getContext("webgl")) return
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
      const small = matchMedia("(max-width: 900px), (pointer: coarse)").matches
      const dpr = Math.min(devicePixelRatio, small ? 1.6 : 2)
      let width = canvas.offsetWidth
      const sized = new ResizeObserver(() => (width = canvas.offsetWidth))
      sized.observe(canvas)
      const pen = beams.getContext("2d")!
      let last = performance.now()

      const overlay = (t: number) => {
        const s = spin.current
        const px = Math.round(width * dpr)
        if (beams.width !== px) beams.width = beams.height = px
        pen.setTransform(dpr, 0, 0, dpr, 0, 0)
        pen.clearRect(0, 0, width, width)
        const half = width / 2
        const taken: [number, number, number, number][] = []
        const free = (l: number, top: number, w: number, h: number) =>
          !taken.some(
            ([x, y, a, b]) =>
              l < x + a + 3 &&
              l + w + 3 > x &&
              top < y + b + 3 &&
              top + h + 3 > y
          )
        /* The chosen one first, then the busiest: they get the room. */
        const ranked = [...now.current.markers].sort(
          (a, b) => +b.active - +a.active || b.n - a.n
        )
        ranked.forEach((m, i) => {
          const [x, y, z] = project(m.location, s.phi, s.theta)
          const plate = plates.current.get(m.code)
          /* Fades as it goes round the back. */
          const seen = Math.min(1, Math.max(0, (z - 0.08) / 0.22))
          if (!seen) {
            if (plate) plate.dataset.mode = "off"
            return
          }
          const bx = half + x * R * half
          const by = half + y * R * half
          const rise = 1 + 0.025 + 0.05 * m.weight + (m.active ? 0.02 : 0)
          const tx = half + x * R * half * rise
          const ty = half + y * R * half * rise - 4 * seen
          const lean = Math.atan2(y, x)
          const flat = Math.max(0.25, z)
          const unit = width / 420

          pen.globalAlpha = seen
          /* A ring lying on the surface, and one that spreads out from it. */
          const ring = (r: number, alpha: number) => {
            pen.beginPath()
            pen.ellipse(bx, by, r * flat, r, lean, 0, TURN)
            pen.strokeStyle = `rgba(150,175,255,${alpha})`
            pen.lineWidth = 1.25
            pen.stroke()
          }
          ring(6 * unit, 0.9)
          if (!calm) {
            const beat = (t / 1800 + i * 0.27) % 1
            ring((6 + 14 * beat) * unit, 0.55 * (1 - beat))
          }
          /* The beam: wide and clear at the ground, drawn to a bright point. */
          const nx = -(ty - by)
          const ny = tx - bx
          const long = Math.hypot(nx, ny) || 1
          const wide = 3.5 * unit
          const light = pen.createLinearGradient(bx, by, tx, ty)
          light.addColorStop(0, "rgba(111,141,255,0)")
          light.addColorStop(1, "rgba(220,230,255,0.95)")
          pen.fillStyle = light
          pen.beginPath()
          pen.moveTo(bx + (nx / long) * wide, by + (ny / long) * wide)
          pen.lineTo(tx, ty)
          pen.lineTo(bx - (nx / long) * wide, by - (ny / long) * wide)
          pen.fill()
          const glow = pen.createRadialGradient(tx, ty, 0, tx, ty, 9 * unit)
          glow.addColorStop(0, "#fff")
          glow.addColorStop(0.3, "rgba(145,170,255,0.9)")
          glow.addColorStop(1, "rgba(111,141,255,0)")
          pen.fillStyle = glow
          pen.beginPath()
          pen.arc(tx, ty, 9 * unit, 0, TURN)
          pen.fill()
          pen.globalAlpha = 1

          if (!plate) return
          /* Above its beam, or stacked one flag higher or under it when a neighbour is there. */
          plate.dataset.mode = "on"
          const w = plate.offsetWidth
          const h = plate.offsetHeight
          const left = Math.min(width - w, Math.max(0, tx - w / 2))
          const above = ty - h - 1
          const top = [above, above - h - 4, ty + 9]
            .map((v) => Math.min(width - h, Math.max(0, v)))
            .find((v) => free(left, v, w, h))
          if (top === undefined) {
            plate.dataset.mode = "off"
            return
          }
          taken.push([left, top, w, h])
          /* Near an edge the pill opens inwards. */
          plate.dataset.side =
            tx < width * 0.28 ? "left" : tx > width * 0.72 ? "right" : "mid"
          plate.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0)`
          plate.style.opacity = String(seen)
        })
      }

      const globe = createGlobe(canvas, {
        devicePixelRatio: dpr,
        width: width * dpr,
        height: width * dpr,
        phi: spin.current.phi,
        theta: spin.current.theta,
        dark: 1,
        diffuse: 1.6,
        mapSamples: small ? 14000 : 18000,
        mapBrightness: 5,
        baseColor: [0.3, 0.3, 0.33],
        markerColor: [0.44, 0.55, 1],
        glowColor: [0.13, 0.13, 0.16],
        markers: [],
        onRender: (state) => {
          const s = spin.current
          const to = now.current.focus
          const t = performance.now()
          /* The same speed on a 60 Hz phone and a 144 Hz screen. */
          const step = Math.min(3, (t - last) / 16.7)
          last = t
          if (s.drag === null) {
            if (to) {
              const [phi, theta] = facing(to)
              const gap =
                ((((phi - s.phi) % TURN) + TURN + Math.PI) % TURN) - Math.PI
              const ease = calm ? 1 : 1 - Math.pow(0.93, step)
              s.phi += gap * ease
              s.theta += (theta - s.theta) * ease
            } else if (!calm && !s.over) s.phi += 0.0028 * step
          }
          state.phi = s.phi
          state.theta = s.theta
          state.width = width * dpr
          state.height = width * dpr
          overlay(t)
        },
      })
      /* Scrolled out of sight, it rests. */
      const view = new IntersectionObserver(([e]) => {
        last = performance.now()
        globe.toggle(e.isIntersecting)
      })
      view.observe(canvas)
      box.current!.dataset.ready = "true"
      stop = () => {
        sized.disconnect()
        view.disconnect()
        globe.destroy()
      }
    }
    const later = setTimeout(start, 260)
    return () => {
      clearTimeout(later)
      stop?.()
    }
  }, [])

  const end = () => (spin.current.drag = null)
  return (
    <div ref={box} className="ad-earth" aria-hidden="true">
      <canvas
        ref={canvasRef}
        className="ad-sphere"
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
      <canvas ref={beamsRef} className="ad-beams" />
      {markers.map((m) => (
        <span
          key={m.code}
          ref={(el) => {
            if (el) plates.current.set(m.code, el)
            return () => void plates.current.delete(m.code)
          }}
          className="ad-plate"
          data-mode="off"
          data-active={m.active || undefined}
          onPointerEnter={(e) =>
            e.pointerType === "mouse" && (spin.current.over = true)
          }
          onPointerLeave={() => (spin.current.over = false)}
          onClick={() => onPick(m.code)}
        >
          <Flag code={m.code} />
          <Badge variant="outline" className="ad-pill">
            <Flag code={m.code} />
            {m.name}
            <b>{m.n === 1 ? "1 visit" : `${m.n} visits`}</b>
          </Badge>
        </span>
      ))}
    </div>
  )
}
