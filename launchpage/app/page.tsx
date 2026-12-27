import { Faq } from "@/components/launch/faq"
import { Footer } from "@/components/launch/footer"
import { Land } from "@/components/launch/land"
import { Nav } from "@/components/launch/nav"
import { Stage } from "@/components/launch/stage"
import { Subscribe } from "@/components/launch/subscribe"
import { Track } from "@/components/launch/track"

export default function Page() {
  return (
    <>
      <Track />
      <Land />
      <Nav />
      {/* Always within reach. */}
      <div className="dock">
        <Subscribe id="email" />
      </div>
      <Stage />
      <Faq />
      <Footer />
    </>
  )
}
