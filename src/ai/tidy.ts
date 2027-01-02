/**
 * Puts a model's reply into the one-thing-per-line form the drawing reader takes. Free and small models
 * write the same meaning other ways, and a line the reader cannot read is a box or an arrow that is lost.
 */
const SHAPE = String.raw`(?:\[[^\]]*\]|\([^)]*\)|\{[^}]*\})`;
const ID = String.raw`[A-Za-z_]\w*`;
/** A name of several words becomes one id. */
const WORD = String.raw`[\w'’]+`;
const idOf = (name: string) => name.replace(/ /g, '_').replace(/['’?]/g, '');

/** Some models send their thinking with the answer. It is full of half-made lines, never to be drawn. */
export const answer = (reply: string) => reply.replace(/^[\s\S]*<\/think>/, '').replace(/<think>[\s\S]*$/, '');

/** `-a` or `-a>b`. */
export const DELETE = /^-\s*[A-Za-z_]\w*(?:\s*-*>\s*[A-Za-z_]\w*)?;?$/;

/**
 * Takes off what models wrap lines in: bullets, numbers, bold, code marks. `-a` still deletes: a dash
 * and a space is a bullet only before a shape, or in a reply that bullets its shapes.
 */
function clean(said: string): string[] {
  const reply = answer(said);
  const bulleted = /^\s*-\s+[A-Za-z_]\w*\s*[[({]/m.test(reply);
  return reply.split('\n').map((raw) => {
    let line = raw.trim();
    if (line.startsWith('```')) return '';
    line = line.replace(/^(?:[*•+]|\d+[.)])\s+/, '');
    if (bulleted) line = line.replace(/^-\s+/, '');
    return line.replace(/^(\*\*|`)(.*)\1$/, '$2').trim();
  });
}

/** `a[Label] box: what it is`, a name of several words before a shape, and several things on one line. */
function separate(line: string): string[] {
  if (line.startsWith('=') || DELETE.test(line)) return [line];
  const text = line
    .replace(/\s+(?:box|oval|diamond)\s*:.*$/i, '')
    .replace(new RegExp(`(^|>)\\s*([A-Za-z_]${WORD}(?: ${WORD})+)(?=\\s*${SHAPE})`, 'g'), (_, before, name) => before + idOf(name))
    // A shape with no name after an arrow, as in `b>(Ends)`, is given one.
    .replace(new RegExp(`(>\\s*)(${SHAPE})`, 'g'), (_, arrow: string, shape: string) => `${arrow}x_${shape.slice(1, -1).trim().replace(/\W+/g, '_')}${shape}`)
    // Two shapes for one name: the later one is meant.
    .replace(new RegExp(`(\\w)\\s*${SHAPE}\\s*(?=${SHAPE})`, 'g'), '$1');
  if (new RegExp(`^(?:${ID}\\s*${SHAPE}[\\s,;]*){2,}$`).test(text)) return text.match(new RegExp(`${ID}\\s*${SHAPE}`, 'g'))!;
  const words = text.split(/\s+/);
  if (words.length > 1 && words.every((w) => new RegExp(`^${ID}(?:-*>${ID})+[,;]?$`).test(w))) return words.map((w) => w.replace(/[,;]$/, ''));
  return [text];
}

/**
 * One name used for several shapes: each would replace the one before, leaving only the last. They are
 * told apart here, and a bare name later means the newest. A name already on the board is a rename.
 */
function apart(lines: string[], board: Map<string, string>): string[] {
  const made = new Map<string, Map<string, string>>(), now = new Map<string, string>();
  const rename = (id: string, shape: string) => {
    const words = shape.slice(1, -1).trim().toLowerCase().replace(/\?$/, '');
    const own = made.get(id) ?? made.set(id, new Map()).get(id)!;
    if (!own.has(words)) own.set(words, own.size ? `${id}_${own.size + 1}` : id);
    now.set(id, own.get(words)!);
    return own.get(words)!;
  };
  return lines.map((line) => {
    if (line.startsWith('=') || DELETE.test(line)) return line;
    // One id given to many shapes points at none of them: a name written after it is what is meant.
    const meantByName = line.replace(new RegExp(`(?<=^|>\\s*)(${ID}) (?=[A-Z])`, 'g'), (all, id: string) => ((made.get(id)?.size ?? 0) > 1 ? '' : all));
    // A shape or a bare name where one belongs: at the start, or after an arrow.
    return meantByName.replace(new RegExp(`(?<=^|>\\s*)(${ID})(\\s*${SHAPE})?(?![\\w])`, 'g'), (all, id: string, shape?: string) => {
      if (board.has(id)) return all;
      return shape ? rename(id, shape.trim()) + shape : now.get(id) ?? id;
    });
  });
}

/** Splits a shape written inside an arrow, as in `a[API] -> b[Model]`, onto its own line. */
function inline(lines: string[]): string[] {
  const seen = new Set<string>();
  return lines.flatMap((line) => {
    const shape = new RegExp(`(?<=^|>\\s*)(${ID})(${SHAPE})`, 'g');
    if (!line.includes('>') || line.startsWith('=')) {
      for (const m of line.matchAll(shape)) seen.add(m[1]);
      return [line];
    }
    const found: string[] = [];
    const rest = line.replace(shape, (all: string, key: string) => {
      if (!seen.has(key)) found.push(all);
      seen.add(key);
      return key;
    });
    return [...found, rest];
  });
}

/** The one shape an undeclared short name can mean: its first word, its initials or how its words begin. */
function meant(name: string, words: Map<string, string>): string | undefined {
  const want = name.toLowerCase();
  if (want.length < 2) return undefined;
  const ways = [
    (w: string) => w.split(/\s+/)[0] === want,
    (w: string) => w.split(/\s+/).map((x) => x[0]).join('') === want,
    (w: string) => want.length > 2 && w.startsWith(want),
  ];
  for (const way of ways) {
    const found = new Set([...words].filter(([w]) => way(w)).map(([, id]) => id));
    if (found.size === 1) return [...found][0];
  }
}

/** Arrows that name a shape by its words, or put yes or no between two arrows. `board` is id to words. */
function named(lines: string[], board: Map<string, string>): string[] {
  const ids = new Set(board.keys()), words = new Map([...board].map(([id, text]) => [text.toLowerCase(), id]));
  for (const line of lines) {
    const node = new RegExp(`^(${ID})\\s*(${SHAPE})$`).exec(line);
    if (!node) continue;
    ids.add(node[1]);
    const inside = node[2].slice(1, -1);
    // A formula over a name answers to either.
    // `JWT | token` is also called by both together.
    for (const word of [inside, ...inside.split('|'), inside.replace(/\s*\|\s*/, ' ')]) words.set(word.trim().toLowerCase(), node[1]);
  }
  return lines.flatMap((line) => {
    if (!line.includes('>') || line.startsWith('=') || DELETE.test(line)) return [line];
    let parts = line.replace(/\s*-+>\s*\|([^|]*)\|\s*(\w+)/, '>$2 $1').replace(/;$/, '').split(/\s*-*>\s*/);
    let answer = '';
    if (parts.length === 3 && /^(yes|no)$/i.test(parts[1]) && !ids.has(parts[1])) { answer = ` ${parts[1]}`; parts = [parts[0], parts[2]]; }
    // `a>b>why it happens`: the words put behind a second arrow.
    const last = parts.at(-1)!;
    if (parts.length === 3 && ids.has(parts[0]) && ids.has(parts[1]) && !ids.has(last.split(' ')[0]) && !words.has(last.toLowerCase()) && /^[a-z]/.test(last) && last.includes(' ')) {
      return [`${parts[0]}>${parts[1]} ${last}`];
    }
    const added: string[] = [];
    let changed = !!answer;
    const out = parts.map((part, i) => {
      if (ids.has(part)) return part;
      const same = words.get(part.toLowerCase()) ?? meant(part, words);
      // An id followed by the words on the arrow is already right.
      const first = part.split(' ')[0];
      if (!same && i === parts.length - 1) {
        if (ids.has(first)) return part;
        // The same for a short name before the words.
        const id = part.includes(' ') && !/^[A-Z]/.test(part) ? words.get(first.toLowerCase()) ?? meant(first, words) : undefined;
        if (id) { changed = true; return id + part.slice(first.length); }
        // A shape named by its words, then the words on the arrow: `a>Auth Server checks the password`.
        // The longest name that fits, and only where small letters follow, so a longer name stays its own.
        const parted = part.split(' ');
        for (let n = parted.length - 1; n > 0; n--) {
          const start = parted.slice(0, n).join(' '), rest = parted.slice(n).join(' ');
          const known = words.get(start.toLowerCase());
          if (known && /^[a-z]/.test(rest)) { changed = true; return `${known} ${rest}`; }
        }
      }
      const key = idOf(part);
      // A name of several words that was never declared becomes a box. A lone unknown id stays unknown.
      const fresh = !same && !ids.has(key) && /^[A-Z][\w'’]*(?: [\w'’]+)+\??$/.test(part);
      if (fresh) { added.push(`${key}[${part}]`); ids.add(key); words.set(part.toLowerCase(), key); }
      const found = same ?? (ids.has(key) ? key : undefined);
      changed ||= !!found;
      return found ?? part;
    });
    return changed ? [...added, out.join('>') + answer] : [line];
  });
}

/** Reasons written under the first note, without its `=`. */
function noted(lines: string[]): string[] {
  let under = false;
  return lines.map((line) => {
    under ||= line.startsWith('=');
    return under && /^Why\b.+:/.test(line) ? `= ${line}` : line;
  });
}

export function tidy(reply: string, board = new Map<string, string>()): string[] {
  return noted(named(inline(apart(clean(reply).flatMap(separate), board)), board).map((line) => line.trim()));
}
