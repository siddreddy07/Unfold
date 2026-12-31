import { unionBounds } from '../../src/shapes/geometry';
import { retryAt } from '../../src/ai/providers';
import { describe as describeBoard, diagramBuilder, ignored, order, ranks } from '../../src/ai/diagram';
import { describe, expect, it, vi } from 'vitest';
import { numbered, parse, revise } from '../../src/ai/explain';
import { cards, srt } from '../../src/ai/log';
import { only, parts, plan } from '../../src/ai/scope';
import { LIMITS, waitFor } from '../../src/ai/limiter';
import { Narrator, silentClip } from '../../src/ai/narrator';
import { GAP, limited, marks, VoiceBusy } from '../../src/ai/voice';
import { rng, buildDrawing } from '../../src/canvas/sketch';
import { svgString } from '../../src/canvas/exportImage';
import { applyTheme, paint, THEMES } from '../../src/canvas/theme';
import { Editor } from '../../src/editor/editor';
import { follow, toggle } from '../../src/shapes/marks';
import { History } from '../../src/history/history';
import { classify, GestureDriver, reachArea, type Landmark } from '../../src/input/gestures';
import { recognize } from '../../src/recognize/recognize';
import { edgePoint } from '../../src/shapes/binding';
import { outline, resample, rotate, worldPoints } from '../../src/shapes/geometry';
import type { El, Point } from '../../src/shapes/types';
import { parseBoard, serializeBoard } from '../../src/storage/files';
import { cleanName, displayNames, nextDefaultName, safeFileName } from '../../src/storage/naming';

const box = { x: 100, y: 100, w: 220, h: 140 };

/** A fixed, repeatable sloppy stroke: jittered points, a small gap at the end. */
function wobbly(pts: Point[], seed: number, jitter = 4, keep = 0.97): Point[] {
  const r = rng(seed);
  const all = resample(pts, 90);
  return all.slice(0, Math.round(all.length * keep)).map((p) => ({ x: p.x + (r() - 0.5) * jitter * 2, y: p.y + (r() - 0.5) * jitter * 2 }));
}

const shape = (kind: El['kind'], over: Partial<El> = {}): El => ({
  id: kind + Math.round(over.x ?? 0), kind, x: 0, y: 0, w: 100, h: 100, angle: 0, seed: 7,
  stroke: '#14262b', fill: 'none', strokeWidth: 2.5, opacity: 1, ...over,
});

describe('curving an arrow by hand', () => {
  it('bends from its middle handle, and straightens when let back', () => {
    const editor = new Editor(), at = (x: number, y: number) => ({ x, y, shift: false, alt: false, mod: false, button: 0, pressure: 0.5 });
    editor.tool = 'arrow';
    editor.down(at(100, 300)); editor.move(at(400, 300)); editor.up();
    const drag = (from: [number, number], to: [number, number]) => { editor.down(at(...from)); editor.move(at(...to)); editor.up(); return editor.elements[0]; };
    editor.tool = 'select';
    editor.selection = new Set([editor.elements[0].id]);
    const curved = drag([250, 300], [250, 380]);
    expect(curved.bend).toBeCloseTo(80);
    expect(Math.max(...worldPoints(curved).map((p) => p.y))).toBeCloseTo(380);
    const straight = drag([250, 380], [250, 302]);
    expect(straight.bend).toBeUndefined();
    expect(straight.points).toHaveLength(2);
  });
});

describe('recognizer', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    for (const [kind, size] of [['rect', box], ['ellipse', box], ['diamond', box]] as const) {
      it(`reads a sloppy ${kind}, sample ${seed}`, () => {
        expect(recognize(wobbly(outline(kind, size), seed))?.kind).toBe(kind);
      });
    }
  }
  it('makes a near-square stroke exactly square', () => {
    const r = recognize(wobbly(outline('rect', { x: 0, y: 0, w: 150, h: 142 }), 9));
    expect(r?.kind).toBe('rect');
    if (r?.kind === 'rect') expect(r.box.w).toBeCloseTo(r.box.h);
  });
  it('keeps the tilt of a clearly rotated rectangle', () => {
    const tilted = outline('rect', box).map((p) => rotate(p, { x: 210, y: 170 }, 0.35));
    const r = recognize(wobbly(tilted, 11));
    expect(r?.kind).toBe('rect');
    if (r?.kind === 'rect') expect(r.angle).toBeCloseTo(0.35, 1);
  });
  it('reads a straight stroke as a line and snaps it level', () => {
    const r = recognize(wobbly([{ x: 0, y: 0 }, { x: 300, y: 8 }], 3, 2, 1));
    expect(r?.kind).toBe('line');
    if (r?.kind === 'line') expect(r.to.y).toBeCloseTo(r.from.y);
  });
  it('turns a line between two shapes into a bound arrow', () => {
    const a = shape('rect', { id: 'a' }), b = shape('ellipse', { id: 'b', x: 300 });
    expect(recognize([50, 90, 180, 270, 350].map((x) => ({ x, y: 50 })), [a, b])).toMatchObject({ kind: 'arrow', start: 'a', end: 'b' });
  });
  it('leaves other strokes alone', () => {
    const wave = Array.from({ length: 80 }, (_, i) => ({ x: i * 4, y: Math.sin(i / 5) * 40 }));
    const spiral = Array.from({ length: 120 }, (_, i) => ({ x: Math.cos(i / 8) * i, y: Math.sin(i / 8) * i }));
    const arc = Array.from({ length: 60 }, (_, i) => ({ x: Math.cos(i / 20) * 100, y: Math.sin(i / 20) * 100 }));
    for (const s of [wave, spiral, arc, [{ x: 0, y: 0 }, { x: 2, y: 2 }]]) expect(recognize(s)).toBeNull();
  });
});

describe('binding and editing', () => {
  it('ends an arrow just outside each outline', () => {
    expect(edgePoint(shape('rect'), { x: 500, y: 50 }).x).toBeCloseTo(107);
    expect(edgePoint(shape('diamond'), { x: 50, y: -500 }).y).toBeCloseTo(-7);
  });

  const drag = (e: Editor, a: [number, number], b: [number, number]) => {
    e.down({ x: a[0], y: a[1] }); e.move({ x: b[0], y: b[1] }); e.up();
  };

  it('keeps arrows attached when a shape moves, and undoes it', () => {
    const e = new Editor();
    e.setTool('rect'); drag(e, [0, 0], [100, 100]);
    e.setTool('rect'); drag(e, [300, 0], [400, 100]);
    e.setTool('arrow'); drag(e, [50, 50], [350, 50]);
    const [a, b, arrow] = e.elements;
    expect([arrow.start, arrow.end]).toEqual([a.id, b.id]);
    e.setTool('select'); drag(e, [400, 100], [400, 300]);
    const moved = e.elements[2];
    expect(worldPoints(moved)[1].y).toBeGreaterThan(150);
    e.undo();
    expect(e.elements[2]).toEqual(arrow);
    e.redo();
    expect(e.elements[2]).toEqual(moved);
  });

  it('gives the raw stroke back on the first undo after tidying', () => {
    const e = new Editor();
    e.setTool('free');
    const pts = wobbly(outline('rect', box), 2);
    e.down(pts[0]); pts.slice(1).forEach((p) => e.move(p)); e.up();
    expect(e.elements[0].kind).toBe('rect');
    e.undo();
    expect(e.elements[0].kind).toBe('free');
  });

  it('keeps a raw stroke when Alt is held', () => {
    const e = new Editor();
    e.setTool('free');
    const pts = wobbly(outline('rect', box), 2);
    e.down({ ...pts[0], alt: true }); pts.slice(1).forEach((p) => e.move(p)); e.up();
    expect(e.elements[0].kind).toBe('free');
  });

  it('keeps at least 100 undo steps', () => {
    const h = new History<number>();
    for (let i = 0; i < 150; i++) h.push(i);
    let n = 0, cur = 150;
    while (h.canUndo) { cur = h.undo(cur)!; n++; }
    expect(n).toBeGreaterThanOrEqual(100);
  });

  it('copies bound arrows to the copied shapes', () => {
    const e = new Editor();
    e.setTool('rect'); drag(e, [0, 0], [100, 100]);
    e.setTool('rect'); drag(e, [300, 0], [400, 100]);
    e.setTool('arrow'); drag(e, [50, 50], [350, 50]);
    e.selectAll(); e.duplicate();
    expect(e.elements).toHaveLength(6);
    expect(e.elements[5].start).toBe(e.elements[3].id);
  });

  it('writes on an arrow and keeps the words through undo', () => {
    const e = new Editor();
    e.setTool('arrow'); drag(e, [0, 0], [300, 0]);
    e.doubleClick(150, 0);
    e.typeText('yes');
    e.finishText();
    expect(e.elements[0]).toMatchObject({ kind: 'arrow', text: 'yes' });
    expect(svgString(e.elements, true, '#141414')).toContain('>yes</text>');
    expect(e.hit({ x: 150, y: 12 })?.id).toBe(e.elements[0].id);
    e.undo();
    expect(e.elements[0].text).toBeUndefined();
  });

  it('changes the hand while typing and keeps it in one undo step', () => {
    const e = new Editor();
    e.setTool('text');
    e.down({ x: 0, y: 0 });
    e.typeText('hi', true);
    e.setStyle({ font: 'scrawl' });
    e.finishText();
    expect(e.elements[0]).toMatchObject({ text: 'hi', font: 'scrawl' });
    e.undo();
    expect(e.elements).toHaveLength(0);
  });

  it('recolours stored pens for each sheet and leaves other colours alone', () => {
    applyTheme('midnight');
    expect(paint(THEMES[0].pens[0])).toBe(THEMES[2].pens[0]);
    expect(paint('#123456')).toBe('#123456');
    applyTheme('graphite');
  });

  it('draws the same element the same way every time', () => {
    const el = shape('rect', { fill: '#fbe3a6' });
    expect(buildDrawing(el, true)).toEqual(buildDrawing({ ...el }, true));
    expect(buildDrawing(el, true).ink).not.toContain('NaN');
  });
});

describe('files and names', () => {
  it('numbers default names and labels duplicates', () => {
    expect(nextDefaultName([])).toBe('Untitled board');
    expect(nextDefaultName(['Untitled board', 'Untitled board 2'])).toBe('Untitled board 3');
    const names = displayNames([{ id: '1', name: 'Plan', createdAt: 1 }, { id: '2', name: 'Plan', createdAt: 2 }]);
    expect(names.get('2')).toBe('Plan (2)');
    expect(cleanName('  a  ')).toBe('a');
    expect(cleanName('x'.repeat(99))).toHaveLength(80);
    expect(safeFileName('a/b:c?')).toBe('a-b-c-');
  });

  it('round-trips a board into a new id', () => {
    const board = { id: 'old', name: 'Plan', createdAt: 1, updatedAt: 1, schemaVersion: 1 as const, elements: [shape('rect')], view: { x: 1, y: 2, zoom: 1.5, grid: false }, sketch: false };
    const back = parseBoard(serializeBoard(board));
    expect(back.id).not.toBe('old');
    expect(back.elements[0]).toMatchObject(shape('rect'));
    expect(back.view).toEqual(board.view);
  });

  it('refuses foreign files and strips hostile values', () => {
    expect(() => parseBoard('nope')).toThrow('not valid JSON');
    expect(() => parseBoard('{"a":1}')).toThrow('not an Unfold board');
    const evil = { type: 'handboard', schemaVersion: 1, name: 'x', elements: [{ kind: 'rect', stroke: '"/><script>alert(1)</script>', x: 'a', text: '<b>' }, { kind: 'iframe' }] };
    const board = parseBoard(JSON.stringify(evil));
    expect(board.elements).toHaveLength(1);
    const svg = svgString(board.elements, true, '#ffffff');
    expect(svg).not.toContain('<script');
    expect(svg).not.toContain('<b>');
  });
});

/** A synthetic right hand. `up` lists extended fingers, 0 = index. */
function hand(up: number[], pinch = false, dx = 0): Landmark[] {
  const p: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5 + dx, y: 0.8 }));
  [0, 1, 2, 3].forEach((f) => {
    const x = 0.44 + f * 0.04 + dx;
    const ys = up.includes(f) ? [0.62, 0.52, 0.44, 0.36] : [0.62, 0.56, 0.63, 0.68];
    ys.forEach((y, j) => (p[5 + f * 4 + j] = { x, y }));
  });
  p[4] = pinch ? { x: p[8].x + 0.01, y: p[8].y } : { x: 0.3 + dx, y: 0.65 };
  return p;
}

describe('gestures', () => {
  it('names each hand shape', () => {
    expect(classify(hand([0]))).toBe('draw');
    expect(classify(hand([0, 1]))).toBe('hover');
    expect(classify(hand([0, 1, 2, 3]))).toBe('palm');
    expect(classify(hand([]))).toBe('fist');
    expect(classify(hand([0], true))).toBe('pinch');
  });

  it('draws through the same editor actions, and a fist ends the stroke', () => {
    const e = new Editor();
    const driver = new GestureDriver(e);
    let t = 0;
    for (let i = 0; i < 20; i++) driver.frame(hand([0], false, i * 0.008), (t += 33));
    expect(e.draft?.kind).toBe('free');
    for (let i = 0; i < 3; i++) driver.frame(hand([]), (t += 33));
    expect(e.elements).toHaveLength(1);
    driver.frame(null, (t += 33));
    driver.frame(null, (t += 400));
    expect(e.hand).toBeNull();
  });

  /** Sweep the hand sideways, swapping in another reading for chosen frames. */
  const sweep = (odd: (i: number) => Landmark[] | null | undefined) => {
    const e = new Editor();
    const driver = new GestureDriver(e);
    for (let i = 0; i < 40; i++) {
      const other = odd(i);
      driver.frame(other === undefined ? hand([0], false, i * 0.005) : other, i * 33);
    }
    driver.stop();
    return e.elements;
  };

  it('keeps one stroke through a short dropout or a misread pose', () => {
    expect(sweep((i) => (i >= 15 && i < 20 ? null : undefined))).toHaveLength(1);
    expect(sweep((i) => (i >= 15 && i < 19 ? hand([0, 1], false, i * 0.005) : undefined))).toHaveLength(1);
    expect(sweep((i) => (i === 20 ? hand([], false, i * 0.005) : undefined))).toHaveLength(1);
  });

  it('draws nothing for a pose that only flashes past', () => {
    const e = new Editor();
    const driver = new GestureDriver(e);
    for (let i = 0; i < 40; i++) driver.frame(hand(i % 8 < 2 ? [0] : [0, 1], false, i * 0.005), i * 33);
    driver.stop();
    expect(e.elements).toHaveLength(0);
  });

  it('reads a finger pointed at the camera from its 3D joints', () => {
    // Foreshortened on screen, but the joints are still in a straight line in depth.
    const toward = hand([]).map((p) => ({ ...p, z: 0 }));
    [5, 6, 7, 8].forEach((i, j) => (toward[i] = { x: 0.44, y: 0.62, z: -0.06 * j }));
    expect(classify(toward)).toBe('draw');
  });

  it('gives the reach area the shape of the board, so circles stay round', () => {
    const a = reachArea(4 / 3, 16 / 9);
    expect((a.w * 4) / (a.h * 3)).toBeCloseTo(16 / 9);
  });
});

describe('spoken diagrams', () => {
  const style = { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2.5, opacity: 1 };
  const run = (base: El[], reply: string) => diagramBuilder(base, describeBoard(base), style, { x: 0, y: 0 })(reply);

  it('lays a flow out top to bottom with bound arrows', () => {
    const els = run([], 'a(Start)\nb{Valid?}\nc[Save]\na>b\nb>c yes');
    expect(els.map((e) => e.kind)).toEqual(['ellipse', 'diamond', 'rect', 'arrow', 'arrow']);
    expect(els[0].x).toBeLessThan(els[1].x);
    expect(els[1].x).toBeLessThan(els[2].x);
    expect(els[4]).toMatchObject({ start: els[1].id, end: els[2].id, text: 'yes' });
  });

  it('keeps ids and strokes steady while the reply is still arriving', () => {
    const build = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 });
    const [first] = build('a[One]');
    expect(build('a[One]\nb[Two]\na>b')[0]).toMatchObject({ id: first.id, seed: first.seed });
  });

  it('adds to, renames and removes what is already there', () => {
    const base = run([], 'a[API]\nb[Cache]\na>b');
    expect(describeBoard(base).text).toBe('n1[API]\nn2[Cache]\nn1>n2');
    const added = run(base, 'c[Database]\nn2>c');
    expect(added).toHaveLength(5);
    expect(added.find((e) => e.text === 'Database')!.x).toBeGreaterThan(base[1].x + base[1].w);
    expect(run(base, 'n2[Redis]').map((e) => e.text).filter(Boolean)).toEqual(['API', 'Redis']);
    expect(run(base, '-n2')).toHaveLength(1);
    expect(run(base, '-n1>n2')).toHaveLength(2);
  });

  it('copes with loops', () => {
    expect([...ranks(['a', 'b', 'c'], [{ a: 'a', b: 'b' }, { a: 'b', b: 'c' }, { a: 'c', b: 'a' }]).values()]).toEqual([0, 1, 2]);
  });
});

describe('providers', () => {
  it('reads how long a rate limit lasts', () => {
    expect(retryAt('12', '', 0)).toBe(12_000);
    expect(retryAt(null, 'Please try again in 2m30.5s.', 0)).toBe(150_500);
    expect(retryAt(null, '{"retryDelay": "34s"}', 0)).toBe(34_000);
    expect(retryAt(null, 'free-models-per-day', 0)).toBe(3_600_000);
    expect(retryAt(null, 'slow down', 0)).toBe(60_000);
  });
  it('takes Mermaid-style arrows from models that use them', () => {
    const els = diagramBuilder([], describeBoard([]), { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2, opacity: 1 }, { x: 0, y: 0 })('a[One]\nb[Two]\na -->|yes| b;');
    expect(els[2]).toMatchObject({ kind: 'arrow', text: 'yes' });
  });
});

describe('loose model replies', () => {
  it('splits shapes written inside arrows', () => {
    const els = diagramBuilder([], describeBoard([]), { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2, opacity: 1 }, { x: 0, y: 0 })('User[Client] -> API[API]\nAPI[API] -> DB[Database]');
    expect(els.filter((e) => e.kind === 'rect').map((e) => e.text)).toEqual(['Client', 'API', 'Database']);
    expect(els.filter((e) => e.kind === 'arrow')).toHaveLength(2);
  });
});

describe('long flows', () => {
  const style = { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2, opacity: 1 };
  const chain = Array.from({ length: 14 }, (_, i) => `n${i}[Step ${i}]`).join('\n') + '\n' + Array.from({ length: 13 }, (_, i) => `n${i}>n${i + 1}`).join('\n');
  it('wraps into rows instead of one tall column, and keeps lines off the boxes', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })(chain + '\nn13>n0 retry');
    const boxes = els.filter((e) => e.kind !== 'arrow');
    const box = unionBounds(boxes)!;
    expect(box.w).toBeLessThanOrEqual(1500);
    expect(box.w).toBeGreaterThan(box.h);
    expect(boxes.some((a) => boxes.some((b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))).toBe(false);
  });
  it('draws no arrow through a box it does not join', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })(chain + '\nn3>n0 no\nn6>n1 retry\nn9>n2 fail\nn2>n8 skip', );
    const boxes = els.filter((e) => e.kind !== 'arrow');
    for (const a of els.filter((e) => e.kind === 'arrow'))
      for (const b of boxes.filter((x) => x.id !== a.start && x.id !== a.end))
        for (const { x, y } of resample(worldPoints(a), 100))
          expect(x > b.x + 8 && x < b.x + b.w - 8 && y > b.y + 8 && y < b.y + b.h - 8, `${a.text} through ${b.text}`).toBe(false);
  });
  it('keeps a sign-in flow connected', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 }, 1600)(
      'u(User)\nform[Auth Form]\nmode{Signup or Login}\nsu[Signup Handler]\nli[Login Handler]\nex{Email Exists}\nhash[Hash Password]\ndb[Users DB]\npw{Password Valid}\njwt[Sign JWT]\nck[HttpOnly Cookie]\nmw[Auth Middleware]\nok{Valid JWT?}\nroute[Protected Route]\nerr(401 Error)\n'
      + 'u>form\nform>mode\nmode>su new\nmode>li existing\nsu>ex\nex>form taken\nex>hash new email\nhash>db\nli>db\ndb>pw\npw>jwt valid\npw>err invalid\njwt>ck\nck>mw\nmw>ok\nok>route valid\nok>err invalid\nerr>form');
    const boxes = els.filter((e) => e.kind !== 'arrow'), arrows = els.filter((e) => e.kind === 'arrow');
    for (const b of boxes.filter((x) => x.text !== 'User')) expect(arrows.some((a) => a.end === b.id), `${b.text} has no way in`).toBe(true);
    for (const a of arrows)
      for (const b of boxes.filter((x) => x.id !== a.start && x.id !== a.end))
        for (const { x, y } of resample(worldPoints(a), 100))
          expect(x > b.x + 8 && x < b.x + b.w - 8 && y > b.y + 8 && y < b.y + b.h - 8, `${a.text} through ${b.text}`).toBe(false);
  });
  it('shows each box before the arrow into it', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })(chain);
    expect(order([], els).slice(0, 5).map((e) => e.kind)).toEqual(['rect', 'rect', 'arrow', 'rect', 'arrow']);
  });
});

describe('explaining a board', () => {
  const known = describeBoard([
    { id: 'u', kind: 'ellipse', text: 'User', x: 0, y: 0, w: 130, h: 64 },
    { id: 'a', kind: 'rect', text: 'API', x: 300, y: 0, w: 130, h: 64 },
  ] as never);

  it('ties each sentence to its shapes and ignores anything else', () => {
    const cues = parse('Sure!\n= This is a **login**.\nn1: The user types.\nn1>n2: It goes to the API.\nn9: Not on the board.\n```', known.els);
    expect(cues).toEqual([
      { targets: [], text: 'This is a login.' },
      { targets: ['u'], text: 'The user types.' },
      { targets: ['u', 'a'], text: 'It goes to the API.' },
      { targets: [], text: 'Not on the board.' },
    ]);
  });

  it('files each script under its diagram and writes subtitles', () => {
    const box = (id: string) => ({ id, kind: 'rect', x: 0, y: 0, w: 1, h: 1 });
    const entry = (at: number, ids: string[], explain?: boolean) => ({ at, explain, said: 'x', sketch: ids.map(box) }) as never;
    // Newest first: a script for both diagrams, one for the first, then the two drawings.
    const filed = cards([entry(4, ['a', 'b', 'c', 'd', 'e'], true), entry(3, ['a', 'b'], true), entry(2, ['c', 'd', 'e']), entry(1, ['a', 'b'])]);
    expect(filed.map((c) => [c.key, c.scripts.length])).toEqual([[2, 1], [1, 1]]);
    // A script about hand-drawn shapes gets a card of its own.
    expect(cards([entry(5, ['z'], true)])[0].drawn).toBeUndefined();
    expect(srt(['One.', 'Two.'])).toMatch(/^1\n00:00:00,000 --> 00:00:00,\d{3}\nOne\.\n\n2\n00:00:0/);
  });

  it('spaces out requests and caps them per minute and per hour', () => {
    const now = 10_000_000;
    expect(waitFor([], now)).toBe(0);
    expect(waitFor([now - 1000], now)).toBe(LIMITS.gap - 1000);
    const minute = Array.from({ length: LIMITS.perMinute }, (_, i) => now - 50_000 + i * 8000);
    expect(waitFor(minute, now)).toBe(10_000);
    const hour = Array.from({ length: LIMITS.perHour }, (_, i) => now - 3_000_000 + i * 70_000);
    expect(waitFor(hour, now)).toBe(600_000);
  });

  it('matches the voice word times to the written sentence', () => {
    expect(marks('A "cache" saves, a lot.', [[0, 'A'], [0.2, 'cache'], [0.6, 'saves'], [1, 'a'], [1.1, 'lot']]))
      .toEqual([[0, 0], [0.2, 2], [0.6, 10], [1, 17], [1.1, 19]]);
  });

  it('follows the words, pauses, resumes and ends', async () => {
    vi.useFakeTimers();
    const load = vi.fn(async (text: string) => silentClip(text));
    const player = new Narrator({ load });
    player.writing('Groq', 1);
    player.feed([{ targets: [], text: 'One two three.' }], false);
    // It waits to be played, so no voice is asked for.
    await vi.advanceTimersByTimeAsync(5000);
    expect([player.status, player.at, load.mock.calls.length]).toEqual(['paused', 0, 0]);
    player.toggle();
    await vi.advanceTimersByTimeAsync(500);
    expect(player.at).toBe(4);
    player.pause();
    await vi.advanceTimersByTimeAsync(5000);
    expect(player.at).toBe(4);
    player.toggle();
    // Muting changes nothing about the timing.
    player.setMuted(true);
    await vi.advanceTimersByTimeAsync(3000);
    // The next sentence has not been written yet, so it waits for it.
    expect([player.status, player.index]).toEqual(['playing', 1]);
    player.feed([{ targets: [], text: 'One two three.' }, { targets: [], text: 'Done.' }], true);
    await vi.advanceTimersByTimeAsync(3000);
    expect([player.status, player.index, player.at]).toEqual(['ended', 1, 5]);
    player.close();
    expect(player.status).toBe('off');
    vi.useRealTimers();
  });

  it('rate limits the voice service, retries once and never asks twice for a sentence', async () => {
    vi.useFakeTimers();
    const asked: [string, number][] = [];
    let busy = true;
    const synth = limited<Blob>(async (text) => {
      asked.push([text, Date.now()]);
      if (busy) { busy = false; throw new VoiceBusy(Date.now() + 5000); }
      return new Blob([text]);
    });
    const all = Promise.all([synth('a'), synth('b'), synth('a')]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await (await all)[2].text()).toBe('a');
    expect(asked.map(([t]) => t)).toEqual(['a', 'a', 'b']);
    expect(asked[1][1] - asked[0][1]).toBe(5000);
    expect(asked[2][1] - asked[1][1]).toBe(GAP);
    vi.useRealTimers();
  });
});

describe('choosing what to explain', () => {
  const box = (id: string, x: number, y: number, text = id) => ({ id, kind: 'rect', text, x, y, w: 120, h: 60, angle: 0 }) as never;
  const arrow = (id: string, start: string, end: string) => ({ id, kind: 'arrow', start, end, x: 0, y: 0, w: 1, h: 1, angle: 0, points: [[0, 0, 0.5], [1, 1, 0.5]] }) as never;
  // Two flows, one above the other, and a loose note beside the second.
  const els = [box('a', 0, 0), box('b', 300, 0), box('c', 600, 0), arrow('ab', 'a', 'b'), arrow('bc', 'b', 'c'),
    box('d', 0, 400), box('e', 300, 400), arrow('de', 'd', 'e'), box('note', 440, 400)];
  const pick = (...ids: string[]) => plan(els, new Set(ids));
  const offered = (p: ReturnType<typeof plan>) => (p && 'ask' in p ? p.ask.map((c) => c.ids.join('')) : p?.go.join(''));

  it('keeps separate diagrams apart and takes a note along with its neighbour', () => {
    expect(parts(els)).toEqual([['a', 'b', 'c'], ['d', 'e', 'note']]);
  });

  it('asks which one when nothing is selected', () => {
    expect(offered(pick())).toEqual(['abc', 'denote', 'abcdenote']);
    expect(offered(plan(els.slice(0, 5), new Set()))).toBe('abc');
  });

  it('handles a selection of all, half, one arrow, or pieces of two', () => {
    expect(offered(pick('a', 'b', 'c'))).toBe('abc');
    expect(offered(pick('a', 'b'))).toEqual(['abc', 'ab']);
    expect(offered(pick('bc'))).toEqual(['abc', 'bc']);
    expect(offered(pick('c', 'd'))).toEqual(['abcdenote', 'cd']);
  });

  it('follows arrows that only point at a shape, and frames around things', () => {
    const loose = { id: 'l', kind: 'arrow', x: 125, y: 30, w: 170, h: 1, angle: 0, points: [[0, 0, 0.5], [170, 0, 0.5]] } as never;
    expect(parts([box('a', 0, 0), box('b', 300, 0), loose])).toEqual([['a', 'b']]);
    expect(only([box('a', 0, 0), box('b', 300, 0), loose], ['a', 'b']).find((x) => x.id === 'l')).toMatchObject({ start: 'a', end: 'b' });
    const frame = { id: 'f', kind: 'rect', x: -20, y: -20, w: 800, h: 120, angle: 0 } as never;
    expect(parts([frame, box('a', 0, 0), box('b', 600, 0)])).toEqual([['a', 'b']]);
  });
});

describe('messy replies', () => {
  const style = { stroke: '#e6e6e3', fill: 'none', strokeWidth: 2, opacity: 1 };
  const run = (reply: string, base: El[] = []) => diagramBuilder(base, describeBoard(base), style, { x: 0, y: 0 })(reply);
  const words = (els: El[]) => els.filter((e) => e.kind !== 'arrow').map((e) => e.text);
  const arrows = (els: El[]) => els.filter((e) => e.kind === 'arrow').length;

  it('reads bulleted, numbered, bold and fenced lines', () => {
    for (const reply of ['- a[One]\n- b[Two]\n- a>b', '* a[One]\n• b[Two]\n+ a>b', '1. a[One]\n2) b[Two]\n3. a>b', '```text\n**a[One]**\n`b[Two]`\na>b\n```']) {
      const els = run(reply);
      expect(words(els), reply).toEqual(['One', 'Two']);
      expect(arrows(els), reply).toBe(1);
      expect(ignored(reply, []), reply).toEqual([]);
    }
  });

  it('still deletes', () => {
    const base = run('a[One]\nb[Two]\na>b');
    expect(words(run('-n1', base))).toEqual(['Two']);
    expect(words(run('- n1', base))).toEqual(['Two']);
    expect(arrows(run('-n1>n2', base))).toBe(0);
    expect(arrows(run('- n1 -> n2', base))).toBe(0);
  });

  it('writes notes under the drawing', () => {
    const els = run('a[One]\nb[Two]\na>b\n= Why one way: we only ask once.\n= ' + 'word '.repeat(30));
    const note = els.find((e) => e.kind === 'text')!;
    expect(note.text).toContain('Why one way');
    expect(Math.max(...note.text!.split('\n').map((l) => l.length))).toBeLessThan(81);
    for (const box of els.filter((e) => e.kind === 'rect')) expect(note.y).toBeGreaterThan(box.y + box.h);
    expect(ignored('= A note about a>zz', [])).toEqual([]);
  });

  it('lists what it left out', () => {
    expect(ignored('Here is your diagram:\na[One]\na>zz\n\nn1>a', ['n1'])).toEqual(['Here is your diagram:', 'a>zz']);
  });
});

describe('pinch to zoom', () => {
  // A hand with thumb and first finger together, the pair `lift` higher in the picture.
  const pinch = (lift: number): Landmark[] => {
    const h: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8 - lift }));
    h[9] = { x: 0.5, y: 0.6 - lift };
    h[4] = h[8] = { x: 0.5, y: 0.4 - lift };
    return h;
  };

  it('zooms when nothing is under the pinch, and adds nothing', () => {
    const e = new Editor();
    e.size = { w: 1000, h: 750 };
    const driver = new GestureDriver(e);
    for (let t = 0; t <= 400; t += 40) driver.frame(pinch(0), t);
    for (let t = 440; t <= 1600; t += 40) driver.frame(pinch(0.2), t);
    expect(e.view.zoom).toBeGreaterThan(1.2);
    expect(e.elements).toHaveLength(0);
    driver.stop();
  });
});

describe('bold and underline', () => {
  it('marks a stretch, takes it off again and stays on its letters while typing', () => {
    expect(toggle(undefined, 2, 5)).toEqual([[2, 5]]);
    expect(toggle([[0, 10]], 3, 5)).toEqual([[0, 3], [5, 10]]);
    expect(toggle([[2, 5]], 2, 5)).toBeUndefined();
    expect(follow([[4, 8]], 'the cache', 'the big cache')).toEqual([[8, 12]]);
    expect(follow([[4, 9]], 'the cache', 'the caches')).toEqual([[4, 10]]);
    expect(follow([[4, 9]], 'the cache', 'the ')).toBeUndefined();
  });
});


describe('improving a script', () => {
  const old = '= All about logins.\nn1: The user.\nn1>n2: They sign in.';
  it('numbers the lines for the AI', () => {
    expect(numbered(`${old}\nnoise`)).toBe('1| = All about logins.\n2| n1: The user.\n3| n1>n2: They sign in.');
  });
  it('puts in only what changed', () => {
    expect(revise(old, '2| n1: The user is you.\n2| n1: You want to get in.\n3| -'))
      .toBe('= All about logins.\nn1: The user is you.\nn1: You want to get in.');
  });
  it('gives nothing for a reply with no usable change', () => {
    expect(revise(old, 'Looks good!\n9| n1: Out of range.\n1| nonsense')).toBe('');
  });
});
