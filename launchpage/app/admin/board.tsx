"use client"

import {
  Ban,
  AtSign,
  Check,
  Copy,
  Download,
  Eye,
  Film,
  Hand,
  HelpCircle,
  LogOut,
  Mail,
  MousePointerClick,
  RotateCw,
  Send,
  Ticket,
  UserRound,
  type LucideIcon,
} from "lucide-react"
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  MotionConfig,
  useReducedMotion,
} from "motion/react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { useFold, Wordmark } from "@/components/launch/fold"
import { Flag, Globe } from "@/components/ui/globe"
import "flag-icons/css/flag-icons.min.css"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { Dashboard } from "@/lib/admin/data"
import type { Event } from "@/lib/events"
import { signOut } from "./actions"
import { calm, EASE, Num, useDraw, useSeats } from "./moves"

const ZONE = "Asia/Kolkata"
const when = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
})
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  hour: "2-digit",
  minute: "2-digit",
})
const many = (n: number, one: string, more = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`

const ARRIVE = {
  away: { opacity: 0, y: 14 },
  here: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
}

/* What each thing in the live feed says, and its icon. */
const DID: Record<Event, [string, LucideIcon]> = {
  visit: ["Opened the page", Eye],
  focus: ["Touched the email box", Mail],
  submit: ["Sent an address", Send],
  joined: ["Took a seat", Ticket],
  refused: ["Had an address refused", Ban],
  cta: ["Pressed the join button", MousePointerClick],
  video: ["Opened the video", Film],
  unfold: ["Held to unfold", Hand],
  faq: ["Opened a question", HelpCircle],
  x: ["Went to X", AtSign],
  portfolio: ["Went to your site", UserRound],
}

function ago(at: number, now: number) {
  const m = Math.floor((now - at) / 60_000)
  if (m < 1) return "just now"
  if (m < 60) return `${m} min ago`
  if (m < 1440) return `${Math.floor(m / 60)} h ago`
  return `${Math.floor(m / 1440)} d ago`
}

/* One label for the whole page: anything with data-tip shows it, by pointer or keyboard. */
function Tip() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const show = (e: globalThis.Event) => {
      const at = (e.target as Element).closest?.<HTMLElement>("[data-tip]")
      const tip = box.current!
      if (!at) return void (tip.hidden = true)
      tip.textContent = at.dataset.tip!
      tip.hidden = false
      const r = at.getBoundingClientRect()
      const half = tip.offsetWidth / 2
      tip.style.left = `${Math.min(innerWidth - half - 8, Math.max(half + 8, r.left + r.width / 2))}px`
      /* Below instead, when there is no room above. */
      const above = r.top - tip.offsetHeight - 8
      tip.style.top = `${above < 8 ? r.bottom + 8 : above}px`
    }
    const hide = () => (box.current!.hidden = true)
    addEventListener("pointerover", show)
    addEventListener("focusin", show)
    addEventListener("scroll", hide, { passive: true })
    return () => {
      removeEventListener("pointerover", show)
      removeEventListener("focusin", show)
      removeEventListener("scroll", hide)
    }
  }, [])
  return <div ref={box} className="ad-tip" role="tooltip" hidden />
}

/* A list that fades at whichever edge has more behind it. */
function useFade() {
  return useCallback((el: HTMLElement | null) => {
    if (!el) return
    const look = () => {
      el.toggleAttribute("data-up", el.scrollTop > 2)
      el.toggleAttribute(
        "data-down",
        el.scrollTop + el.clientHeight < el.scrollHeight - 2
      )
    }
    const sized = new ResizeObserver(look)
    sized.observe(el)
    const grown = new MutationObserver(look)
    grown.observe(el, { childList: true, subtree: true })
    el.addEventListener("scroll", look, { passive: true })
    return () => {
      sized.disconnect()
      grown.disconnect()
      el.removeEventListener("scroll", look)
    }
  }, [])
}

/* All six hundred places. The first hundred stand apart; the next one to go is ringed. */
function Seats({ data }: { data: Dashboard }) {
  const bySeat = new Map(data.people.map((p) => [p.seat, p]))
  const mine = new Set(data.mine)
  const newest = data.people.reduce(
    (a, b) => (b.at > a.at ? b : a),
    data.people[0]
  )?.seat
  const next = Math.max(0, ...data.people.map((p) => p.seat), ...data.mine) + 1
  const block = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => {
      const seat = from + i
      const p = bySeat.get(seat)
      if (p)
        return (
          <i
            key={seat}
            className="ad-seat"
            tabIndex={0}
            data-taken
            data-new={seat === newest || undefined}
            data-tip={`Seat ${seat}: ${p.email}, ${p.country}, ${when.format(p.at)}`}
            aria-label={`Seat ${seat}, ${p.email}`}
          />
        )
      const free = mine.has(seat)
        ? "yours, not counted"
        : seat === next
          ? "next to go"
          : "free"
      return (
        <i
          key={seat}
          className="ad-seat"
          data-mine={mine.has(seat) || undefined}
          data-next={seat === next || undefined}
          data-tip={`Seat ${seat}: ${free}`}
        />
      )
    })
  const taken = (from: number, to: number) =>
    data.people.filter((p) => p.seat >= from && p.seat <= to).length
  const { root, ripple } = useSeats([
    [".ad-first", 10],
    [".ad-next", 25],
  ])
  return (
    <div className="ad-seats" ref={root} onPointerOver={ripple}>
      <figure>
        <div className="ad-first">{block(1, data.first)}</div>
        <figcaption>
          <span>First {data.first}, who get the email</span>
          <b>{taken(1, data.first)} taken</b>
        </figcaption>
      </figure>
      <figure>
        <div className="ad-next">{block(data.first + 1, data.all)}</div>
        <figcaption>
          <span>Next {data.all - data.first}</span>
          <b>{taken(data.first + 1, data.all)} taken</b>
        </figcaption>
      </figure>
    </div>
  )
}

/* The last 30 days as one line. */
function Trend({ values }: { values: number[] }) {
  const top = Math.max(1, ...values)
  const line = values
    .map(
      (n, i) =>
        `${i ? "L" : "M"}${((i / (values.length - 1)) * 100).toFixed(1)} ${(26 - (n / top) * 24).toFixed(1)}`
    )
    .join("")
  const draw = useDraw<SVGSVGElement>(0.25)
  return (
    <svg
      ref={draw}
      className="ad-trend"
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={line} />
    </svg>
  )
}

/* The way to a seat as one river of light that narrows where people stop. */
function Path({ data }: { data: Dashboard }) {
  const draw = useDraw<SVGSVGElement>(0.15)
  const top = Math.max(1, ...data.path.map((s) => s.n))
  /* Half the river's thickness at each step; a thread is left even at nothing. */
  const half = data.path.map((s) => 1.5 + (s.n / top) * 46)
  const x = (i: number) => 125 + i * 250
  const edge = (sign: 1 | -1, order: number[]) =>
    order
      .map((i, k) => {
        const y = 50 + sign * half[i]
        if (!k) return `${x(i)} ${y}`
        const from = order[k - 1]
        const mid = (x(from) + x(i)) / 2
        return `C${mid} ${50 + sign * half[from]} ${mid} ${y} ${x(i)} ${y}`
      })
      .join(" ")
  const last = data.path.length - 1
  const all = data.path.map((_, i) => i)
  const river = `M0 ${50 - half[0]}L${edge(-1, all)}L1000 ${50 - half[last]}V${50 + half[last]}L${edge(1, [...all].reverse())}L0 ${50 + half[0]}Z`

  return (
    <motion.section
      variants={ARRIVE}
      className="ad-panel"
      aria-labelledby="ad-path"
    >
      <div className="ad-head">
        <h2 id="ad-path">Visit to seat</h2>
        <p>
          Each person counted once
          {data.refused
            ? `, ${many(data.refused, "email", "emails")} refused`
            : ""}
        </p>
      </div>
      <ol className="ad-steps">
        {data.path.map((step, i) => {
          const before = data.path[i - 1]?.n
          return (
            <li key={step.name}>
              <b>
                <Num value={step.n} />
              </b>
              <span>{step.name}</span>
              {i > 0 && (
                <small>
                  {before
                    ? `${Math.min(100, Math.round((step.n / before) * 100))}% went on`
                    : "\u00a0"}
                </small>
              )}
            </li>
          )
        })}
      </ol>
      <svg
        ref={draw}
        className="ad-river"
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ad-flow" x1="0" x2="1" y1="0" y2="0">
            <stop stopColor="#e9eaf0" stopOpacity="0.16" />
            <stop offset="0.6" stopColor="#e9eaf0" stopOpacity="0.34" />
            <stop offset="1" stopColor="#6f8dff" />
          </linearGradient>
        </defs>
        <path d={river} fill="url(#ad-flow)" />
      </svg>
    </motion.section>
  )
}

const MEASURES = [
  ["visits", "Visits", "visit"],
  ["clicks", "Clicks", "click"],
  ["joins", "Joined", "join"],
] as const

/* Thirty days of one thing at a time, against one scale. */
function Days({ data }: { data: Dashboard }) {
  const [pick, setPick] = useState<(typeof MEASURES)[number]>(MEASURES[0])
  const [key, name, one] = pick
  const values = data.days.map((d) => d[key])
  const most = Math.max(...values)
  /* A round number above the tallest day. */
  const top = Math.max(4, Math.ceil(most / 4) * 4)
  const still = useReducedMotion()
  return (
    <motion.section
      variants={ARRIVE}
      className="ad-panel ad-w8"
      aria-labelledby="ad-days"
    >
      <div className="ad-head">
        <h2 id="ad-days">Last 30 days</h2>
        <div className="ad-picks" role="group" aria-label="What to show">
          {MEASURES.map((m) => (
            <motion.button
              key={m[0]}
              type="button"
              aria-pressed={m[0] === key}
              onClick={() => setPick(m)}
              whileTap={{ scale: 0.94 }}
            >
              {m[0] === key && (
                <motion.i
                  layoutId="ad-pick"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              <span>{m[1]}</span>
            </motion.button>
          ))}
        </div>
      </div>
      <div className="ad-chart">
        <div className="ad-scale" aria-hidden="true">
          <span>{top}</span>
          <span>{top / 2}</span>
          <span>0</span>
        </div>
        <ul aria-label={`${name} each day`}>
          {data.days.map((d, i) => (
            <li
              key={d.label}
              tabIndex={d[key] ? 0 : -1}
              data-tip={`${d.label}: ${many(d[key], one)}`}
              aria-label={`${d.label}: ${many(d[key], one)}`}
            >
              <motion.i
                style={{ height: d[key] ? `${Math.max(3, (d[key] / top) * 100)}%` : "0%", originY: 1 }}
                initial={still ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: i * 0.012, duration: 0.55, ease: EASE }}
              />
            </li>
          ))}
        </ul>
      </div>
      <p className="ad-axis">
        <span>{data.days[0].label}</span>
        <span>{data.days[15].label}</span>
        <span>Today</span>
      </p>
    </motion.section>
  )
}

function Hours({ data }: { data: Dashboard }) {
  const top = Math.max(1, ...data.hours)
  const best = data.hours.indexOf(Math.max(...data.hours))
  const at = (h: number) => `${String(h).padStart(2, "0")}:00`
  const still = useReducedMotion()
  return (
    <motion.section
      variants={ARRIVE}
      className="ad-panel ad-w4"
      aria-labelledby="ad-hours"
    >
      <div className="ad-head">
        <h2 id="ad-hours">Time of day</h2>
        <p>
          {data.hours[best]
            ? `Busiest at ${at(best)}, India time`
            : "India time"}
        </p>
      </div>
      <div className="ad-chart">
        <ul aria-label="Visits by hour">
          {data.hours.map((n, h) => (
            <li
              key={h}
              tabIndex={n ? 0 : -1}
              data-tip={`${at(h)}: ${many(n, "visit")}`}
              aria-label={`${at(h)}: ${many(n, "visit")}`}
            >
              <motion.i
                style={{ height: n ? `${Math.max(3, (n / top) * 100)}%` : "0%", originY: 1 }}
                initial={still ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ delay: h * 0.015, duration: 0.55, ease: EASE }}
              />
            </li>
          ))}
        </ul>
      </div>
      <p className="ad-axis">
        <span>Midnight</span>
        <span>Noon</span>
        <span>11 pm</span>
      </p>
    </motion.section>
  )
}

function Rows({
  rows,
  none,
}: {
  rows: { name: string; n: number; note?: string }[]
  none: string
}) {
  const top = Math.max(1, ...rows.map((r) => r.n))
  const still = useReducedMotion()
  if (!rows.length) return <p className="ad-none">{none}</p>
  return (
    <ul className="ad-rows">
      {rows.map((r, i) => (
        <li key={r.name} data-tip={r.note}>
          <span>{r.name}</span>
          <b>
            <Num value={r.n} />
          </b>
          <motion.i
            style={{ width: `${(r.n / top) * 100}%`, originX: 0 }}
            initial={still ? false : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 0.1 + i * 0.05, duration: 0.7, ease: EASE }}
          />
        </li>
      ))}
    </ul>
  )
}

/* The count, the board and the numbers that move it. */
function Top({ data }: { data: Dashboard }) {
  const taken = data.joined + data.mine.length
  const share = data.joined ? Math.max(1.5, (data.joined / data.all) * 100) : 0
  const got = data.path[data.path.length - 1].n
  const facts: {
    name: string
    value: number
    suffix?: string
    trend?: number[]
  }[] = [
    {
      name: "Joined today",
      value: data.joinedToday,
      trend: data.days.map((d) => d.joins),
    },
    { name: "Visitors", value: data.visitors },
    {
      name: "Page opens",
      value: data.visits,
      trend: data.days.map((d) => d.visits),
    },
    {
      name: "Clicks",
      value: data.clicks,
      trend: data.days.map((d) => d.clicks),
    },
    {
      name: "Visitors who joined",
      value: data.visitors
        ? Math.min(100, Math.round((got / data.visitors) * 100))
        : 0,
      suffix: "%",
    },
  ]
  return (
    <motion.section
      variants={ARRIVE}
      className="ad-panel ad-board"
      aria-labelledby="ad-count"
    >
      <div className="ad-hero">
        <div className="ad-count">
          <h1 id="ad-count">
            <b>
              <Num value={data.joined} />
            </b>
            <span>of {data.all} seats taken</span>
          </h1>
          <div
            className="ad-meter"
            style={{ "--p": share } as React.CSSProperties}
          >
            <i />
            <small>{data.all - taken} still free</small>
          </div>
        </div>
        <Seats data={data} />
      </div>
      <dl className="ad-facts">
        {facts.map((f) => (
          <div key={f.name}>
            <dt>{f.name}</dt>
            <dd>
              <Num value={f.value} suffix={f.suffix} />
            </dd>
            {f.trend && <Trend values={f.trend} />}
          </div>
        ))}
      </dl>
    </motion.section>
  )
}

function Feed({ data, className }: { data: Dashboard; className: string }) {
  const fade = useFade()
  return (
    <motion.section
      variants={ARRIVE}
      className={`ad-panel ad-tall ${className}`}
      aria-labelledby="ad-now"
    >
      <div className="ad-head">
        <h2 id="ad-now">Latest</h2>
        <p>As of {clock.format(data.now)}</p>
      </div>
      {data.recent.length ? (
        <ol className="ad-feed ad-fade" ref={fade}>
          {data.recent.map((r, i) => {
            const [did, Icon] = DID[r.event]
            return (
              <motion.li
                key={`${r.at}-${r.event}-${r.country}`}
                layout="position"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(i, 8) * 0.04, ease: EASE }}
                data-joined={r.event === "joined" || undefined}
              >
                <i>
                  <Icon aria-hidden="true" />
                </i>
                <p>
                  <b>{did}</b>
                  <span>
                    {r.country !== "Unknown" && <Flag code={r.code} />}
                    {[
                      r.country === "Unknown" ? "" : r.country,
                      r.phone === null
                        ? ""
                        : r.phone
                          ? "on a phone"
                          : "on a computer",
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </p>
                <time>{ago(r.at, data.now)}</time>
              </motion.li>
            )
          })}
        </ol>
      ) : (
        <p className="ad-none">
          Nothing yet. What visitors do on the live page shows here.
        </p>
      )}
    </motion.section>
  )
}

function Places({ data }: { data: Dashboard }) {
  const fade = useFade()
  const [at, setAt] = useState<string | null>(null)
  const top = Math.max(1, ...data.countries.map((c) => c.visits + c.joins))
  const markers = useMemo(
    () =>
      data.countries
        .filter((c) => c.spot)
        .map((c) => ({
          code: c.code,
          name: c.name,
          n: c.visits,
          location: c.spot!,
          weight: Math.sqrt((c.visits + c.joins) / top),
          active: c.code === at,
        })),
    [data.countries, at, top]
  )
  const pick = (code: string) => setAt((was) => (was === code ? null : code))
  const list = useRef<HTMLUListElement | null>(null)
  /* From the globe: the list beside it brings that country into view. A phone stays where it is. */
  const pickOnGlobe = (code: string) => {
    pick(code)
    const ul = list.current
    const row = ul?.querySelector<HTMLElement>(`[data-code="${code}"]`)
    if (!ul || !row || !matchMedia("(min-width: 1101px)").matches) return
    const away = row.getBoundingClientRect().top - ul.getBoundingClientRect().top
    ul.scrollTo({ top: ul.scrollTop + away - (ul.clientHeight - row.offsetHeight) / 2, behavior: calm() ? "auto" : "smooth" })
  }
  const faded = useCallback(
    (el: HTMLUListElement | null) => {
      list.current = el
      return fade(el)
    },
    [fade]
  )
  /* Nothing picked: it spins. */
  const focus = data.countries.find((c) => c.code === at)?.spot ?? null

  return (
    <motion.section
      variants={ARRIVE}
      className="ad-panel ad-places"
      aria-labelledby="ad-where"
    >
      <div className="ad-globe">
        <Globe markers={markers} focus={focus} onPick={pickOnGlobe} />
      </div>
      <div className="ad-countries">
        <div className="ad-head">
          <h2 id="ad-where">Where they are</h2>
          <p>{many(data.countries.length, "country", "countries")}</p>
        </div>
        {data.countries.length ? (
          <>
            <p className="ad-row ad-row-head" aria-hidden="true">
              <span>Country</span>
              <span>Visits</span>
              <span>Clicks</span>
              <span>Joined</span>
            </p>
            <ul className="ad-fade" ref={faded}>
              {data.countries.map((c) => (
                <li key={c.code} data-code={c.code}>
                  <motion.button
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    className="ad-row"
                    aria-pressed={c.code === at}
                    onClick={() => pick(c.code)}
                    aria-label={`${c.name}: ${many(c.visits, "visit")}, ${many(c.clicks, "click")}, ${c.joins} joined`}
                  >
                    <span>
                      <Flag code={c.code} />
                      {c.name}
                    </span>
                    <span>{c.visits}</span>
                    <span>{c.clicks}</span>
                    <span>{c.joins}</span>
                    <i
                      style={{
                        width: `${((c.visits + c.joins) / top) * 100}%`,
                      }}
                    />
                  </motion.button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="ad-none">
            No visitors yet. Their countries show here and light up on the
            globe.
          </p>
        )}
      </div>
    </motion.section>
  )
}

/* An address that copies itself when clicked, and says so. */
function Email({ address }: { address: string }) {
  const [said, setSaid] = useState("")
  const later = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(later.current), [])
  async function copy() {
    try {
      await navigator.clipboard.writeText(address)
      setSaid("Copied")
    } catch (error) {
      console.error("[Unfold] dashboard: copying an address", error)
      setSaid("Could not copy")
    }
    clearTimeout(later.current)
    later.current = setTimeout(() => setSaid(""), 1400)
  }
  return (
    <motion.button
      type="button"
      className="ad-email"
      onClick={copy}
      whileTap={{ scale: 0.97 }}
      data-copied={said === "Copied" || undefined}
      aria-label={`Copy ${address}`}
    >
      <span>
        {/* A long address breaks before the @, not in the middle of a word. */}
        {address.split("@")[0]}
        <wbr />@{address.split("@")[1]}
      </span>
      {said === "Copied" ? (
        <Check aria-hidden="true" />
      ) : (
        <Copy aria-hidden="true" />
      )}
      <AnimatePresence>
        {said && (
          <motion.b
            role="status"
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
          >
            {said}
          </motion.b>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

const ORDERS = ["Newest", "Oldest"] as const

function List({ data }: { data: Dashboard }) {
  const [order, setOrder] = useState<(typeof ORDERS)[number]>("Newest")
  const fade = useFade()
  const [find, setFind] = useState("")
  const word = find.trim().toLowerCase()
  const shown = [...data.people]
    .sort((a, b) => (order === "Newest" ? b.at - a.at : a.at - b.at))
    .filter(
      (p) => !word || `${p.email} ${p.country}`.toLowerCase().includes(word)
    )
  const last = Math.max(0, ...data.people.map((p) => p.seat), ...data.mine)
  const waiting = Array.from(
    { length: Math.max(0, Math.min(8 - shown.length, data.all - last)) },
    (_, i) => last + 1 + i
  )
  return (
    <motion.section
      variants={ARRIVE}
      className="ad-panel ad-full"
      aria-labelledby="ad-list"
    >
      <div className="ad-head">
        <h2 id="ad-list">
          {many(data.joined, "person", "people")} on the list
        </h2>
        <div className="ad-tools">
          <div className="ad-picks" role="group" aria-label="Order">
            {ORDERS.map((o) => (
              <motion.button
                key={o}
                type="button"
                aria-pressed={o === order}
                onClick={() => setOrder(o)}
                whileTap={{ scale: 0.94 }}
              >
                {o === order && (
                  <motion.i
                    layoutId="ad-order"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span>{o}</span>
              </motion.button>
            ))}
          </div>
          <input
            type="search"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find an email or country"
            aria-label="Find an email or country"
          />
          <a className="ad-fill" href="/admin/export">
            <Download aria-hidden="true" />
            Download
          </a>
        </div>
      </div>
      <div className="ad-table ad-fade" ref={fade}>
        <table>
          <thead>
            <tr>
              <th scope="col">Seat</th>
              <th scope="col">Email</th>
              <th scope="col">Country</th>
              <th scope="col">Joined</th>
              <th scope="col">Invited</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p, i) => (
              <motion.tr
                key={p.seat}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: Math.min(i, 14) * 0.025, ease: EASE }}
              >
                <td>
                  <span
                    className="ad-ticket"
                    data-early={p.seat <= data.first || undefined}
                  >
                    {p.seat}
                  </span>
                </td>
                <th scope="row">
                  <span className="ad-who">
                      <span className="ad-who-flag" title={p.country}>
                        <Flag code={p.code} />
                      </span>
                      <Email address={p.email} />
                    </span>
                </th>
                <td
                  data-tip={
                    p.guessed ? "Worked out from their time zone" : undefined
                  }
                >
                  <span className="ad-land">
                    <Flag code={p.code} />
                    {p.country}
                  </span>
                </td>
                <td>{when.format(p.at)}</td>
                <td>
                  <span
                    className="ad-invite"
                    data-sent={p.invited ? true : undefined}
                    data-tip={
                      p.invited
                        ? `Email sent ${when.format(p.invited)}`
                        : "No invite email sent yet"
                    }
                  >
                    {p.invited ? <Check aria-hidden="true" /> : null}
                    {p.invited ? "Sent" : "Not sent"}
                  </span>
                </td>
              </motion.tr>
            ))}
            {/* The seats still waiting, so an empty list shows what comes next. */}
            {!word &&
              waiting.map((seat, i) => (
                <tr key={seat} data-empty>
                  <td>
                    <span className="ad-ticket">{seat}</span>
                  </td>
                  <td colSpan={4}>
                    {i ? "Free" : "The next person to join sits here"}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {word && !shown.length && <p className="ad-none">No match.</p>}
    </motion.section>
  )
}

const VIEWS = [
  ["overview", "Overview"],
  ["audience", "Audience"],
  ["actions", "Actions"],
  ["waitlist", "Waitlist"],
] as const
type View = (typeof VIEWS)[number][0]

/* The view is kept in the address, so a reload stays where you were. */
const onHash = (f: () => void) => {
  addEventListener("hashchange", f)
  return () => removeEventListener("hashchange", f)
}
const hashView = () =>
  VIEWS.find(([id]) => `#${id}` === location.hash)?.[0] ?? "overview"

/* A notch hanging from the top, as on the homepage. Numbers change only when you reload. */
function Notch({
  data,
  view,
  onData,
}: {
  data: Dashboard
  view: View | null
  onData: (data: Dashboard) => void
}) {
  const mark = useFold()
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState("")
  const later = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(later.current), [])
  /* The only time the numbers are asked for again. */
  async function reload() {
    setBusy(true)
    setSaid("")
    try {
      const res = await fetch("/admin/data", { cache: "no-store" })
      if (res.status === 401) return location.replace("/admin-login")
      if (!res.ok) throw new Error(`answer ${res.status}`)
      onData(await res.json())
      setSaid("Updated")
    } catch (error) {
      console.error("[Unfold] dashboard: reloading", error)
      setSaid("Failed")
    } finally {
      setBusy(false)
    }
    clearTimeout(later.current)
    later.current = setTimeout(() => setSaid(""), 1600)
  }
  const state = busy ? "Loading" : said || "Reload"
  return (
    <header className="ad-notch">
      <a className="ad-name" href="#overview" {...mark.bind}>
        {/* The logo folds into the U while the numbers load. */}
        <Wordmark folded={mark.folded || busy} />
      </a>
      <nav aria-label="Views">
        {VIEWS.map(([id, name]) => (
          <motion.a
            key={id}
            href={`#${id}`}
            aria-current={id === view ? "page" : undefined}
            whileTap={{ scale: 0.94 }}
          >
            {id === view && (
              <motion.i
                layoutId="ad-tab"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
              />
            )}
            <span>{name}</span>
          </motion.a>
        ))}
      </nav>
      <div className="ad-acts">
        <Tooltip>
          <TooltipTrigger
            render={<motion.button whileTap={{ scale: 0.94 }} />}
            type="button"
            className="ad-reload"
            data-busy={busy || undefined}
            data-off={!data.counting || undefined}
            disabled={busy}
            closeOnClick={false}
            onClick={reload}
          >
            {said === "Updated" && !busy ? (
              <Check aria-hidden="true" />
            ) : (
              <RotateCw aria-hidden="true" />
            )}
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={state}
                initial={{ y: 12, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -12, opacity: 0 }}
                transition={{ duration: 0.2 }}
              >
                {state}
              </motion.span>
            </AnimatePresence>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={12}>
            {data.counting
              ? `Loaded at ${clock.format(data.now)}`
              : "Clicks cannot be read"}
          </TooltipContent>
        </Tooltip>
        <form action={signOut}>
          <Tooltip>
            <TooltipTrigger
              render={<motion.button whileTap={{ scale: 0.92 }} />}
              type="submit"
              className="ad-out"
              aria-label="Sign out"
            >
              <LogOut aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={12}>
              Sign out
            </TooltipContent>
          </Tooltip>
        </form>
      </div>
    </header>
  )
}

export function Board({ initial }: { initial: Dashboard }) {
  const [data, setData] = useState(initial)
  const view = useSyncExternalStore(onHash, hashView, () => null)
  useEffect(() => {
    scrollTo(0, 0)
  }, [view])

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delay={120}>
        <div className="ad">
          <Tip />
          <Notch data={data} view={view} onData={setData} />
          <AnimatePresence mode="wait">
            {view && <motion.main
              key={view}
              initial="away"
              animate="here"
              exit={{ opacity: 0, transition: { duration: 0.14 } }}
              variants={{
                away: {},
                here: { transition: { staggerChildren: 0.06 } },
              }}
            >
              <LayoutGroup id={view}>
                {view === "overview" && (
                  <>
                    <Top data={data} />
                    <Days data={data} />
                    <Feed data={data} className="ad-w4" />
                  </>
                )}
                {view === "audience" && (
                  <>
                    <Places data={data} />
                    <motion.section
                      variants={ARRIVE}
                      className="ad-panel ad-w4"
                      aria-labelledby="ad-from"
                    >
                      <div className="ad-head">
                        <h2 id="ad-from">Came from</h2>
                      </div>
                      <Rows
                        rows={data.from}
                        none="No visits yet. Add ?ref=name to a link you share to see it here."
                      />
                    </motion.section>
                    <motion.section
                      variants={ARRIVE}
                      className="ad-panel ad-w4"
                      aria-labelledby="ad-on"
                    >
                      <div className="ad-head">
                        <h2 id="ad-on">Device</h2>
                      </div>
                      <Rows rows={data.device} none="No visits yet." />
                    </motion.section>
                    <Hours data={data} />
                  </>
                )}
                {view === "actions" && (
                  <>
                    <Path data={data} />
                    <motion.section
                      variants={ARRIVE}
                      className="ad-panel ad-w8"
                      aria-labelledby="ad-clicked"
                    >
                      <div className="ad-head">
                        <h2 id="ad-clicked">What they clicked</h2>
                        <p>{many(data.clicks, "click")} in all</p>
                      </div>
                      <Rows
                        rows={data.buttons.map((b) => ({
                          name: b.name,
                          n: b.n,
                          note: many(b.people, "person", "people"),
                        }))}
                        none="Nothing clicked yet."
                      />
                    </motion.section>
                    <Feed data={data} className="ad-w4" />
                  </>
                )}
                {view === "waitlist" && <List data={data} />}
              </LayoutGroup>
            </motion.main>}
          </AnimatePresence>
          <p className="ad-note">
            Only visitors to the live site are counted, never you.
          </p>
        </div>
      </TooltipProvider>
    </MotionConfig>
  )
}
