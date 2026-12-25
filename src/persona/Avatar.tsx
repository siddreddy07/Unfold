import { BauhausAvatar } from '@winkfold/avatars/bauhaus';
import { PixelsAvatar } from '@winkfold/avatars/pixels';
import type { Face } from './types';

/** How many faces of each style a name offers. */
export const PICKS = 4;

/** The package makes an interactive face its own button. Ours sit in buttons, so it gives up its place in the tab order. */
const unfocus = (svg: SVGSVGElement | null) => svg?.removeAttribute('tabindex');

/**
 * A face drawn from the name, so the same name and choice always give the same one.
 * An interactive one leans after the pointer and squashes when clicked.
 */
export function FaceArt({ name, face, size, live = false, interactive = false }: { name: string; face: Face; size: number; live?: boolean; interactive?: boolean }) {
  const Art = face.style === 'pixels' ? PixelsAvatar : BauhausAvatar;
  const seed = `${name.trim().toLowerCase() || 'teacher'}${face.pick ? ` ${face.pick + 1}` : ''}`;
  // A still face cannot react, so an interactive one moves while the pointer is on it.
  return <Art ref={unfocus} name={seed} size={size} shape="squircle" interactive={interactive} motion={live ? 'always' : interactive ? 'hover' : 'off'} role="none" aria-hidden="true" />;
}

/** How solid the face gets by the end of each stage. */
const SOLID = { checking: 0.4, transcribing: 0.7, style: 0.95 } as const;

/** A face that fills in while its teacher is being learned. */
export function LearningArt({ name, face, size, stage }: { name: string; face: Face; size: number; stage: keyof typeof SOLID }) {
  return (
    <span className="learning" style={{ opacity: SOLID[stage] }} role="progressbar" aria-label={`Learning ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={SOLID[stage] * 100}>
      <FaceArt name={name} face={face} size={size} interactive />
    </span>
  );
}
