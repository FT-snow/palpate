import type { Point } from "./gestures";

/** A posable hand: enough to stand in for the camera's 21 landmarks in the demo and the tests. */
export type HandShape = {
  /** 0 straight to 1 curled, for index, middle, ring and little finger. */
  curl: [number, number, number, number];
  /** 0 fingers together to 1 fingers wide. */
  spread: number;
  /** 0 out to the side, 1 folded over the fingers. */
  thumb: number;
  /** 0 to 1: brings thumb and index tip together. */
  pinch: number;
};

export const SHAPES = {
  open: { curl: [0, 0, 0, 0], spread: 1, thumb: 0, pinch: 0 },
  blade: { curl: [0, 0, 0, 0], spread: 0, thumb: 0.45, pinch: 0 },
  fist: { curl: [1, 1, 1, 1], spread: 0.1, thumb: 1, pinch: 0 },
  point: { curl: [0, 1, 1, 1], spread: 0.2, thumb: 1, pinch: 0 },
  pinch: { curl: [0.25, 0.3, 0.4, 0.5], spread: 0.3, thumb: 0.3, pinch: 1 },
  rest: { curl: [0.45, 0.5, 0.55, 0.6], spread: 0.3, thumb: 0.4, pinch: 0 },
} satisfies Record<string, HandShape>;

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function blend(a: HandShape, b: HandShape, t: number): HandShape {
  return {
    curl: a.curl.map((c, i) => mix(c, b.curl[i], t)) as HandShape["curl"],
    spread: mix(a.spread, b.spread, t),
    thumb: mix(a.thumb, b.thumb, t),
    pinch: mix(a.pinch, b.pinch, t),
  };
}

const KNUCKLES = [
  [-0.27, 0.96],
  [0, 1],
  [0.23, 0.94],
  [0.44, 0.82],
];
const BONES = [
  [0.5, 0.3, 0.22],
  [0.55, 0.34, 0.24],
  [0.5, 0.32, 0.23],
  [0.4, 0.23, 0.2],
];
const LEAN = [
  [0.06, -0.24],
  [0, -0.02],
  [-0.05, 0.17],
  [-0.12, 0.38],
];

/** Joints in palm lengths: wrist at the origin, y towards the fingers, negative z towards the camera. */
export function joints(shape: HandShape): Point[] {
  const p = (x: number, y: number, z = 0): Point => ({ x, y, z });
  const lerp = (a: Point, b: Point, t: number) => p(mix(a.x, b.x, t), mix(a.y, b.y, t), mix(a.z, b.z, t));
  const out: Point[] = [p(0, 0)];
  const fingers = KNUCKLES.flatMap(([kx, ky], f) => {
    let at = p(kx, ky);
    const lean = mix(LEAN[f][0], LEAN[f][1], shape.spread) * (1 - shape.curl[f]);
    let bend = 0;
    const chain = [at];
    const bent = f === 0 ? Math.max(shape.curl[0], shape.pinch * 0.42) : shape.curl[f];
    BONES[f].forEach((length, b) => {
      bend += bent * [1.25, 1.75, 1.05][b];
      at = p(at.x + Math.sin(lean) * length * Math.cos(bend), at.y + Math.cos(lean) * length * Math.cos(bend), at.z - Math.sin(bend) * length);
      chain.push(at);
    });
    return chain;
  });
  const wide = [p(-0.3, 0.2, -0.04), p(-0.58, 0.46, -0.08), p(-0.82, 0.68, -0.1), p(-1.02, 0.9, -0.12)];
  const tucked = [p(-0.27, 0.24, -0.12), p(-0.42, 0.55, -0.26), p(-0.26, 0.8, -0.46), p(-0.02, 0.86, -0.52)];
  const tip = fingers[3];
  const touch = [p(-0.28, 0.24, -0.14), p(-0.5, 0.56, -0.34), lerp(p(-0.5, 0.56, -0.34), tip, 0.55), lerp(p(-0.5, 0.56, -0.34), tip, 0.95)];
  touch[2].x -= 0.08;
  wide.forEach((w, i) => out.push(lerp(lerp(w, tucked[i], shape.thumb), touch[i], shape.pinch)));
  return [...out, ...fingers];
}

/** The two landmark sets the detector would report for this hand. `x`, `y` place the palm in the unmirrored frame. */
export function landmarks(shape: HandShape, x: number, y: number, size: number, tilt: number, aspect: number, left = false) {
  const local = joints(shape).map((j) => ({ x: left ? -j.x : j.x, y: j.y - 0.6, z: j.z }));
  const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
  const turned = local.map((j) => ({ x: j.x * c - j.y * s, y: -(j.x * s + j.y * c), z: j.z }));
  return {
    image: turned.map((j) => ({ x: x + (j.x * size) / aspect, y: y + j.y * size, z: (j.z * size) / aspect })),
    world: turned.map((j) => ({ x: j.x * 0.09, y: j.y * 0.09, z: j.z * 0.09 })),
  };
}
