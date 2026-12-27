"use client"

import { BauhausAvatar } from "@winkfold/avatars/bauhaus"
import { BlocksAvatar } from "@winkfold/avatars/blocks"
import { useState } from "react"
import { FIRST } from "@/lib/places"
import { Logo } from "./logo"
import { Marks } from "./marks"
import "./bottom.css"

const QUESTIONS = [
  ["What is Unfold?", "A whiteboard for desktop browsers. Draw with your mouse, your voice or your hand on a webcam, then have the drawing explained."],
  ["When does it open?", `No date yet. The first ${FIRST} on the waitlist get an email when it does.`],
  ["Which AI does it use?", "Whichever you choose, with your own account. You need the internet."],
  ["What are Creases?", "Teaching styles learned from the captions of YouTube videos, so an explanation sounds like a teacher you like. It copies the words, not the voice."],
  ["Is my work private?", "Boards and keys stay in your browser. AI and voice services get the text they need, and your browser’s speech recognition may send what you say online."],
  ["Will it run on a phone?", "No. Unfold is made for a desktop browser. This page works anywhere."],
]
/* Same as the list's query in bottom.css. */
const LIST = "(max-width: 1100px), (pointer: coarse)"
const SPINES = ["Unfold?", "When?", "Which AI?", "Creases", "Private?", "Phones?"]

/* Three faces under the Creases answer; the names only choose the faces. */
const FACES = [
  [BlocksAvatar, "Ada Lovelace", "sunny"],
  [BauhausAvatar, "Maria Mitchell", undefined],
  [BlocksAvatar, "Grace Hopper", "candy"],
] as const

/* The mark's fold, six leaves wide: pick one and it flattens out, the rest stay creased. */
export function Faq() {
  const [at, setAt] = useState(0)
  return (
    <section className="fq" id="questions">
      <h2>Before it opens.</h2>
      <ul className="fq-fold">
        {QUESTIONS.map(([q, a], i) => (
          <li key={q} className="fq-leaf" data-open={at === i}>
            <Logo className="fq-mark" />
            <h3>
              <button type="button" id={`fq-q${i}`} aria-expanded={at === i} aria-controls={`fq-a${i}`} aria-label={q} onClick={(e) => {
                  const button = e.currentTarget
                  /* In the short list a second tap folds the answer away; the concertina always has one leaf flat. */
                  setAt(at === i && matchMedia(LIST).matches ? -1 : i)
                  /* Stacked, the answer above closes and pulls the page up: keep the question in view. */
                  requestAnimationFrame(() => {
                    const { top } = button.getBoundingClientRect()
                    if (top < 80) scrollBy(0, top - 90)
                  })
                }}>
                <span className="fq-spine" aria-hidden="true">
                  {SPINES[i]}
                </span>
                <span className="fq-q" aria-hidden="true">
                  {q}
                </span>
              </button>
            </h3>
            <div className="fq-body" id={`fq-a${i}`} role="region" aria-labelledby={`fq-q${i}`} inert={at !== i}>
              <div>
                <div className="fq-answer">
                  <p>{a}</p>
                  {SPINES[i] === "Which AI?" && (
                    <>
                      <Marks label="Draws and scripts" names={["Claude", "OpenAI", "Gemini", "Groq", "OpenRouter", "OpenCode"]} />
                      <Marks label="Reads it aloud" names={["ElevenLabs", "Deepgram"]} />
                    </>
                  )}
                  {SPINES[i] === "Creases" && (
                    <div className="fq-faces">
                      {FACES.map(([Face, name, colors]) => (
                        <Face key={name} name={name} colors={colors} size={56} interactive />
                      ))}
                      <a className="fq-by" href="https://winkfold.dev/" target="_blank" rel="noreferrer">
                        Faces by winkfold.dev
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
