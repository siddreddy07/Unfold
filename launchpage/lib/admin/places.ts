/* Country names, spots on the globe, and a country for a time zone (for entries saved before countries were). */
import spots from "./centroids.json"

const names = new Intl.DisplayNames(["en"], { type: "region" })
export const countryName = (code: string) => (code === "??" ? "Unknown" : (names.of(code) ?? code))
export const spot = (code: string) => (spots as unknown as Record<string, [number, number]>)[code] ?? null

/* Old and new names of a zone (Calcutta, Kolkata) come out the same. */
const plain = (zone: string) => {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone
  } catch {
    return zone
  }
}

let zones: Map<string, string> | null = null
export function countryOfZone(zone: string) {
  if (!zones) {
    zones = new Map()
    for (const code of Object.keys(spots)) {
      const region = new Intl.Locale(`und-${code}`) as Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] }
      for (const z of region.getTimeZones?.() ?? region.timeZones ?? []) if (!zones.has(plain(z))) zones.set(plain(z), code)
    }
  }
  return zones.get(plain(zone)) ?? "??"
}
