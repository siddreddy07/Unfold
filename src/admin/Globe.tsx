/* The launch page's globe: a beam of light on each country and its flag above it, worked out each frame from the angles the globe is drawn with. */
import { useEffect, useRef } from 'react';
import createGlobe from 'cobe';
import { report } from '../ai/trace';

export const Flag = ({ code }: { code: string }) => <img className="adm-flag" src={`${import.meta.env.BASE_URL}flags/${code.toLowerCase()}.svg`} alt="" width="20" height="15" />;

export interface Spot { code: string; name: string; n: number; at: [number, number]; active: boolean }

const TURN = Math.PI * 2;
/** The globe's radius as a share of half the canvas (cobe's own number). */
const R = 0.8;
/** The angles that bring a latitude and longitude to the front. */
const facing = ([lat, lon]: [number, number]) => [Math.PI - ((lon * Math.PI) / 180 - Math.PI / 2), (lat * Math.PI) / 180] as const;

/** Where a place is now: x and y from the centre in half-canvas units (y down), z towards the viewer. */
function project([lat, lon]: [number, number], phi: number, theta: number) {
  const a = (lat * Math.PI) / 180, o = (lon * Math.PI) / 180 - Math.PI;
  const x = -Math.cos(a) * Math.cos(o), y = Math.sin(a), z = Math.cos(a) * Math.sin(o);
  const c = Math.cos(theta), d = Math.cos(phi), e = Math.sin(theta), f = Math.sin(phi);
  return [d * x + f * z, -(f * e * x + c * y - d * e * z), -f * c * x + e * y + d * c * z] as const;
}

export function Globe({ spots, focus, onPick }: { spots: Spot[]; focus: [number, number] | null; onPick: (code: string) => void }) {
  const globe = useRef<HTMLCanvasElement>(null), beams = useRef<HTMLCanvasElement>(null);
  const names = useRef(new Map<string, HTMLButtonElement>());
  // Read by the drawing loop, so a new pick never rebuilds the globe.
  const now = useRef({ spots, focus });
  now.current = { spots, focus };
  const spin = useRef({ phi: focus ? facing(focus)[0] : 3.2, theta: 0.25, drag: null as number | null, over: false });

  useEffect(() => {
    const canvas = globe.current!, over = beams.current!;
    try {
      if (!canvas.getContext('webgl2') && !canvas.getContext('webgl')) return;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const small = matchMedia('(max-width: 900px), (pointer: coarse)').matches;
      const dpr = Math.min(devicePixelRatio, small ? 1.6 : 2);
      let width = canvas.offsetWidth;
      const sized = new ResizeObserver(() => { width = canvas.offsetWidth; });
      sized.observe(canvas);
      const pen = over.getContext('2d')!;

      const draw = (t: number) => {
        const s = spin.current, px = Math.round(width * dpr), half = width / 2, unit = width / 420;
        if (over.width !== px) over.width = over.height = px;
        pen.setTransform(dpr, 0, 0, dpr, 0, 0);
        pen.clearRect(0, 0, width, width);
        const most = Math.max(1, ...now.current.spots.map((m) => m.n));
        const taken: [number, number, number, number][] = [];
        // The chosen one first, then the busiest: they get the room for their flags.
        [...now.current.spots].sort((a, b) => +b.active - +a.active || b.n - a.n).forEach((m, i) => {
          const [x, y, z] = project(m.at, s.phi, s.theta), label = names.current.get(m.code);
          const seen = Math.min(1, Math.max(0, (z - 0.08) / 0.22));
          if (!seen) { if (label) label.style.visibility = 'hidden'; return; }
          const bx = half + x * R * half, by = half + y * R * half;
          const rise = 1.03 + 0.12 * (m.n / most) + (m.active ? 0.03 : 0);
          const tx = half + x * R * half * rise, ty = half + y * R * half * rise - 4;
          pen.globalAlpha = seen;
          const ring = (r: number, alpha: number) => {
            pen.beginPath();
            pen.ellipse(bx, by, r * Math.max(0.25, z), r, Math.atan2(y, x), 0, TURN);
            pen.strokeStyle = `rgba(150,175,255,${alpha})`;
            pen.lineWidth = 1.25;
            pen.stroke();
          };
          ring(6 * unit, 0.9);
          if (!calm) { const beat = (t / 1800 + i * 0.27) % 1; ring((6 + 14 * beat) * unit, 0.55 * (1 - beat)); }
          const nx = -(ty - by), ny = tx - bx, long = Math.hypot(nx, ny) || 1, wide = 3.5 * unit;
          const light = pen.createLinearGradient(bx, by, tx, ty);
          light.addColorStop(0, 'rgba(111,141,255,0)');
          light.addColorStop(1, 'rgba(220,230,255,0.95)');
          pen.fillStyle = light;
          pen.beginPath();
          pen.moveTo(bx + (nx / long) * wide, by + (ny / long) * wide);
          pen.lineTo(tx, ty);
          pen.lineTo(bx - (nx / long) * wide, by - (ny / long) * wide);
          pen.fill();
          const glow = pen.createRadialGradient(tx, ty, 0, tx, ty, 9 * unit);
          glow.addColorStop(0, '#fff');
          glow.addColorStop(0.3, 'rgba(145,170,255,0.9)');
          glow.addColorStop(1, 'rgba(111,141,255,0)');
          pen.fillStyle = glow;
          pen.beginPath();
          pen.arc(tx, ty, 9 * unit, 0, TURN);
          pen.fill();
          pen.globalAlpha = 1;
          if (!label) return;
          const w = label.offsetWidth, h = label.offsetHeight, left = Math.min(width - w, Math.max(0, tx - w / 2));
          const top = [ty - h - 6, ty + 10].map((v) => Math.min(width - h, Math.max(0, v)))
            .find((v) => !taken.some(([a, b, c, d]) => left < a + c && left + w > a && v < b + d && v + h > b));
          if (top === undefined) { label.style.visibility = 'hidden'; return; }
          taken.push([left, top, w, h]);
          label.style.visibility = 'visible';
          // Near an edge the pill opens inwards.
          label.dataset.side = tx < width * 0.28 ? 'left' : tx > width * 0.72 ? 'right' : 'mid';
          label.style.opacity = String(seen);
          label.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0)`;
        });
      };

      let last = performance.now();
      const earth = createGlobe(canvas, {
        devicePixelRatio: dpr, width: width * dpr, height: width * dpr, phi: spin.current.phi, theta: spin.current.theta,
        dark: 1, diffuse: 1.6, mapSamples: small ? 14000 : 18000, mapBrightness: 5,
        baseColor: [0.3, 0.3, 0.36], markerColor: [0.44, 0.55, 1], glowColor: [0.1, 0.16, 0.36], markers: [],
        onRender: (state) => {
          const s = spin.current, to = now.current.focus, t = performance.now();
          // The same speed on a 60 Hz phone and a 144 Hz screen.
          const step = Math.min(3, (t - last) / 16.7);
          last = t;
          if (s.drag === null) {
            if (to) {
              const [phi, theta] = facing(to);
              const gap = ((((phi - s.phi) % TURN) + TURN + Math.PI) % TURN) - Math.PI, ease = calm ? 1 : 1 - Math.pow(0.93, step);
              s.phi += gap * ease; s.theta += (theta - s.theta) * ease;
            } else if (!calm && !s.over) s.phi += 0.0028 * step;
          }
          state.phi = s.phi; state.theta = s.theta; state.width = width * dpr; state.height = width * dpr;
          draw(t);
        },
      });
      canvas.style.opacity = '1';
      return () => { sized.disconnect(); earth.destroy(); };
    } catch (error) {
      report('App', 'drawing the globe', error);
    }
  }, []);

  const end = () => { spin.current.drag = null; };
  return (
    <div className="adm-earth">
      <canvas ref={globe} className="adm-sphere" aria-hidden="true"
        onPointerDown={(e) => { spin.current.drag = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { const s = spin.current; if (s.drag === null) return; s.phi += (e.clientX - s.drag) / 180; s.drag = e.clientX; }}
        onPointerUp={end} onPointerCancel={end} />
      <canvas ref={beams} className="adm-beams" aria-hidden="true" />
      {spots.map((m) => (
        <button type="button" key={m.code} className="adm-place" aria-pressed={m.active} aria-label={`${m.name}, ${m.n.toLocaleString('en-GB')}`} onPointerEnter={() => { spin.current.over = true; }} onPointerLeave={() => { spin.current.over = false; }} onClick={() => onPick(m.code)}
          ref={(el) => { if (el) names.current.set(m.code, el); else names.current.delete(m.code); }}>
          <Flag code={m.code} />
          <span className="adm-pill" aria-hidden="true">{m.name}<b>{m.n.toLocaleString('en-GB')}</b></span>
        </button>
      ))}
    </div>
  );
}
