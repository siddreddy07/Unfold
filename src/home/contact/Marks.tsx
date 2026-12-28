import type { Kind } from './send';

/** What the board draws round a note, one mark at a time. `ink` is white, `blue` the one accent. */
const MARKS: Record<Kind, { word: string; ink: string; blue: string }[]> = {
  feature: [
    { word: 'what if', ink: 'M60 28c10 0 14 7 13 13s-6 11-13 11-13-5-13-12 5-12 15-12', blue: 'M60 16V6M82 24l8-8M38 24l-8-8M88 41h10M32 41H22' },
    { word: 'and then', ink: 'M18 56C32 16 74 8 98 36', blue: 'M84 36l15 2 1-16' },
    { word: 'something new', ink: 'M34 14q28-4 54 1 3 22-1 46-28 4-54-1-3-24 1-46', blue: 'M60 26v23M48 38h25' },
  ],
  testimonial: [
    { word: 'in your words', ink: 'M36 64l6-18 36-32q10 2 12 13L53 58l-17 6', blue: 'M70 22q9 3 11 12M42 46q9 3 11 12' },
    { word: 'thank you', ink: 'M60 62C36 48 26 36 30 24c5-12 24-12 30 3 6-15 25-15 30-3 4 12-7 25-30 38', blue: 'M38 70q22 6 46-1' },
    { word: 'nice one', ink: 'M60 8l8 20 22 2-17 14 6 22-19-12-19 12 6-22-17-14 22-2 9-21', blue: 'M20 16l8 7M100 16l-8 7M60 70v8' },
  ],
  help: [
    { word: 'stuck?', ink: 'M44 26c1-20 34-22 34-3 0 14-19 13-19 28', blue: 'M59 65v2' },
    { word: 'right here', ink: 'M84 20C58 2 18 16 24 42s56 34 70 8C102 34 88 18 66 16', blue: 'M50 40l20 1M60 30v21' },
    { word: 'what happened', ink: 'M14 58c10-30 26 10 40-14s26 6 46-24', blue: 'M84 20h17l-2 17' },
  ],
};

export function Marks({ kind, level }: { kind: Kind; level: number }) {
  return (
    <div className="ct-marks" aria-hidden="true">
      {MARKS[kind].map((m, i) => (
        <span key={i} className="ct-slot">
          <span className="ct-mark" data-lit={i < level || undefined}>
            <svg viewBox="0 0 120 80"><path d={m.ink} /><path className="ct-blue" d={m.blue} /></svg>
            <em>{m.word}</em>
            {/* The arrow that joins it to the note, where there is room beside it. */}
            <svg className="ct-join" viewBox="0 0 56 24"><path d={i === 1 ? 'M54 14Q30 6 4 12M13 5L4 12l10 5' : 'M2 14Q26 6 52 12M43 5l9 7-10 5'} /></svg>
          </span>
        </span>
      ))}
    </div>
  );
}
