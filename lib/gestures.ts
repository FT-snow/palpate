export type Point = { x: number; y: number; z: number };
export type Pose = "pinch" | "point" | "open" | "blade" | "fist" | "none";

export type Hand = {
  /** Stays with the same physical hand from frame to frame. */
  id: number;
  pose: Pose;
  /** Mirrored screen position, 0 to 1. */
  palm: { x: number; y: number };
  cursor: { x: number; y: number };
  /** Direction of the fingers on screen, in radians, 0 pointing up. */
  tilt: number;
  /** Wrist to middle knuckle as a share of the frame height. Tells near from far. */
  size: number;
};

export type Action =
  | { type: "idle" }
  /** A frame that says nothing new: keep doing whatever was going on. */
  | { type: "hold" }
  | { type: "rotate"; dx: number; dy: number }
  | { type: "zoom"; factor: number; roll: number }
  | { type: "point"; x: number; y: number }
  | { type: "grab"; phase: "start" | "move"; x: number; y: number }
  | { type: "explode" }
  | { type: "restore" }
  | { type: "slice"; x: number; y: number; tilt: number };

const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

/**
 * Names the pose of one hand. Finger shape comes from `world`, the model's 3D joints, so it holds up
 * when the hand is tilted. Touching fingertips are checked in the image too, where depth can't blur them.
 * The limits were tuned on photos of real hands; see eval/README.md.
 */
export function readPose(image: Point[], world: Point[], aspect: number, wasPinching: boolean): Pose {
  const d = (a: number, b: number) => Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y, world[a].z - world[b].z);
  const flat = (a: number, b: number) => Math.hypot((image[a].x - image[b].x) * aspect, image[a].y - image[b].y);
  const size = d(0, 9) || 1e-6;
  const flatSize = Math.max(flat(0, 9), flat(5, 17) * 1.2, 1e-6);

  // 1 is a straight finger, about 0.45 is one curled into the palm.
  const [index, middle, ring, pinky] = FINGERS.map(([a, b, c, e]) => d(a, e) / (d(a, b) + d(b, c) + d(c, e)));
  const touching = flat(4, 8) / flatSize < (wasPinching ? 0.44 : 0.33) && d(4, 8) / size < (wasPinching ? 0.95 : 0.78);

  if (touching && index > 0.58 && d(8, 5) / size > 0.42 && d(8, 0) / size > 0.95) return "pinch";
  if (index > 0.86 && middle > 0.88 && ring > 0.88 && pinky > 0.87) {
    const gap = (d(8, 12) + d(12, 16) + d(16, 20)) / 3 / size;
    if (gap < 0.31) return "blade";
    return gap > 0.325 && d(4, 17) / size > 0.85 ? "open" : "none";
  }
  if (index > 0.87 && middle < 0.86 && ring < 0.84 && pinky < 0.86) return "point";
  if (index < 0.76 && middle < 0.72 && ring < 0.74 && pinky < 0.78 && d(4, 10) / size < 0.62) return "fist";
  return "none";
}

/** Below this share of the frame height a hand is too far away to read reliably. */
export const FAR = 0.055;

/** A hand hanging at someone's side, or far across the room, is not talking to us. */
export const isRaised = (tilt: number, size: number) => Math.abs(tilt) < 2 && size > FAR;

export function readHand(image: Point[], world: Point[], aspect: number, wasPinching: boolean, id = 0): Hand {
  const tilt = Math.atan2(-(image[12].x - image[0].x) * aspect, -(image[12].y - image[0].y));
  const size = Math.max(Math.hypot((image[0].x - image[9].x) * aspect, image[0].y - image[9].y), Math.hypot((image[5].x - image[17].x) * aspect, image[5].y - image[17].y) * 1.2);
  const pose = isRaised(tilt, size) ? readPose(image, world, aspect, wasPinching) : "none";
  const tip = pose === "pinch" ? { x: (image[4].x + image[8].x) / 2, y: (image[4].y + image[8].y) / 2 } : image[8];
  return {
    id,
    pose,
    palm: { x: 1 - (image[0].x + image[5].x + image[17].x) / 3, y: (image[0].y + image[5].y + image[17].y) / 3 },
    cursor: { x: 1 - tip.x, y: tip.y },
    tilt,
    size,
  };
}

/** How long a pose has to be seen before it acts. Harder to undo means longer. */
const HOLD_MS: Record<Pose, number> = { pinch: 60, point: 110, blade: 240, open: 300, fist: 620, none: 0 };
/** How long an active pose survives frames that disagree or show no hand. */
const GRACE_MS = 190;
/** Letting go of a pinch opens the hand, which must not read as a spread palm. */
const SETTLE_MS = 520;
const POINT_MEMORY_MS = 800;
/** Screen widths per second. Whole-hand poses only start from a hand that is fairly still. */
const STILL = 0.75;
const WHOLE_HAND: Pose[] = ["open", "fist", "blade"];

/** Turns per-frame hand readings into one action. */
export class GestureMachine {
  private pose: Pose = "none";
  private owner: number | null = null;
  private evidence: Partial<Record<Pose, number>> = {};
  private confirmedAt = -Infinity;
  private begunAt = 0;
  /** Hands that were zooming have to let go before they can turn the organ. */
  private spent = new Set<number>();
  private settleUntil = -Infinity;
  /** Opening a fist also passes through a pinch. */
  private noPinchUntil = -Infinity;
  private before = 0;
  private pointAt = -Infinity;
  private grabbing = false;
  private last: { x: number; y: number } | null = null;
  private palm: { x: number; y: number } | null = null;
  private pair: { length: number; angle: number } | null = null;
  private pairAt = -Infinity;
  private pairSince: number | null = null;

  /** `canGrab` says whether a part was just being pointed at. */
  update(hands: Hand[], now: number, canGrab: boolean, aspect = 4 / 3): Action {
    const dt = Math.min(120, Math.max(1, now - this.before));
    this.before = now;

    const zoom = this.zoom(hands, now, aspect);
    if (zoom) return zoom;

    for (const h of hands) if (h.pose !== "pinch") this.spent.delete(h.id);
    const hand = this.follow(hands.filter((h) => !this.spent.has(h.id)));
    if (!hand) return this.lapse(now);

    const speed = this.palm ? (Math.hypot((hand.palm.x - this.palm.x) * aspect, hand.palm.y - this.palm.y) / dt) * 1000 : 0;
    this.palm = { ...hand.palm };
    this.weigh(hand.pose, dt, speed, now);

    const ready = hand.pose !== "none" && hand.pose !== this.pose && (this.evidence[hand.pose] ?? 0) >= HOLD_MS[hand.pose];
    if (ready) this.begin(hand, now, canGrab);
    if (hand.pose !== this.pose || this.pose === "none") return this.lapse(now);

    this.confirmedAt = now;
    return this.act(hand, now);
  }

  /** Sticks with one hand while it is doing something, so a second hand can't take over. */
  private follow(hands: Hand[]) {
    const owner = hands.find((h) => h.id === this.owner);
    if (owner && (this.pose !== "none" || owner.pose !== "none")) return owner;
    const next = hands.find((h) => h.pose !== "none") ?? owner ?? hands[0];
    if (next && next.id !== this.owner && this.pose === "none") {
      this.owner = next.id;
      this.palm = null;
      this.evidence = {};
    }
    return next?.id === this.owner ? next : undefined;
  }

  private weigh(seen: Pose, dt: number, speed: number, now: number) {
    for (const pose of Object.keys(HOLD_MS) as Pose[]) {
      const had = this.evidence[pose] ?? 0;
      const blocked = (WHOLE_HAND.includes(pose) && (speed > STILL || (pose !== "fist" && now < this.settleUntil))) || (pose === "pinch" && now < this.noPinchUntil);
      if (pose !== seen) this.evidence[pose] = Math.max(0, had - dt * 2);
      else if (!blocked) this.evidence[pose] = Math.min(HOLD_MS[pose] + 100, had + dt);
    }
  }

  private begin(hand: Hand, now: number, canGrab: boolean) {
    const from = this.pose;
    this.end(now);
    this.pose = hand.pose;
    this.begunAt = now;
    this.evidence = { [hand.pose]: HOLD_MS[hand.pose] };
    if (hand.pose === "pinch") this.grabbing = canGrab && (from === "point" || now - this.pointAt < POINT_MEMORY_MS);
  }

  private end(now: number) {
    // Closing a fist passes through a pinch for an instant; only a real one needs time to let go.
    if (this.pose === "pinch" && now - this.begunAt > 200) this.settleUntil = now + SETTLE_MS;
    if (this.pose === "fist") this.noPinchUntil = now + 300;
    this.pose = "none";
    this.last = null;
    this.grabbing = false;
  }

  /** Nothing usable this frame: carry on for a moment, then let go. */
  private lapse(now: number): Action {
    if (this.pose === "none") return { type: "idle" };
    if (now - this.confirmedAt < GRACE_MS) return { type: "hold" };
    this.end(now);
    return { type: "idle" };
  }

  private act(hand: Hand, now: number): Action {
    switch (this.pose) {
      case "pinch": {
        const { x, y } = hand.cursor;
        const previous = this.last;
        this.last = { x, y };
        if (this.grabbing) return { type: "grab", phase: previous ? "move" : "start", x, y };
        if (!previous) return { type: "rotate", dx: 0, dy: 0 };
        // Same turn for the same movement, however far away the hand is.
        const gain = Math.min(2, Math.max(0.75, 0.24 / hand.size));
        return { type: "rotate", dx: (x - previous.x) * gain, dy: (y - previous.y) * gain };
      }
      case "point":
        this.pointAt = now;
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

  private zoom(hands: Hand[], now: number, aspect: number): Action | null {
    const both = hands.length === 2 && hands.every((h) => h.pose === "pinch");
    if (!both) {
      this.pairSince = null;
      if (!this.pair) return null;
      if (now - this.pairAt < GRACE_MS) return { type: "hold" };
      this.pair = null;
      this.end(now);
      this.settleUntil = now + SETTLE_MS;
      return null;
    }
    this.pairSince ??= now;
    if (!this.pair && now - this.pairSince < HOLD_MS.pinch) return { type: "hold" };

    const [a, b] = [...hands].sort((p, q) => p.id - q.id);
    const dx = (b.cursor.x - a.cursor.x) * aspect;
    const dy = b.cursor.y - a.cursor.y;
    const next = { length: Math.max(0.05, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
    const previous = this.pair ?? next;
    if (!this.pair) this.end(now);
    this.pair = next;
    this.spent = new Set(hands.map((h) => h.id));
    this.pairAt = now;
    const turn = next.angle - previous.angle;
    const factor = Math.min(1.25, Math.max(0.8, next.length / previous.length));
    return { type: "zoom", factor, roll: Math.atan2(Math.sin(turn), Math.cos(turn)) };
  }
}

/** One Euro filter: steady when the hand is still, quick when it moves. */
export class Smoother {
  private value: number[] | null = null;
  private speed: number[] = [];
  private at = 0;

  constructor(
    private minCutoff = 1.4,
    private beta = 7,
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

type Track = { id: number; wrist: Point; at: number; image: Smoother; pinching: boolean };

/** Keeps each hand's identity between frames, so a second hand arriving never swaps with the first. */
export class HandTracks {
  private tracks: Track[] = [];
  private nextId = 1;

  update(images: Point[][], worlds: Point[][], aspect: number, now: number) {
    this.tracks = this.tracks.filter((t) => now - t.at < 500);
    const gap = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
    // The detector sometimes reports one hand twice.
    const found = images.map((_, i) => i).filter((i) => !images.slice(0, i).some((other) => gap(other[0], images[i][0]) < 0.05 && gap(other[9], images[i][9]) < 0.05));

    const pairs = found.flatMap((i) => this.tracks.map((track) => ({ i, track, gap: gap(track.wrist, images[i][0]) })));
    const taken = new Map<number, Track>();
    for (const { i, track, gap } of pairs.sort((a, b) => a.gap - b.gap)) {
      if (gap < 0.3 && !taken.has(i) && ![...taken.values()].includes(track)) taken.set(i, track);
    }
    return found.map((i) => {
      let track = taken.get(i);
      if (!track) {
        track = { id: this.nextId++, wrist: images[i][0], at: now, image: new Smoother(), pinching: false };
        this.tracks.push(track);
      }
      track.wrist = images[i][0];
      track.at = now;
      const flat = track.image.next(images[i].flatMap((p) => [p.x, p.y, p.z]), now);
      const image = images[i].map((_, j): Point => ({ x: flat[j * 3], y: flat[j * 3 + 1], z: flat[j * 3 + 2] }));
      const hand = readHand(image, worlds[i], aspect, track.pinching, track.id);
      track.pinching = hand.pose === "pinch";
      return { hand, image };
    });
  }
}
