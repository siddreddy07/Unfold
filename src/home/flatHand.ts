/**
 * The flat hand on the homepage and in the docs, as layers of SVG paths, so a canvas and an SVG draw the
 * same one. A pose is 21 joints in a box about 100 wide: wrist, then thumb to little finger.
 */
export type Pose = [number, number][];
export interface Layer { d: string; stroke: string; width: number; fill?: string }

const SKIN = '#e9e6e0', EDGE = '#4b4d58', NAIL = '#fbf9f5', CUFF = '#2449b8', CUFF_EDGE = '#7ea2ff';
const open = (y: number): Pose => [[50, 100], [34, 88], [24, 76], [16, 66], [10, 57], [38, 62], [34, 44], [32, 32], [30, 20], [50, 60], [50, 40], [50, y + 13], [50, y], [61, 62], [64, 44], [66, 32], [68, 21], [71, 68], [77, 54], [80, 45], [83, 36]];

export const POSES: Record<'point' | 'pinch' | 'palm', Pose> = {
  point: [[50, 100], [36, 88], [32, 76], [40, 70], [50, 68], [38, 62], [34, 44], [32, 30], [30, 17], [50, 60], [52, 50], [53, 60], [52, 70], [61, 62], [63, 53], [63, 63], [62, 72], [71, 68], [73, 61], [72, 70], [70, 76]],
  // Thumb and first finger meet in a ring and the others stand clear, so it reads as a pinch even when small.
  pinch: [[50, 100], [34, 88], [21, 78], [12, 65], [15, 50], [38, 62], [28, 47], [19, 42], [15, 50], [50, 60], [50, 41], [51, 29], [53, 19], [61, 62], [65, 45], [68, 35], [71, 26], [71, 68], [77, 55], [81, 47], [85, 39]],
  palm: open(14),
};

/** Back to front, each with its thickness: little, ring, middle, first finger, thumb. */
const FINGERS: [number[], number][] = [[[17, 18, 19, 20], 11.5], [[13, 14, 15, 16], 13], [[9, 10, 11, 12], 13.5], [[5, 6, 7, 8], 13.5], [[1, 2, 3, 4], 15]];
const TAPER = [1, 0.92, 0.82];
const EDGE_WIDTH = 2.4;

export function handLayers(pose: Pose): Layer[] {
  const line = (...points: number[][]) => `M${points.join('L')}`;
  const rim: Pose = [[37, 102], pose[1], pose[2], pose[5], pose[9], pose[13], pose[17], [70, 88], [64, 102]];
  const palm = `M${rim[0]}${rim.slice(1, -1).map((q, i) => `Q${q} ${(q[0] + rim[i + 2][0]) / 2},${(q[1] + rim[i + 2][1]) / 2}`).join('')}L${rim[rim.length - 1]}`;
  const layers: Layer[] = [
    { d: palm, stroke: EDGE, width: EDGE_WIDTH * 2, fill: SKIN },
    { d: `${palm}Z`, stroke: 'none', width: 0, fill: SKIN },
  ];
  for (const [joints, wide] of FINGERS) {
    const bones = joints.map((i) => pose[i]), [a, b] = bones;
    // The fill runs on into the palm, so no outline is left across the knuckle.
    const back = [a[0] + (a[0] - b[0]) * 0.3, a[1] + (a[1] - b[1]) * 0.3];
    TAPER.forEach((k, i) => layers.push({ d: line(bones[i], bones[i + 1]), stroke: EDGE, width: wide * k + EDGE_WIDTH * 2 }));
    layers.push({ d: line(back, a), stroke: SKIN, width: wide });
    TAPER.forEach((k, i) => layers.push({ d: line(bones[i], bones[i + 1]), stroke: SKIN, width: wide * k }));
    // A nail on a finger that is stretched out; a folded one shows none.
    const tip = bones[3], under = bones[2];
    if (Math.hypot(tip[0] - a[0], tip[1] - a[1]) > 30) {
      const length = Math.hypot(tip[0] - under[0], tip[1] - under[1]) || 1;
      const along = (k: number) => [tip[0] + ((under[0] - tip[0]) / length) * k, tip[1] + ((under[1] - tip[1]) / length) * k];
      layers.push({ d: line(along(-0.5), along(4)), stroke: NAIL, width: wide * 0.42 });
    }
  }
  layers.push({ d: 'M35,101L66,101L68,115L33,115Z', stroke: CUFF_EDGE, width: 2, fill: CUFF });
  return layers;
}
