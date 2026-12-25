import { useRef, useState, type CSSProperties } from 'react';
import { FaceArt } from '../../persona/Avatar';
import { Pause } from '../common';
import { useClock } from '../useClock';
import './teacher.css';

/** Made-up teachers. `habits` are how they open, check in and close; stars mark them in the captions. */
const TEACHERS = [
  { name: 'Maya', pick: 0, habits: ['So', 'right?', 'and that is it'], captions: [
    '*so* today we look at caching *right?* now think about your own desk *so* the things you use all day',
    'you do not walk to the cupboard every time *right?* *so* keep it close *and that is it* next one',
    '*so* first ask one question do we already have it *right?* if yes send it back *and that is it*'] },
  { name: 'Arun', pick: 1, habits: ['Okay', 'think about it', 'simple'], captions: [
    '*okay* caching is just remembering *think about it* you asked once why ask again *simple*',
    '*okay* the database is slow and far away *think about it* memory is right here *simple*',
    'keep the answer next to you *simple* *okay* what if it changes *think about it*'] },
  { name: 'Leo', pick: 2, habits: ['Now watch', 'yeah?', 'boom'], captions: [
    '*now watch* the request comes in *yeah?* it peeks in the cache and *boom* it is there',
    '*now watch* not there *yeah?* fine go to the database bring it home *boom* saved',
    'second time round *boom* no waiting *yeah?* *now watch* it again from the top'] },
];
const PLAIN = 'The app looks in the cache before it asks the database.';
const EACH = 7;

/** Text with the starred words lit. */
const lit = (text: string) => text.split('*').map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));

/** The same point, said with whichever habits are switched on. */
function answer(habits: string[], on: boolean[]) {
  const [open, check, close] = habits.map((h, i) => (on[i] ? h : ''));
  const first = open ? `*${open},* first we look in the cache` : 'First we look in the cache';
  const asked = check && (check.endsWith('?') ? check : `${check}.`);
  return `${first}${asked ? `, *${asked}*` : '.'} If it is there, send it${close ? `, *${close}.*` : '.'}`;
}

/** Starred runs may be several words long; each word comes out knowing whether it is a habit. */
const words = (text: string) => text.split('*').flatMap((part, i) => part.split(' ').filter(Boolean).map((w) => ({ w, lit: i % 2 === 1 })));

export function Teacher() {
  const [who, setWho] = useState(-1);
  const [on, setOn] = useState([true, true, true]);
  /** Once someone has chosen, it stops changing by itself. */
  const [mine, setMine] = useState(false);
  const box = useRef<HTMLElement>(null), touched = useRef(false);
  const clock = useClock((t) => {
    if (!touched.current) setWho(clock.moves ? (Math.floor(t / EACH) % (TEACHERS.length + 1)) - 1 : 0);
  }, EACH * (TEACHERS.length + 1), box);
  const take = () => { touched.current = true; setMine(true); };
  const choose = (i: number) => { take(); setOn([true, true, true]); setWho((w) => (w === i && mine ? -1 : i)); };
  const toggle = (i: number) => { take(); setOn((o) => o.map((v, j) => (j === i ? !v : v))); };
  const theirs = who >= 0, now = TEACHERS[Math.max(0, who)];
  const said = theirs ? words(answer(now.habits, on)) : words(PLAIN);

  return (
    <section id="creases" className="h-screen h-teacher" ref={box} data-theirs={theirs} data-still={clock.paused || undefined}>
      <h2>Creases</h2>
      <p className="h-sub"><b>Explain it like your teacher.</b> From their YouTube lessons, how they talk, never their voice.</p>

      <div className="h-river">
        <div className="h-rows" aria-hidden="true" key={who}>
          {now.captions.map((line, i) => (
            <div key={i} className="h-row" style={{ '--speed': `${46 + i * 9}s` } as CSSProperties}>
              <p>{lit(line)}</p><p>{lit(line)}</p>
            </div>
          ))}
        </div>
        <div className="h-who">
          <span className="h-halo" key={who}><FaceArt name="teacher" face={{ style: 'bauhaus', pick: now.pick }} size={150} live interactive /></span>
          {now.habits.map((h, i) => (
            <button type="button" key={h} className="h-habit" style={{ '--i': i } as CSSProperties} aria-pressed={on[i]} disabled={!theirs} onClick={() => toggle(i)}>{h}</button>
          ))}
        </div>
      </div>

      <p className="h-answer" aria-live={mine ? 'polite' : 'off'}>
        {said.map(({ w, lit }, i) => <span key={`${who}-${w}-${i}`} style={{ animationDelay: `${i * 45}ms` }} data-lit={lit || undefined}>{w} </span>)}
      </p>
      <div className="h-switch" role="group" aria-label="Who explains it">
        {TEACHERS.map((t, i) => (
          <button type="button" key={t.name} aria-pressed={who === i} onClick={() => choose(i)}>
            <FaceArt name="teacher" face={{ style: 'bauhaus', pick: t.pick }} size={34} />{t.name}
          </button>
        ))}
      </div>
      <div className="h-teacher-foot"><span>Made-up teachers.<span className="h-how"> Tap one again for none, or tap a habit to drop it.</span></span><Pause {...clock} /></div>
    </section>
  );
}
