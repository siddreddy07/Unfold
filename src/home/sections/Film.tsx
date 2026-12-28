import gsap from "gsap"
import { CustomEase } from "gsap/CustomEase"
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin"
import { SplitText } from "gsap/SplitText"
import { useEffect, useRef } from "react"
import "@fontsource/patrick-hand/400.css"
import { count } from "../../pulse"
import "./film.css"

gsap.registerPlugin(CustomEase, DrawSVGPlugin, SplitText)

/* The same film as the waitlist page. Cloudinary makes a lighter copy from the settings in the link: 11 MB, and 7 MB for small screens. */
const FILM = "https://res.cloudinary.com/dtgf2auzt/video/upload/q_auto/v1798339943/unfold-launch-v4_kmbsvm.mp4"
const FILM_SMALL = "https://res.cloudinary.com/dtgf2auzt/video/upload/q_auto,w_1280/v1798339943/unfold-launch-v4_kmbsvm.mp4"

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches

/* The logo's three leaves, corner by corner, and each one's gradient: from, to, and which way it runs. */
const LEAVES = [
  { at: [72, 120, 200, 168, 200, 448, 72, 400], from: "#c9d8ff", to: "#5d82e6", run: [0, 0, 1, 1] },
  { at: [200, 168, 328, 96, 328, 376, 200, 448], from: "#0c1f62", to: "#2249b8", run: [0, 1, 1, 0] },
  { at: [328, 96, 440, 144, 440, 424, 328, 376], from: "#3763da", to: "#132f88", run: [0, 0, 0, 1] },
]
const shape = (p: number[]) => `M${p[0]} ${p[1]}L${p[2]} ${p[3]}L${p[4]} ${p[5]}L${p[6]} ${p[7]}Z`

/* The launch video. Its screen starts folded inside the button, unfolds in the middle, and folds back. */
export function Film() {
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const timeline = useRef<gsap.core.Timeline | null>(null)
  const letters = useRef<Element[]>([])
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const context = gsap.context(() => {
      /* Things that travel, and things that arrive. */
      CustomEase.create("travel", "0.77,0,0.175,1")
      CustomEase.create("arrive", "0.23,1,0.32,1")
      letters.current = SplitText.create(".film-say", { type: "words,chars", mask: "words" }).chars
      /* The button is drawn as you arrive (in film.css), and its circle is drawn again now and then. */
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference) and (pointer: fine)", () => {
        gsap.fromTo(".film-ring", { drawSVG: "0% 0%" }, { drawSVG: "0% 100%", duration: 0.9, ease: "travel", repeat: -1, repeatDelay: 4, delay: 5, immediateRender: false })
      })
    }, root)
    return () => {
      timeline.current?.kill()
      context.revert()
    }
  }, [])

  const shut = () => {
    delete button.current!.dataset.away
    dialog.current?.close()
    button.current?.focus({ preventScroll: true })
  }

  const open = () => {
    const d = dialog.current!
    const all = gsap.utils.selector(root)
    if (d.open) return
    timeline.current?.kill()
    d.showModal()
    count("video")
    button.current!.dataset.away = "true"
    /* Phones allow sound only from a tap, so the video is woken now and played once the screen is flat. */
    const film = video.current!
    film.currentTime = 0
    film.play().then(() => film.pause(), () => {})
    /* Measure the screen where it rests, not where the last closing left it. */
    gsap.set(screen.current, { clearProps: "transform" })
    const from = button.current!.querySelector(".film-mini")!.getBoundingClientRect()
    const to = screen.current!.getBoundingClientRect()
    const x = from.left + from.width / 2
    const y = from.top + from.height / 2
    const w = to.width
    const h = to.height
    /* Folded, it is the logo itself in the middle of the screen's place; open, three equal thirds. */
    const k = (h * 0.92) / 352
    const folded = LEAVES.map((leaf) => shape(leaf.at.map((v, i) => (i % 2 ? h / 2 + (v - 272) * k : w / 2 + (v - 256) * k))))
    const flat = LEAVES.map((_, i) => shape([(i * w) / 3, 0, ((i + 1) * w) / 3, 0, ((i + 1) * w) / 3, h, (i * w) / 3, h]))
    const leaves = all(".film-leaf")
    all(".film-board")[0].setAttribute("viewBox", `0 0 ${w} ${h}`)
    const tl = gsap.timeline({ defaults: { overwrite: false }, onComplete: () => void film.play().catch(() => {}), onReverseComplete: shut })
    tl.fromTo(root.current!.querySelector(".film-veil"), { clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${Math.hypot(innerWidth, innerHeight)}px at ${x}px ${y}px)`, duration: 0.75, ease: "travel" }, 0)
      /* The logo grows out of the play button, takes a breath, then opens all the way. */
      .fromTo(screen.current, { x: x - (to.left + w / 2), y: y - (to.top + h / 2), scale: from.width / (368 * k) }, { x: 0, y: 0, scale: 1, duration: 0.7, ease: "travel" }, 0)
    leaves.forEach((leaf, i) => tl.fromTo(leaf, { attr: { d: folded[i] } }, { attr: { d: flat[i] }, duration: 0.85, ease: "travel" }, 0.85))
    tl
      /* Light runs round the edge as the board goes flat, then the picture opens from the middle. */
      .fromTo(all(".film-edge rect"), { drawSVG: "50% 50%", autoAlpha: 1 }, { drawSVG: "0% 100%", duration: 0.65, ease: "travel" }, 1.5)
      .fromTo(all(".film-picture"), { clipPath: "inset(0% 50% 0% 50% round 8px)", autoAlpha: 0 }, { clipPath: "inset(0% 0% 0% 0% round 8px)", autoAlpha: 1, duration: 0.55, ease: "travel" }, 1.7)
      .to(all(".film-edge rect"), { autoAlpha: 0.35, duration: 0.5 }, 2.1)
      .fromTo(letters.current, { yPercent: 110 }, { yPercent: 0, duration: 0.5, ease: "arrive", stagger: 0.018 }, 1.65)
      .fromTo(all(".film-close"), { autoAlpha: 0, scale: 0.9, rotation: -45 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.3, ease: "arrive" }, 1.6)
    timeline.current = tl
    if (calm()) tl.progress(1)
  }

  /* The same moves backwards, and quicker. It also works half way through opening. */
  const close = () => {
    video.current?.pause()
    if (!timeline.current || calm()) return shut()
    timeline.current.timeScale(1.7).reverse()
  }

  return (
    <div className="film-root" ref={root}>
      <button ref={button} type="button" className="film-button" onClick={open} aria-haspopup="dialog">
        <svg className="film-mini" viewBox="0 0 64 64" aria-hidden="true">
          <path className="film-ink film-ring" pathLength={1} d="M45 11C31 2 10 9 7 28S16 58 34 58 61 45 58 28 45 6 25 9" />
          <path className="film-ink film-play" pathLength={1} d="M25 21C24.5 29 25.5 36 25 44C32 40.5 39 36 46 32C39 28 32 24 25 21Z" />
        </svg>
        <span className="film-words">
          Watch the launch video
          <svg viewBox="0 0 220 10" preserveAspectRatio="none" aria-hidden="true">
            <path className="film-ink" pathLength={1} d="M3 7C44 2 96 8 142 5s58-2 75-3" />
          </svg>
        </span>
      </button>

      <dialog
        ref={dialog}
        className="film"
        aria-label="Launch video"
        onCancel={(e) => {
          e.preventDefault()
          close()
        }}
        onClose={() => {
          delete button.current!.dataset.away
          video.current?.pause()
        }}
        onClick={(e) => (e.target as HTMLElement).matches(".film, .film-veil, .film-room") && close()}
      >
        <div className="film-veil">
          <div className="film-room">
            <button type="button" className="film-close" onClick={close} aria-label="Close the video">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 6 18 18M18 6 6 18" />
              </svg>
            </button>
            <div className="film-screen" ref={screen}>
              <svg className="film-board" aria-hidden="true" preserveAspectRatio="none">
                <defs>
                  {LEAVES.map((leaf, i) => (
                    <linearGradient key={i} id={`film-leaf-${i}`} x1={leaf.run[0]} y1={leaf.run[1]} x2={leaf.run[2]} y2={leaf.run[3]}>
                      <stop stopColor={leaf.from} />
                      <stop offset="1" stopColor={leaf.to} />
                    </linearGradient>
                  ))}
                </defs>
                {LEAVES.map((_, i) => (
                  <path key={i} className="film-leaf" fill={`url(#film-leaf-${i})`} />
                ))}
              </svg>
              <div className="film-picture">
                <video ref={video} controls playsInline preload="none">
                  <source src={FILM_SMALL} type="video/mp4" media="(max-width: 900px)" />
                  <source src={FILM} type="video/mp4" />
                </video>
              </div>
              <svg className="film-edge" aria-hidden="true">
                <rect x="0" y="0" width="100%" height="100%" rx="4" />
              </svg>
            </div>
            <p className="film-say">Say it. Watch it unfold.</p>
          </div>
        </div>
      </dialog>
    </div>
  )
}
