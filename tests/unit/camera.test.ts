import { describe, expect, it } from 'vitest';
import { framing } from '../../src/ui/camera';

const screen = { w: 1280, h: 800 }, room = 230;
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
/** Where the middle of a box lands on the screen. */
const middle = (v: { x: number; y: number; zoom: number }, b: { x: number; y: number; w: number; h: number }) => [
  Math.round((b.x + b.w / 2 - v.x) * v.zoom), Math.round((b.y + b.h / 2 - v.y) * v.zoom),
];

describe('the lesson camera', () => {
  it('comes 60% closer than the whole of a big diagram, on the shape being talked about', () => {
    const all = box(0, 0, 4000, 900), spot = box(3600, 300, 200, 100);
    const whole = framing(all, null, screen, room), near = framing(all, spot, screen, room);
    expect(whole.zoom).toBeCloseTo((1280 - 168) / 4000);
    expect(near.zoom).toBeCloseTo(whole.zoom * 1.6);
    // In the middle of the room left above the captions.
    expect(middle(near, spot)).toEqual([640, (800 - room) / 2]);
  });

  it('backs off for two shapes far apart, but never past the whole', () => {
    const all = box(0, 0, 4000, 900), whole = framing(all, null, screen, room);
    expect(framing(all, box(0, 0, 3000, 200), screen, room).zoom).toBeCloseTo((1280 - 168) / 3000);
    expect(framing(all, all, screen, room).zoom).toBeCloseTo(whole.zoom);
  });

  it('leaves a diagram that already reads at full size alone', () => {
    const all = box(0, 0, 600, 300);
    expect(framing(all, box(0, 0, 100, 60), screen, room)).toEqual(framing(all, null, screen, room));
  });
});
