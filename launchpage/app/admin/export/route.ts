import { signedIn } from "@/lib/admin/auth"
import { people } from "@/lib/admin/data"

export const dynamic = "force-dynamic"

/* A spreadsheet would run a cell that starts like a formula. */
const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`

export async function GET() {
  if (!(await signedIn())) return new Response("Sign in first.", { status: 401 })
  const { list } = await people()
  const rows = [["seat", "email", "country", "joined", "invited"], ...list.map((p) => [p.seat, p.email, p.country, new Date(p.at).toISOString(), p.invited ? new Date(p.invited).toISOString() : "no"])]
  return new Response(rows.map((r) => r.map(cell).join(",")).join("\r\n"), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="unfold-waitlist.csv"', "cache-control": "no-store" },
  })
}
