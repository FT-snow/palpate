export type Point = { x: number; y: number; z: number };
export type Pose = "pinch" | "point" | "open" | "blade" | "fist" | "none";

export type Hand = {
  pose: Pose;
  /** Mirrored screen position, 0 to 1. */
  palm: { x: number; y: number };
  cursor: { x: number; y: number };
  /** Direction of the fingers on screen, in radians, 0 pointing up. */
  tilt: number;
};

export type Action =
  | { type: "idle" }
  | { type: "rotate"; dx: number; dy: number }
  | { type: "zoom"; factor: number; roll: number }
  | { type: "point"; x: number; y: number }
  | { type: "grab"; phase: "start" | "move"; x: number; y: number }
  | { type: "explode" }
  | { type: "restore" }
  | { type: "slice"; x: number; y: number; tilt: number };

const dist = (a: Point, b: Point, aspect: number) => Math.hypot((a.x - b.x) * aspect, a.y - b.y, (a.z - b.z) * aspect);

/** Reads one hand's 21 landmarks. `wasPinching` widens the pinch threshold so it does not flicker. */
export function readHand(lm: Point[], aspect: number, wasPinching: boolean): Hand {
  const d = (a: number, b: number) => dist(lm[a], lm[b], aspect);
  const size = Math.max(d(0, 9), d(5, 17) * 1.2, 1e-4);
  const extended = [
    [8, 6, 5],
    [12, 10, 9],
    [16, 14, 13],
    [20, 18, 17],
  ].map(([tip, pip, mcp]) => d(tip, 0) > d(pip, 0) * 1.08 && d(tip, mcp) > size * 0.45);
  const count = extended.filter(Boolean).length;
  const pinch = d(4, 8) / size < (wasPinching ? 0.42 : 0.26);

  let pose: Pose = "none";
  // A fist also brings thumb and index together, so a pinch needs the index tip away from the palm.
  if (pinch && d(8, 5) > size * 0.4 && d(8, 0) > size * 0.95) pose = "pinch";
  else if (count === 0) pose = "fist";
  else if (extended[0] && count === 1) pose = "point";
  else if (count === 4) {
    const gaps = (d(8, 12) + d(12, 16) + d(16, 20)) / 3 / size;
    pose = gaps < 0.27 ? "blade" : gaps > 0.31 ? "open" : "none";
  }

  const palmX = (lm[0].x + lm[5].x + lm[17].x) / 3;
  const palmY = (lm[0].y + lm[5].y + lm[17].y) / 3;
  const tip = pose === "pinch" ? { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 } : lm[8];
  return {
    pose,
    palm: { x: 1 - palmX, y: palmY },
    cursor: { x: 1 - tip.x, y: tip.y },
    tilt: Math.atan2(-(lm[12].x - lm[0].x) * aspect, -(lm[12].y - lm[0].y)),
  };
}

const HOLD_MS: Record<Pose, number> = { pinch: 50, none: 90, point: 120, open: 220, blade: 220, fist: 450 };
const POINT_MEMORY_MS = 700;

/** Turns per-frame hand readings into one action, holding each new pose briefly before trusting it. */
export class GestureMachine {
  private candidate: Pose = "none";
  private since = 0;
  private pose: Pose = "none";
  private lastPointAt = -Infinity;
  private lastPoint = { x: 0.5, y: 0.5 };
  private grabbing = false;
  private last: { x: number; y: number } | null = null;
  private span: { length: number; angle: number } | null = null;

  /** `canGrab` says whether a part is under the pointer. */
  update(hands: Hand[], now: number, canGrab: boolean, aspect = 4 / 3): Action {
    if (hands.length === 2 && hands.every((h) => h.pose === "pinch")) {
      const [a, b] = [...hands].sort((p, q) => p.cursor.x - q.cursor.x);
      const dx = (b.cursor.x - a.cursor.x) * aspect;
      const dy = b.cursor.y - a.cursor.y;
      const next = { length: Math.max(0.04, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
      const previous = this.span ?? next;
      this.release();
      this.span = next;
      return { type: "zoom", factor: next.length / previous.length, roll: next.angle - previous.angle };
    }
    this.span = null;

    const hand = hands.find((h) => h.pose === "pinch") ?? hands.find((h) => h.pose !== "none") ?? hands[0];
    if (!hand) {
      this.release();
      this.pose = this.candidate = "none";
      return { type: "idle" };
    }

    if (hand.pose !== this.candidate) {
      this.candidate = hand.pose;
      this.since = now;
    }
    if (now - this.since >= HOLD_MS[hand.pose] && this.pose !== this.candidate) {
      this.release();
      this.pose = this.candidate;
      if (this.pose === "pinch") this.grabbing = canGrab && now - this.lastPointAt < POINT_MEMORY_MS;
    }
    // While a new pose is settling, do nothing rather than act on the old one.
    if (this.pose !== hand.pose) return { type: "idle" };

    switch (this.pose) {
      case "pinch": {
        const { x, y } = hand.cursor;
        const previous = this.last;
        this.last = { x, y };
        if (this.grabbing) {
          return previous
            ? { type: "grab", phase: "move", x, y }
            : { type: "grab", phase: "start", ...this.lastPoint };
        }
        return { type: "rotate", dx: previous ? x - previous.x : 0, dy: previous ? y - previous.y : 0 };
      }
      case "point":
        this.lastPointAt = now;
        this.lastPoint = hand.cursor;
        return { type: "point", ...hand.cursor };
      case "open":
        return { type: "explode" };
      case "fist":
        return { type: "restore" };
      case "blade":
        return { type: "slice", ...hand.palm, tilt: hand.tilt };
      default:
        return { type: "idle" };
    }
  }

  private release() {
    this.last = null;
    this.grabbing = false;
  }
}

/** One Euro filter: steady when the hand is still, quick when it moves. */
export class Smoother {
  private value: number[] | null = null;
  private speed: number[] = [];
  private at = 0;

  constructor(
    private minCutoff = 1.6,
    private beta = 6,
  ) {}

  next(input: number[], now: number) {
    if (!this.value || now - this.at > 400) {
      this.value = [...input];
      this.speed = input.map(() => 0);
      this.at = now;
      return this.value;
    }
    const dt = Math.max(1e-3, (now - this.at) / 1000);
    this.at = now;
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    this.value = this.value.map((v, i) => {
      this.speed[i] += alpha(1) * ((input[i] - v) / dt - this.speed[i]);
      return v + alpha(this.minCutoff + this.beta * Math.abs(this.speed[i])) * (input[i] - v);
    });
    return this.value;
  }
}
