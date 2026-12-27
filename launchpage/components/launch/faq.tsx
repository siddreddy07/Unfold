"use client"

import { BlocksAvatar } from "@winkfold/avatars/blocks"
import { useState } from "react"
import { FIRST } from "@/lib/places"
import "./bottom.css"

const QUESTIONS = [
  ["What is Unfold?", "A whiteboard for desktop browsers. Draw with a mouse, your hand or your voice, then have the drawing explained."],
  ["When does it open?", `No date yet. The first ${FIRST} on the waitlist get an email when it does.`],
  ["What does voice need?", "Your own AI key, or OpenCode on your computer, and the internet."],
  ["What are Creases?", "Teaching styles learned from the captions of YouTube videos, so an explanation sounds like a teacher you like. It copies the words, not the voice."],
  ["Is my work private?", "Boards stay in your browser. AI and voice features send text to the services you choose."],
  ["Will it run on a phone?", "No. Unfold is made for a desktop browser. This page works anywhere."],
]
const FACES = ["Maria Mitchell", "Grace Hopper", "Alan Turing"]
const SPINES = ["Unfold?", "When?", "Voice", "Creases", "Private?", "Phones?"]

/* The mark's fold, six leaves wide: pick one and it flattens out, the rest stay creased. */
export function Faq() {
  const [at, setAt] = useState(0)
  return (
    <section className="fq" id="questions">
      <h2>Before it opens.</h2>
      <ul className="fq-fold">
        {QUESTIONS.map(([q, a], i) => (
          <li key={q} className="fq-leaf" data-open={at === i}>
            <h3>
              <button type="button" id={`fq-q${i}`} aria-expanded={at === i} aria-controls={`fq-a${i}`} aria-label={q} onClick={(e) => {
                  const button = e.currentTarget
                  setAt(i)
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
                  {q === "What are Creases?" && (
                    <div className="fq-faces">
                      {FACES.map((n) => (
                        <BlocksAvatar key={n} name={n} size={52} interactive />
                      ))}
                      <a href="https://winkfold.akoder.xyz" target="_blank" rel="noreferrer">
                        Faces by Winkfold, made by adityakodez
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
