/**
 * The lesson's camera. A diagram too big to read on one screen is looked at closer while it is
 * explained, moving to whatever is being talked about.
 */
import { useEffect, useRef } from 'react';
import { animate } from 'motion';
import type { Editor } from '../editor/editor';
import { unionBounds } from '../shapes/geometry';
import type { View } from '../storage/db';
import type { Box, El } from '../shapes/types';

/** How much closer than "the whole diagram" the lesson looks. */
const CLOSER = 1.6;
/** Nearer than this and the words get no easier to read. */
const MOST = 1.25;
/** Screen kept clear: the margins of `editor.fit`, and the captions and player below. */
const SIDES = 168, TOP = 120;

/**
 * The view for one sentence: `spot` is what it talks about (none for the big picture), `bottom` the
 * height the captions take. A diagram that fits at full size is never zoomed past that fit.
 */
export function framing(all: Box, spot: Box | null, screen: { w: number; h: number }, bottom: number): { x: number; y: number; zoom: number } {
  const fits = (b: Box) => Math.min((screen.w - SIDES) / (b.w || 1), (screen.h - TOP - bottom) / (b.h || 1));
  const whole = Math.min(2, Math.max(0.1, fits(all)));
  const big = whole < 1;
  const at = big && spot ? spot : all;
  // Two shapes far apart are both kept in sight, so the camera backs off for them, never past the whole.
  const zoom = at === all ? whole : Math.max(whole, Math.min(MOST, whole * CLOSER, fits(at)));
  return { zoom, x: at.x + at.w / 2 - screen.w / 2 / zoom, y: at.y + at.h / 2 - (screen.h - bottom) / 2 / zoom };
}

const visible = (editor: Editor, b: Box, bottom: number) => {
  const a = editor.toScreen({ x: b.x, y: b.y }), z = editor.toScreen({ x: b.x + b.w, y: b.y + b.h });
  return a.x >= 0 && a.y >= 56 && z.x <= editor.size.w && z.y <= editor.size.h - bottom;
};

/**
 * Moves the view as the lesson goes: only when the sentence changes, so panning is never fought, and
 * a hand on the board stops a move under way. Closing the lesson gives back the view from before.
 */
export function useCamera(editor: Editor, on: boolean, sentence: string, spots: El[], diagram: El[], bottom: number) {
  /** Where the person was looking, and on which board. */
  const home = useRef<{ view: View; board: number }>();
  /** The view the camera itself last set. Anything else means the person has moved. */
  const set = useRef<View>();
  const moving = useRef<{ stop(): void }>();

  const move = (to: { x: number; y: number; zoom: number }) => {
    moving.current?.stop();
    const from = editor.view, { w, h } = editor.size;
    const centre = (v: { x: number; y: number; zoom: number }) => ({ x: v.x + w / 2 / v.zoom, y: v.y + h / 2 / v.zoom });
    const a = centre(from), b = centre(to);
    set.current = from;
    const step = (t: number) => {
      if (editor.view !== set.current) return moving.current?.stop();
      // Zoom is multiplied, not added, so it feels even all the way.
      const zoom = from.zoom * (to.zoom / from.zoom) ** t;
      set.current = editor.look({ zoom, x: a.x + (b.x - a.x) * t - w / 2 / zoom, y: a.y + (b.y - a.y) * t - h / 2 / zoom });
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return step(1);
    moving.current = animate(0, 1, { duration: 0.7, ease: [0.32, 0.72, 0, 1], onUpdate: step });
  };

  useEffect(() => {
    if (!on) {
      const was = home.current;
      home.current = undefined;
      // Only if the camera moved them, and they have not moved since.
      if (was && was.board === editor.opened && editor.view === set.current) move(was.view);
      return;
    }
    if (!home.current) {
      moving.current?.stop();
      set.current = undefined;
      home.current = { view: editor.view, board: editor.opened };
    }
    const all = unionBounds(diagram), spot = unionBounds(spots);
    if (!all) return;
    const to = framing(all, spot, editor.size, bottom);
    // A small diagram is left where it is unless the shape being talked about is out of sight.
    const small = framing(all, null, editor.size, bottom).zoom >= 1;
    if (small && (!spot || visible(editor, spot, bottom))) return;
    move(to);
  }, [on, sentence]); // eslint-disable-line react-hooks/exhaustive-deps
}
