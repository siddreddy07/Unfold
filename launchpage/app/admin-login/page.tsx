/* The way in. Nothing on the site links here. */
import type { Metadata } from "next"
import { redirect } from "next/navigation"
import { signedIn } from "@/lib/admin/auth"
import { SignIn } from "./sign-in"
import "../admin/admin.css"

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, alternates: { canonical: null } }
export const dynamic = "force-dynamic"

export default async function AdminLogin() {
  if (await signedIn()) redirect("/admin")
  return <SignIn />
}
