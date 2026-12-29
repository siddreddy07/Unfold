import { describe, expect, it } from 'vitest';
import { parseBoard } from '../../src/storage/files';
import { describe as describeBoard, diagramBuilder, ignored } from '../../src/ai/diagram';
import { offTopic } from '../../src/ai/draw';

describe('a request that is not a drawing', () => {
  it('is told apart from a diagram', () => {
    expect(offTopic('SKIP')).toBe(true);
    expect(offTopic(' **Skip.**\n')).toBe(true);
    expect(offTopic('a[Skip]')).toBe(false);
    expect(offTopic('a[Login]\nskip')).toBe(false);
  });
});

// Lines a real free model wrote, which were all lost before.
describe('a reply written another way', () => {
  const style = { stroke: '#000', fill: 'none' as const, strokeWidth: 2, opacity: 1 };
  const build = (reply: string, board = '') => {
    const base = board ? diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })(board) : [];
    const known = describeBoard(base);
    const els = diagramBuilder(base, known, style, { x: 0, y: 0 })(reply);
    return {
      shapes: els.filter((e) => e.kind !== 'arrow' && e.kind !== 'text').map((e) => e.text),
      arrows: els.filter((e) => e.kind === 'arrow').length,
      lost: ignored(reply, known.els),
    };
  };

  it('reads words after a shape, and several things on a line', () => {
    expect(build('u[User]  oval: the person\nc[Chatbot]  box: reads\nu>c asks')).toEqual({ shapes: ['User', 'Chatbot'], arrows: 1, lost: [] });
    expect(build('a[Kettle] b[Teapot] c(You)\na>b b>c')).toEqual({ shapes: ['Kettle', 'Teapot', 'You'], arrows: 2, lost: [] });
  });

  it('reads arrows that name a shape by its words, and yes or no between two arrows', () => {
    expect(build('a[Start]\na>Finish\nb[Finish]')).toEqual({ shapes: ['Start', 'Finish'], arrows: 1, lost: [] });
    expect(build('app[Restaurant list]\napp>Browse menu\nBrowse menu[Choose items]')).toEqual({ shapes: ['Restaurant list', 'Choose items'], arrows: 1, lost: [] });
    expect(build('Open app>Review cart')).toEqual({ shapes: ['Open app', 'Review cart'], arrows: 1, lost: [] });
    expect(build("Your inbox>Friend's inbox")).toEqual({ shapes: ['Your inbox', "Friend's inbox"], arrows: 1, lost: [] });
    expect(build('d{Valid?}\nf[Fix it]\nd>no>f')).toEqual({ shapes: ['Valid?', 'Fix it'], arrows: 1, lost: [] });
  });

  it('keeps brackets in the words on an arrow', () => {
    const out = build('a[Ethanol]\nb[Ester]\na>b conc. H2SO4(aq), heat');
    expect(out).toEqual({ shapes: ['Ethanol', 'Ester'], arrows: 1, lost: [] });
  });

  it('reads words written behind a second arrow', () => {
    const out = build('b[Debt]\nc[Meeting]\nb>c>money runs out');
    expect(out).toEqual({ shapes: ['Debt', 'Meeting'], arrows: 1, lost: [] });
  });

  it('closes a cycle with a curved arrow, not a note', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })('a[Citrate]\nb[Ketoglutarate]\nc[Oxaloacetate]\na>b>c>a');
    const boxes = els.filter((e) => e.kind !== 'arrow'), arrows = els.filter((e) => e.kind === 'arrow');
    expect(boxes.map((e) => e.text)).toEqual(['Citrate', 'Ketoglutarate', 'Oxaloacetate']);
    expect(arrows).toHaveLength(3);
    const back = arrows.find((e) => e.bend)!;
    expect(back.points!.length).toBeGreaterThan(2);
    // It survives being saved and opened again, still curved.
    const again = parseBoard(JSON.stringify({ type: 'handboard', schemaVersion: 1, name: 'x', elements: els })).elements;
    expect(again.find((e) => e.id === back.id)?.points).toHaveLength(back.points!.length);
  });

  it('parts two arrows that run between the same two shapes', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })('a[App]\nb[API]\na>b asks\nb>a answers');
    expect(els.filter((e) => e.kind === 'arrow' && e.bend)).not.toHaveLength(0);
  });

  it('curves a forward arrow over the box it skips', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })('c[C]\nd[D]\ne[E]\nc>d>e\nc>e');
    expect(els.filter((x) => x.kind !== 'arrow').map((x) => x.text)).toEqual(['C', 'D', 'E']);
    expect(els.filter((x) => x.kind === 'arrow' && x.bend)).toHaveLength(1);
  });

  it('writes chemistry without boxes, with small numbers and charges', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })('a[C2H5OH | Ethanol]\nb[SO4^2- | Sulfate ion]\nc[Na+ |]\na>b conc. H2SO4, 573 K');
    expect(els.filter((e) => e.bare).map((e) => e.text).sort()).toEqual(['C₂H₅OH\nEthanol', 'Na⁺', 'SO₄²⁻\nSulfate ion']);
    expect(els.find((e) => e.kind === 'arrow')!.text).toBe('conc. H₂SO₄, 573 K');
    // The next request is told about them the same way, and they stay bare.
    expect(describeBoard(els).text).toContain('n1[C₂H₅OH | Ethanol]');
    const saved = parseBoard(JSON.stringify({ type: 'handboard', schemaVersion: 1, name: 'x', elements: els })).elements;
    expect(saved.filter((e) => e.bare)).toHaveLength(3);
  });

  it('keeps the box for ordinary words around a |', () => {
    const [el] = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })('a[Debt | Crisis]');
    expect(el).toMatchObject({ text: 'Debt Crisis' });
    expect(el.bare).toBeUndefined();
  });

  it('keeps every shape when one name is used for all of them', () => {
    const out = build('a[Draft bill]\na[Lok Sabha]\na{President assents?}\na(Bill lapses)\na[Draft bill]>a[Lok Sabha] introduced\na[Lok Sabha]>a{President assents?}\na{President assents?}>a(Bill lapses) no');
    expect(out.shapes.sort()).toEqual(['Bill lapses', 'Draft bill', 'Lok Sabha', 'President assents?']);
    expect(out.arrows).toBe(3);
    expect(out.lost).toEqual([]);
  });

  it('writes nothing without a diagram, and never more than three sentences', () => {
    const text = (reply: string) => diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })(reply).filter((e) => e.kind === 'text').map((e) => e.text);
    expect(text('a(Bill lapses)\n= A bill is drafted by a Minister.')).toEqual([]);
    expect(text('= A bill is drafted by a Minister.')).toEqual([]);
    expect(text('a[Draft]\nb[Vote]\na>b\n= One.\n= Two.\n= Three.\n= Four.')).toEqual(['One.\nTwo.\nThree.']);
  });

  it('draws none of the thinking a model sends with its answer', () => {
    const out = build('a[Maybe this] box\nLet me draft: a(Draft)\n</think>b1[Draft bill]\nb1>(Bill lapses) no');
    expect(out).toEqual({ shapes: ['Draft bill', 'Bill lapses'], arrows: 1, lost: [] });
  });

  it('finds the shape an undeclared short name means', () => {
    const out = build('a[Sunlight]\na[Light reaction]\na[Calvin cycle]\na(Glucose)\nsun>lr light\nlr>calvin\ncalvin>glu');
    expect(out).toMatchObject({ arrows: 3, lost: [] });
  });

  it('stacks boxes so that their arrows do not cross', () => {
    const els = diagramBuilder([], describeBoard([]), style, { x: 0, y: 0 })('q{Labels?}\ns[Supervised]\nr{Reward?}\nu[Unsupervised]\nv[Reinforcement]\np(Predict)\nq>s yes\nq>r no\nr>v yes\nr>u no\ns>p');
    const y = (text: string) => els.find((e) => e.text === text)!.y;
    // What comes from the upper box stays above what comes from the lower one.
    expect(y('Supervised')).toBeLessThan(y('Reward?'));
    expect(y('Predict')).toBeLessThan(Math.min(y('Unsupervised'), y('Reinforcement')));
  });

  it('takes a delete and declare again as a rename', () => {
    const out = build('-n1\nn1[Phone app]\nn1>n2', 'a[App]\nb[API]\na>b');
    expect(out.shapes.sort()).toEqual(['API', 'Phone app']);
    expect(out.arrows).toBe(1);
  });

  it('still leaves out an arrow to a shape that is not there', () => {
    expect(build('a[One]\na>zz')).toEqual({ shapes: ['One'], arrows: 0, lost: ['a>zz'] });
  });
});
