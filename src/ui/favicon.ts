/**
 * The tab icon: the logo, with its right panel folding and unfolding once when
 * the page opens or is returned to. A loop would log a "request" in DevTools for every frame.
 * Drawn here because Chrome and Edge show only the first frame of an animated SVG favicon.
 * It rests on its own open frame, not on public/favicon.svg, so a saved copy of an old icon cannot show.
 */
const SIZE = 64, FRAMES = 48, FRAME_MS = 70;
type Point = [number, number];

/** A panel between two upright edges, each given by its top corner. All are as tall as each other. */
function panel(g: CanvasRenderingContext2D, [ax, ay]: Point, [bx, by]: Point, from: Point, to: Point, colours: string[]) {
  const left = Math.min(ax, bx), top = Math.min(ay, by), w = Math.abs(bx - ax), h = 280 + Math.abs(by - ay);
  const fill = g.createLinearGradient(left + from[0] * w, top + from[1] * h, left + to[0] * w, top + to[1] * h);
  colours.forEach((c, i) => fill.addColorStop(i, c));
  g.fillStyle = fill;
  g.beginPath();
  g.moveTo(ax, ay);
  g.lineTo(bx, by);
  g.lineTo(bx, by + 280);
  g.lineTo(ax, ay + 280);
  g.fill();
}

/** Draws the logo in its 512 grid with the right panel turned: 0 is open flat, 1 is folded back over the middle. */
function draw(g: CanvasRenderingContext2D, folded: number) {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, SIZE, SIZE);
  const scale = SIZE / 376;
  g.setTransform(scale, 0, 0, scale, -68 * scale, -84 * scale);
  // As the right side closes, the rest slides right so the folded shape sits in the middle.
  g.translate(28 * (1 - Math.cos(folded * Math.PI)), 0);
  panel(g, [72, 120], [200, 168], [0, 0], [1, 1], ['#c9d8ff', '#5d82e6']);
  panel(g, [200, 168], [328, 96], [0, 1], [1, 0], ['#0c1f62', '#2249b8']);

  // The free edge swings round the hinge at 328, coming a little towards you half way.
  const turn = Math.cos(folded * Math.PI), lift = Math.sin(folded * Math.PI) * 28;
  const edge: Point = [328 + 112 * turn, 96 + (turn > 0 ? 48 * turn : -63 * turn) - lift];
  // Past half way we see its back, lighter so it stands out from the panel beneath.
  panel(g, [328, 96], edge, [0, 0], [0, 1], turn > 0 ? ['#3763da', '#132f88'] : ['#8aa8f5', '#3457c4']);
}

export function animateFavicon() {
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  if (!link || !g) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // A cosine never jumps, and flattening its peaks starts and ends on the logo held open.
  const frames = Array.from({ length: FRAMES }, (_, i) => {
    draw(g, Math.max(0, (1 - Math.cos((i / FRAMES) * Math.PI * 2)) * 0.6 - 0.2));
    return canvas.toDataURL('image/png');
  });

  let timer: ReturnType<typeof setInterval> | undefined;
  const rest = () => { clearInterval(timer); link.type = 'image/png'; link.href = frames[0]; };
  const run = () => {
    rest();
    if (document.hidden || calm.matches) return;
    let frame = 0;
    timer = setInterval(() => {
      if (++frame === FRAMES) return rest();
      // The held frames are the same picture, so they are not set again.
      if (frames[frame] !== frames[frame - 1]) link.href = frames[frame];
    }, FRAME_MS);
  };
  document.addEventListener('visibilitychange', run);
  calm.addEventListener('change', run);
  run();
}
