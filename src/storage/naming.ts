export const cleanName = (raw: string): string => raw.replace(/\s+/g, ' ').trim().slice(0, 80);

export function nextDefaultName(existing: string[]): string {
  const taken = new Set(existing);
  if (!taken.has('Untitled board')) return 'Untitled board';
  let n = 2;
  while (taken.has(`Untitled board ${n}`)) n++;
  return `Untitled board ${n}`;
}

/** Library labels: duplicates get (2), (3), oldest keeps the plain name. */
export function displayNames(boards: { id: string; name: string; createdAt: number }[]): Map<string, string> {
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  for (const b of [...boards].sort((a, z) => a.createdAt - z.createdAt)) {
    const n = (seen.get(b.name) ?? 0) + 1;
    seen.set(b.name, n);
    out.set(b.id, n === 1 ? b.name : `${b.name} (${n})`);
  }
  return out;
}

export const safeFileName = (name: string) => name.replace(/[/\\:*?"<>|]/g, '-') || 'board';
