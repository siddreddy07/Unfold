import type { Metadata, Viewport } from "next"
import { Bricolage_Grotesque, Patrick_Hand } from "next/font/google"

import "./globals.css"
import { cn } from "@/lib/utils"

const sans = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-sans", axes: ["opsz"] })
const hand = Patrick_Hand({ subsets: ["latin"], weight: "400", variable: "--font-hand" })

const TITLE = "Unfold: a whiteboard that draws what you say"
const ABOUT = "Say it and watch it draw, then hear it explained. A whiteboard for your computer. The first 100 on the waitlist get an email when it opens."

/* The share card is app/opengraph-image.jpg; Next adds its tags by itself. */
export const metadata: Metadata = {
  metadataBase: new URL("https://unfold-launch.vercel.app"),
  title: TITLE,
  description: ABOUT,
  applicationName: "Unfold",
  keywords: ["whiteboard", "voice to diagram", "AI whiteboard", "diagram explainer", "waitlist"],
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", siteName: "Unfold", locale: "en_US", title: TITLE, description: ABOUT },
  twitter: { card: "summary_large_image", title: TITLE, description: ABOUT },
}

export const viewport: Viewport = { themeColor: "#05081a", colorScheme: "dark" }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={cn("dark font-sans antialiased", sans.variable, hand.variable)} suppressHydrationWarning>
      <body>
        {/* Before the first paint: has this browser joined already? */}
        <script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("unfold:waitlist"))document.documentElement.dataset.kept=""}catch(e){}' }} />
        {children}
      </body>
    </html>
  )
}
