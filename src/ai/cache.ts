/**
 * Answers to free questions put to a service (credit left, its voices, a voice's name), kept in memory only,
 * so a reload of the app asks again. Every browser has its own, so many people never ask together. An answer
 * that has gone old is asked for again by itself at the next look, one question at a time for each service.
 */
const kept = new Map<string, { at: number; answer: Promise<unknown> }>();
const lines = new Map<string, Promise<unknown>>();

/** The answer to `question`: the one kept while it is younger than `lasts`, or else a new one. */
export function cached<T>(service: string, question: string, lasts: number, ask: () => Promise<T>): Promise<T> {
  const name = `${service} ${question}`, held = kept.get(name);
  if (held && Date.now() - held.at < lasts) return held.answer as Promise<T>;
  const answer = (lines.get(service) ?? Promise.resolve()).then(ask);
  lines.set(service, answer.catch(() => {}));
  // While it is on its way it counts as new, so it is not asked twice.
  const entry = { at: Infinity, answer };
  kept.set(name, entry);
  // A refusal is not worth keeping.
  answer.then(() => { entry.at = Date.now(); }, () => { if (kept.get(name) === entry) kept.delete(name); });
  return answer;
}

/** Drops what was known, so the next look asks. */
export function forget(service: string, question: string) {
  for (const name of kept.keys()) if (name.startsWith(`${service} ${question}`)) kept.delete(name);
}
