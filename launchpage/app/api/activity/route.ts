import { activity } from "@/lib/activity"

/* Read by the light in the footer. Shared for a few seconds, so many visitors cost one look at Redis. */
export const dynamic = "force-dynamic"

export async function GET() {
  try {
    return Response.json(await activity(), { headers: { "cache-control": "public, s-maxage=15, stale-while-revalidate=30" } })
  } catch (error) {
    console.error("[Unfold] launch page: reading the sign-up count", error instanceof Error ? error.message : error)
    return Response.json(null, { status: 503 })
  }
}
