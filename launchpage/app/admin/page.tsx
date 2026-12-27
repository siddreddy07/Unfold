import type { Metadata } from "next"
import { signedIn } from "@/lib/admin/auth"
import { dashboard } from "@/lib/admin/data"
import { ignore, visitor } from "@/lib/stats"
import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { Board } from "./board"
import "./admin.css"

export const metadata: Metadata = { title: "Unfold dashboard", robots: { index: false, follow: false }, alternates: { canonical: null } }
export const dynamic = "force-dynamic"

export default async function Admin() {
  if (!(await signedIn())) redirect("/admin-login")
  /* Your address changes now and then: each look leaves the present one out as well. */
  await ignore(visitor(await headers()).ip).catch((error) => console.error("[Unfold] dashboard: leaving your connection out", error instanceof Error ? error.message : error))
  const data = await dashboard().catch((error) => {
    console.error("[Unfold] dashboard: reading the waitlist", error instanceof Error ? `${error.name}: ${error.message}`.replace(/mongodb(\+srv)?:\/\/\S+/g, "<url>") : error)
    return null
  })
  if (data) return <Board initial={data} />
  return (
    <main className="ad-gate">
      <p role="alert">The waitlist could not be read. Reload to try again.</p>
    </main>
  )
}
