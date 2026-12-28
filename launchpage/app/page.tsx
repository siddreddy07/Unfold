import { Faq } from "@/components/launch/faq"
import { Footer } from "@/components/launch/footer"
import { Land } from "@/components/launch/land"
import { Logo } from "@/components/launch/logo"
import { Nav } from "@/components/launch/nav"
import { Stage } from "@/components/launch/stage"
import { Track } from "@/components/launch/track"
import { APP } from "@/lib/app"

export default function Page() {
  return (
    <>
      <Track />
      <Land />
      <Nav />
      {/* Always within reach. */}
      <div className="dock">
        <a className="go" href={APP}>
          <Logo className="go-mark" />
          Open Unfold
        </a>
      </div>
      <Stage />
      <Faq />
      <Footer />
    </>
  )
}
