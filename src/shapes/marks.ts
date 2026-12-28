/** Stretches of a text that are bold or underlined: [from, to) in characters, sorted and never touching. */
export type Range = [number, number];

const tidy = (ranges: Range[]): Range[] => {
  const out: Range[] = [];
  for (const [a, b] of [...ranges].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
};

export const covers = (ranges: Range[] | undefined, a: number, b: number) => !!ranges?.some(([x, y]) => x <= a && y >= b);

/** Marks the stretch, or takes the mark off if all of it already has it. */
export function toggle(ranges: Range[] | undefined, a: number, b: number): Range[] | undefined {
  const now = ranges ?? [];
  const next = covers(now, a, b)
    ? now.flatMap(([x, y]): Range[] => [[x, Math.min(y, a)], [Math.max(x, b), y]])
    : [...now, [a, b] as Range];
  const out = tidy(next);
  return out.length ? out : undefined;
}

/** Keeps marks on the same letters after the text is typed in, cut or replaced. */
export function follow(ranges: Range[] | undefined, before: string, after: string): Range[] | undefined {
  if (!ranges || before === after) return ranges;
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  const cut = before.length - tail, grown = after.length - before.length;
  // Typed just before a marked stretch, letters stay plain; typed inside it or at its end, they join it.
  const move = (at: number) => (at < head ? at : at >= cut ? at + grown : head);
  const out = tidy(ranges.map(([a, b]): Range => [move(a), move(b)]));
  return out.length ? out : undefined;
}

/** The text cut wherever bold or underline starts or stops. */
export function runs(text: string, bold?: Range[], underline?: Range[]) {
  const cuts = [...new Set([0, text.length, ...[...(bold ?? []), ...(underline ?? [])].flat()])].filter((n) => n <= text.length).sort((a, b) => a - b);
  return cuts.slice(0, -1).map((a, i) => ({ text: text.slice(a, cuts[i + 1]), bold: covers(bold, a, cuts[i + 1]), underline: covers(underline, a, cuts[i + 1]) }));
}
