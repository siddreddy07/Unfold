import { Fragment, useEffect, useState } from 'react';
// One hand-made set: 24 grid, 1.7 stroke, currentColor. Lines lean slightly, like the board's own.
const PATHS = {
  font: 'M4 19l6-14h1.500l6 14M6.200 14h9.100M19 5v6M16 8h6',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9.500V13l2.500 1.500M9.500 2.500h5M12 2.500V5M18.500 6.500L20 5',
  hide: 'M3 3l18 18M10.5 6.1Q11.2 6 12 6c5 0 8 4 9 6q-.8 1.6-2.3 3.1M6.6 7.6Q4.200 9.300 3 12c1 2 4 6 9 6q2 0 3.600-.700M9.900 9.900a3 3 0 004.200 4.200',
  teacher: 'M2.500 9.500L12 5l9.500 4.500L12 14zM6.500 11.800V16c2.800 2.700 8.200 2.700 11 0v-4.200M21.500 9.500v5',
  select: 'M6 3.5l12.5 9.2-6 .8-3 6z',
  hand: 'M8 12V6.2a1.4 1.4 0 012.8 0V11m0-6a1.4 1.4 0 012.8 0v6m0-4.7a1.4 1.4 0 012.8 0V12m0-3a1.4 1.4 0 012.8 0v5.2c0 3.6-2.6 6.3-6.2 6.3-3 0-4.4-1.4-6-4L4.6 13a1.4 1.4 0 012.3-1.5L8 13',
  free: 'M4 20l1.2-4.6L16.4 4.2a2 2 0 012.9.1l.4.4a2 2 0 010 2.9L8.600 18.800zM14.5 6.200l3.3 3.3',
  rect: 'M4.2 5.8l15.6-.5.3 12.9-15.8.4z',
  ellipse: 'M12.3 3.9c4.9 0 8.3 3.5 8.2 8.200-.1 4.8-3.8 8.100-8.600 8-4.700-.1-8.300-3.500-8.200-8.200.100-4.600 3.500-8 8.400-8z',
  diamond: 'M12.2 3.200l8.6 8.9-8.800 8.700-8.800-8.8z',
  line: 'M5 19.2L19 4.8',
  arrow: 'M5 19L18.500 5.500M9.500 5.200l9.3-.2-.2 9.4',
  text: 'M5 7V5h14v2M12 5.200V19M9 19h6',
  eraser: 'M8.5 19.500L3.800 14.8a1.6 1.6 0 010-2.3l8.7-8.7a1.6 1.6 0 012.3 0l5.400 5.4a1.6 1.6 0 010 2.3L12.200 19.500zM8 8.500l7.500 7.500M8.500 19.500H20',
  undo: 'M9 5L4.5 9.5 9 14M5 9.500h9.500a5 5 0 010 10H11',
  redo: 'M15 5l4.500 4.5L15 14M19 9.500H9.500a5 5 0 000 10H13',
  boards: 'M4 5h7v6H4zM13.5 5H20v9h-6.5zM4 13.5h7V19H4zM13.5 16.5H20V19h-6.500z',
  export: 'M12 15V4.500M7.500 8.500L12 4l4.500 4.500M5 14v5.500h14V14',
  camera: 'M3.5 8h4l1.700-2.500h5.600L16.500 8h4v11h-17zM12 16.200a3.200 3.200 0 100-6.400 3.200 3.200 0 000 6.400z',
  sliders: 'M4 8h9m4 0h3M4 16h3m4 0h9M15 5.800v4.400M9 13.800v4.400',
  help: 'M9 9.200a3 3 0 115 2.200c-1.200.9-2 1.400-2 3M12 18.200v.100',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l.800 12.500h8.400L17 7M10 10.500v5.500M14 10.500v5.500',
  copy: 'M8.500 8.500h11v11h-11zM15.500 8.500v-4h-11v11h4',
  grid: 'M5 5h.100M12 5h.100M19 5h.100M5 12h.100M12 12h.100M19 12h.100M5 19h.100M12 19h.100M19 19h.100',
  sound: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4zM15.500 9a4 4 0 010 6M18 6.500a8 8 0 010 11',
  mute: 'M4 9.500h3.500L12 5.500v13l-4.500-4H4zM16 9.500l5 5M21 9.500l-5 5',
  play: 'M8 5.500l10.500 6.500L8 18.500z',
  pause: 'M8.500 5.500v13M15.500 5.500v13',
  back: 'M17.500 6l-8 6 8 6zM6.500 6v12',
  forward: 'M6.500 6l8 6-8 6zM17.500 6v12',
  refresh: 'M19.500 12a7.500 7.500 0 11-2.400-5.500M19.500 4v4.500H15',
  captions: 'M3.5 5.500h17v13h-17zM7 11.500h4M13.500 11.500H17M7 15h7M16.500 15h.500',
  chevron: 'M7 14.500L12 9.500l5 5',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  edit: 'M4.500 19.500l1-4L16 5a2 2 0 013 3L8.500 18.500zM14 7l3 3',
  upload: 'M12 4v11M7.500 10.500L12 15l4.500-4.500M5 19.500h14',
} as const;

/** What a button does and the key for it, shown on hover or keyboard focus. */
export function Tip({ name, keys }: { name: string; keys?: string }) {
  return <span className="tip" aria-hidden="true">{name}{keys && <kbd>{keys}</kbd>}</span>;
}

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"
      strokeWidth={name === 'grid' ? 2.4 : 1.7} strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}

/* Provider marks from @lobehub/icons-static-svg (MIT). The logos belong to their owners and only say who answered. */
const MARKS: Record<string, string> = {
  // These three are the brands' logos, from LobeHub's icon set (MIT). Edge voices carry Microsoft's.
  Edge: 'M11.49 2H2v9.492h9.492V2h-.002zM22 2h-9.492v9.492H22V2zM11.49 12.508H2V22h9.492v-9.492h-.002zM22 12.508h-9.492V22H22v-9.492z',
  ElevenLabs: 'M5 0h5v24H5V0zM14 0h5v24h-5V0z',
  // Traced from Deepgram's own logo.
  Deepgram: 'M2.52 2.46L5.59 2.88L8.15 2.88L11.49 2.48L13.35 2.48L14.55 2.67L15.85 3.03L17.47 3.78L18.79 4.72L20.08 6.08L21.09 7.82L21.73 9.73L22 12.31L21.73 14.3L21.1 16.13L20.16 17.74L19.18 18.92L17.86 19.96L16.85 20.52L15.36 21.09L13.65 21.45L11.09 21.45L7.46 21.05L5 21.15L2.74 21.54L2.46 21.43L2.01 20.21L2.03 19.85L3.8 19.16L4.74 18.43L5.35 17.28L5.59 16.04L5.59 8.08L5.44 7.06L5.1 6.12L4.34 5.21L3.82 4.84L2.21 4.29L2 4.11L2.21 3.13zM12.01 4.58L11.05 4.8L10.28 5.21L9.52 6.12L9.1 7.27L8.84 9.36L8.84 14.67L9.02 16.35L9.19 17.07L9.72 18.2L10.7 19.09L11.35 19.33L12.67 19.48L13.87 19.31L14.6 19.06L15.4 18.68L16.33 17.94L17.09 16.93L17.72 15.49L18.17 13.19L18.17 10.84L17.9 9.14L17.09 7.1L16.04 5.8L15.42 5.33L14.27 4.81L12.86 4.55z',
  Groq: 'M12.036 2c-3.853-.035-7 3-7.036 6.781-.035 3.782 3.055 6.872 6.908 6.907h2.42v-2.566h-2.292c-2.407.028-4.38-1.866-4.408-4.23-.029-2.362 1.901-4.298 4.308-4.326h.1c2.407 0 4.358 1.915 4.365 4.278v6.305c0 2.342-1.944 4.25-4.323 4.279a4.375 4.375 0 01-3.033-1.252l-1.851 1.818A7 7 0 0012.029 22h.092c3.803-.056 6.858-3.083 6.879-6.816v-6.5C18.907 4.963 15.817 2 12.036 2z',
  OpenCode: 'M16 6H8v12h8V6zm4 16H4V2h16v20z',
  Gemini: 'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z',
  OpenRouter: 'M18.654 3.87a5.087 5.087 0 110 10.174L23.7 19.09c.64.641.187 1.737-.72 1.737H8.48a8.479 8.479 0 010-16.958h10.175zM8.479 7.26a5.087 5.087 0 100 10.176 5.087 5.087 0 000-10.175z',
  Claude: 'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z',
  OpenAI: 'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z',
};
export function ProviderMark({ name, size = 13 }: { name: string; size?: number }) {
  return (
    <span className="mark" role="img" aria-label={name} title={name}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true"><path d={MARKS[name]} /></svg>
    </span>
  );
}

/** Just outside the logo's three folded panels, from the top left and round. */
const EDGE = 'M2 3L25 8L39 2L62 6.5V42L39 38L25 44L2 39.5Z';
/** The logo's panels in its own colours (keep them as in `public/mark.svg`), drawn narrower to sit in the player. */
const PANELS: [path: string, from: string, to: string, run: [number, number, number, number]][] = [
  ['M5 7L25 11V41L5 37Z', '#c9d8ff', '#5d82e6', [0, 0, 1, 1]],
  ['M25 11L39 5V35L25 41Z', '#0c1f62', '#2249b8', [0, 1, 1, 0]],
  ['M39 5L59 9V39L39 35Z', '#3763da', '#132f88', [0, 0, 0, 1]],
];

/**
 * A lesson's progress run round the logo, which holds who wrote the script × who speaks it.
 * With no value there is nothing to measure yet, and a stretch of the edge runs round.
 */
export function Folds({ wrote, speaks, value, silent }: { wrote: string; speaks: string; value?: number; silent?: boolean }) {
  const done = (value ?? 0.25) * 100;
  return (
    <span className="folds" data-spin={value === undefined || undefined}>
      <svg viewBox="0 0 64 46" aria-hidden="true">
        {PANELS.map(([path, from, to, [x1, y1, x2, y2]], i) => (
          <Fragment key={path}>
            <linearGradient id={`fold-${i}`} x1={x1} y1={y1} x2={x2} y2={y2}><stop stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient>
            <path d={path} fill={`url(#fold-${i})`} />
          </Fragment>
        ))}
        <path className="track" d={EDGE} />
        <path className="arc" d={EDGE} pathLength="100" strokeDasharray={`${done} ${100 - done}`} />
      </svg>
      <ProviderMark name={wrote} size={12} />
      <i aria-hidden="true">×</i>
      <span className="speaker" data-silent={silent || undefined}><ProviderMark name={speaks} size={12} /></span>
    </span>
  );
}

/** The provider's mark inside a ring. The ring shows a share, or turns while there is nothing to measure yet. */
export function Ring({ name, value, size = 40 }: { name: string; value?: number; size?: number }) {
  return (
    <span className="ring" data-spin={value === undefined || undefined} style={{ width: size, height: size }}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="16" />
        <circle className="arc" cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${(value ?? 0.25) * 100} 100`} />
      </svg>
      <ProviderMark name={name} size={Math.round(size * 0.4)} />
    </span>
  );
}

/** The Unfold logo inside a ring, for something of the app's own that is on its way. Turns with no value. */
export function LogoRing({ value, size = 40 }: { value?: number; size?: number }) {
  return (
    <span className="ring logo-ring" data-spin={value === undefined || undefined} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 36 36">
        <circle cx="18" cy="18" r="16" />
        <circle className="arc" cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${(value ?? 0.25) * 100} 100`} />
      </svg>
      <img src={`${import.meta.env.BASE_URL}mark.svg`} alt="" width={Math.round(size * 0.55)} />
    </span>
  );
}

/** A running stopwatch, counting from when it appears. */
export function Elapsed() {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const from = performance.now(), t = setInterval(() => setMs(performance.now() - from), 100);
    return () => clearInterval(t);
  }, []);
  const s = Math.floor(ms / 1000);
  // Hidden from screen readers: a status line must not be read out ten times a second.
  return <span className="elapsed" aria-hidden="true"><Icon name="timer" size={12} />{ms < 10_000 ? `${(ms / 1000).toFixed(1)} s` : s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}
