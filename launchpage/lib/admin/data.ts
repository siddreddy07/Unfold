/* Everything the dashboard shows, with your own entries already left out. Server only. */
import { SubscriberModel } from "@/models/subscriber"
import { connect } from "../db"
import { CLICKS, STEPS, type Click, type Event } from "../events"
import { ALL, FIRST } from "../places"
import { stats, ZONE } from "../stats"
import { isOwner } from "./owner"
import { countryName, countryOfZone, spot } from "./places"

export type Person = { seat: number; email: string; code: string; country: string; guessed: boolean; at: number; invited: number | null }

export async function people() {
  await connect()
  const all = await SubscriberModel.find({}, { _id: 0, email: 1, seat: 1, timezone: 1, country: 1, createdAt: 1, invitedAt: 1 })
    .sort({ seat: 1 })
    .lean<{ email: string; seat: number; timezone: string; country?: string; createdAt: Date; invitedAt?: Date }[]>()
  const list: Person[] = []
  const mine: number[] = []
  for (const s of all) {
    if (isOwner(s.email)) mine.push(s.seat)
    else list.push({ seat: s.seat, email: s.email, code: s.country ?? countryOfZone(s.timezone), country: countryName(s.country ?? countryOfZone(s.timezone)), guessed: !s.country, at: +s.createdAt, invited: s.invitedAt ? +s.invitedAt : null })
  }
  const codes = all.filter((s) => !isOwner(s.email)).map((s) => s.country ?? countryOfZone(s.timezone))
  return { list, mine, codes }
}

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0)
const date = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(at)

const top = (counts: Map<string, number>) => [...counts].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n)

export async function dashboard() {
  const [{ list, mine, codes }, counted] = await Promise.all([
    people(),
    stats().catch((error) => {
      console.error("[Unfold] dashboard: reading the counts", error instanceof Error ? error.message : error)
      return null
    }),
  ])
  const { hits, recent } = counted ?? { hits: [], recent: [] }
  const now = Date.now()
  const today = date(now)

  const add = <K>(map: Map<K, number>, key: K, n: number) => map.set(key, (map.get(key) ?? 0) + n)
  const total = new Map<string, number>()
  const who = new Map<string, Set<string>>()
  const onDay = new Map<string, number>()
  const froms = new Map<string, number>()
  const devices = new Map<string, number>()
  const hours = Array<number>(24).fill(0)
  const byCode = new Map<string, { visits: number; clicks: number; joins: number }>()
  const at = (code: string) => byCode.get(code) ?? byCode.set(code, { visits: 0, clicks: 0, joins: 0 }).get(code)!
  for (const hit of hits) {
    add(total, hit.event, hit.n)
    add(onDay, `${hit.day}|${hit.event}`, hit.n)
    ;(who.get(hit.event) ?? who.set(hit.event, new Set()).get(hit.event)!).add(hit.person)
    if (hit.event === "visit") {
      at(hit.country).visits += hit.n
      add(froms, hit.from, hit.n)
      add(devices, hit.phone ? "Phone or tablet" : "Computer", hit.n)
      hours[hit.hour] += hit.n
    } else if (hit.event in CLICKS) at(hit.country).clicks += hit.n
  }
  const n = (event: string) => total.get(event) ?? 0
  const unique = (event: string) => who.get(event)?.size ?? 0

  for (const code of codes) at(code).joins++
  const countries = [...byCode]
    .map(([code, c]) => ({ code, name: countryName(code), spot: spot(code), ...c }))
    .sort((a, b) => b.joins - a.joins || b.visits - a.visits || b.clicks - a.clicks)

  const joinedOn = new Map<string, number>()
  for (const p of list) joinedOn.set(date(p.at), (joinedOn.get(date(p.at)) ?? 0) + 1)
  const days = Array.from({ length: 30 }, (_, i) => {
    const when = now - (29 - i) * 86_400_000
    const d = date(when)
    return {
      label: new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, day: "numeric", month: "short" }).format(when),
      visits: onDay.get(`${d}|visit`) ?? 0,
      clicks: sum(Object.keys(CLICKS).map((c) => onDay.get(`${d}|${c}`) ?? 0)),
      joins: joinedOn.get(d) ?? 0,
    }
  })

  return {
    counting: !!counted,
    now,
    first: FIRST,
    all: ALL,
    joined: list.length,
    joinedToday: joinedOn.get(today) ?? 0,
    mine,
    people: list,
    visitors: unique("visit"),
    visits: n("visit"),
    clicks: sum(Object.keys(CLICKS).map(n)),
    refused: n("refused"),
    buttons: (Object.keys(CLICKS) as Click[]).map((c) => ({ name: CLICKS[c], n: n(c), people: unique(c) })).sort((a, b) => b.n - a.n),
    /* The last step is the list itself, from MongoDB; the ones before are from Redis. */
    path: (Object.keys(STEPS) as (keyof typeof STEPS)[]).map((step) => ({ name: STEPS[step], n: step === "joined" ? list.length : unique(step) })),
    countries,
    days,
    from: top(froms).slice(0, 8),
    device: top(devices),
    hours,
    /* Joins come from the list, everything else from Redis, newest first. */
    recent: [
      ...list.map((p) => ({ at: p.at, event: "joined" as Event, code: p.code, country: p.country, phone: null as boolean | null })),
      ...recent.filter((r) => r.event !== "joined").map((r) => ({ ...r, code: r.country, country: countryName(r.country), phone: r.phone as boolean | null })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, 30),
  }
}

export type Dashboard = Awaited<ReturnType<typeof dashboard>>
