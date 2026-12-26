import type { Metadata, Viewport } from "next"
import { Bricolage_Grotesque, Patrick_Hand } from "next/font/google"

import "./globals.css"
import { cn } from "@/lib/utils"

const sans = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-sans", axes: ["opsz"] })
const hand = Patrick_Hand({ subsets: ["latin"], weight: "400", variable: "--font-hand" })

export const metadata: Metadata = {
  title: "Unfold: join the waitlist",
  description: "A whiteboard for your computer that draws what you say, then explains it. Join the waitlist.",
  openGraph: { title: "Unfold", description: "Say it. Watch it unfold.", type: "website" },
}

export const viewport: Viewport = { themeColor: "#05081a", colorScheme: "dark" }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={cn("dark font-sans antialiased", sans.variable, hand.variable)}>
      <body>{children}</body>
    </html>
  )
}
