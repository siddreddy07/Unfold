/* The dashboard's numbers, asked for only when you press Reload. */
import { signedIn } from "@/lib/admin/auth"
import { dashboard } from "@/lib/admin/data"
import { ignore, visitor } from "@/lib/stats"

export const dynamic = "force-dynamic"
const never = { "cache-control": "no-store" }

export async function GET(request: Request) {
  if (!(await signedIn()))
    return Response.json(
      { error: "Sign in first." },
      { status: 401, headers: never }
    )
  try {
    await ignore(visitor(request.headers).ip)
    return Response.json(await dashboard(), { headers: never })
  } catch (error) {
    console.error(
      "[Unfold] dashboard: reloading",
      error instanceof Error
        ? `${error.name}: ${error.message}`.replace(
            /mongodb(\+srv)?:\/\/\S+/g,
            "<url>"
          )
        : error
    )
    return Response.json(
      { error: "Could not load." },
      { status: 500, headers: never }
    )
  }
}
