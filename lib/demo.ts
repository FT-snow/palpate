import { GestureMachine, HandTracks, type Action, type Point } from "./gestures";
import { blend, landmarks, SHAPES, type HandShape } from "./handmodel";
import { unreach, type Frame } from "./pilot";

const ASPECT = 4 / 3;
const FRAME_MS = 33;

type Spot = { x: number; y: number };
type Key = {
  shape: keyof typeof SHAPES;
  /** Where the fingertip (or the palm, for whole-hand poses) should be on the stage, 0 to 1. */
  at: Spot | (() => Spot);
  second?: Spot;
  tilt?: number;
  move: number;
  hold: number;
};
export type Scene = { doing: Action["type"]; line: string; keys: Key[] };

/** The tour of gestures the app performs on itself. `find` gives a part's place on the stage. */
export function scenes(find: (part: string) => Spot, part: string): Scene[] {
  const away: Key = { shape: "rest", at: { x: 0.82, y: 0.8 }, move: 450, hold: 120 };
  return [
    { doing: "rotate", line: "Pinch and drag to turn it.", keys: [{ shape: "rest", at: { x: 0.7, y: 0.6 }, move: 500, hold: 100 }, { shape: "pinch", at: { x: 0.72, y: 0.56 }, move: 260, hold: 180 }, { shape: "pinch", at: { x: 0.3, y: 0.5 }, move: 1100, hold: 80 }, { shape: "pinch", at: { x: 0.72, y: 0.56 }, move: 1200, hold: 150 }, away] },
    { doing: "zoom", line: "Pinch with both hands and pull apart to zoom.", keys: [{ shape: "pinch", at: { x: 0.6, y: 0.55 }, second: { x: 0.4, y: 0.55 }, move: 500, hold: 220 }, { shape: "pinch", at: { x: 0.78, y: 0.5 }, second: { x: 0.22, y: 0.5 }, move: 1000, hold: 250 }, { shape: "pinch", at: { x: 0.6, y: 0.55 }, second: { x: 0.4, y: 0.55 }, move: 900, hold: 200 }, away] },
    { doing: "point", line: "Point and hold still to name a part.", keys: [{ shape: "point", at: () => find(part), move: 700, hold: 1500 }] },
    { doing: "grab", line: "Pinch while pointing to pull it out.", keys: [{ shape: "pinch", at: () => find(part), move: 240, hold: 220 }, { shape: "pinch", at: { x: 0.86, y: 0.7 }, move: 1100, hold: 500 }, away] },
    { doing: "restore", line: "Hold a fist to put everything back.", keys: [{ shape: "fist", at: { x: 0.8, y: 0.66 }, move: 350, hold: 1250 }] },
    { doing: "slice", line: "Hold your hand flat and cut straight through.", keys: [{ shape: "blade", at: { x: 0.92, y: 0.6 }, move: 500, hold: 420 }, { shape: "blade", at: { x: 0.46, y: 0.56 }, move: 2200, hold: 700 }, { shape: "blade", at: { x: 0.62, y: 0.56 }, move: 800, hold: 500 }, away] },
    { doing: "restore", line: "Hold a fist to put everything back.", keys: [{ shape: "fist", at: { x: 0.8, y: 0.66 }, move: 350, hold: 1250 }] },
    { doing: "explode", line: "Spread your palm to take the organ apart.", keys: [{ shape: "open", at: { x: 0.74, y: 0.62 }, move: 450, hold: 2200 }, away] },
    { doing: "restore", line: "Hold a fist to put everything back.", keys: [{ shape: "fist", at: { x: 0.8, y: 0.66 }, move: 350, hold: 1250 }, away] },
  ];
}

const FINGERTIP = new Set<string>(["pinch", "point"]);
const ease = (t: number) => t * t * (3 - 2 * t);

/** Plays scenes as if a camera had seen them: same landmarks, same recogniser, same actions. */
export class Demo {
  private machine = new GestureMachine();
  private tracks = new HandTracks();
  private timer: ReturnType<typeof setInterval> | null = null;
  private scene = 0;
  private key = 0;
  private started = 0;
  private from: { shape: HandShape; at: Spot; tilt: number; second?: Spot };
  private target: Spot | null = null;

  constructor(
    private script: Scene[],
    private canGrab: () => boolean,
    private onFrame: (frame: Frame) => void,
    private onScene: (scene: Scene | null) => void,
  ) {
    this.from = { shape: SHAPES.rest, at: { x: 0.85, y: 1.1 }, tilt: 0 };
  }

  start() {
    this.started = performance.now();
    this.onScene(this.script[0]);
    this.timer = setInterval(this.step, FRAME_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private step = () => {
    const now = performance.now();
    const scene = this.script[this.scene];
    const key = scene.keys[this.key];
    this.target ??= typeof key.at === "function" ? key.at() : key.at;
    const to = { shape: SHAPES[key.shape] as HandShape, at: this.target, tilt: key.tilt ?? 0, second: key.second };
    const t = ease(Math.min(1, (now - this.started) / key.move));
    const spot = (a: Spot, b: Spot) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const shape = blend(this.from.shape, to.shape, t);
    const at = spot(this.from.at, to.at);
    const tilt = this.from.tilt + (to.tilt - this.from.tilt) * t;
    const tip = FINGERTIP.has(key.shape);

    const hands = [this.hand(shape, at, tilt, tip, false)];
    if (to.second) hands.push(this.hand(shape, spot(this.from.second ?? { x: 0.1, y: 1.1 }, to.second), -tilt, tip, true));
    const seen = this.tracks.update(hands.map((h) => h.image), hands.map((h) => h.world), ASPECT, now);
    const read = seen.map((s) => s.hand);
    this.onFrame({ action: this.machine.update(read, now, this.canGrab(), ASPECT), hands: read, images: seen.map((s) => s.image), now, hint: "none" });

    if (now - this.started < key.move + key.hold) return;
    this.from = to;
    this.target = null;
    this.started = now;
    if (++this.key < scene.keys.length) return;
    this.key = 0;
    if (++this.scene < this.script.length) return this.onScene(this.script[this.scene]);
    this.stop();
    this.onScene(null);
  };

  private hand(shape: HandShape, at: Spot, tilt: number, tip: boolean, left: boolean): { image: Point[]; world: Point[] } {
    const size = 0.2;
    const [x, y] = [1 - unreach(at.x), unreach(at.y)];
    const made = landmarks(shape, x, y, size, tilt, ASPECT, left);
    if (!tip) return made;
    // Slide the hand so the fingertip, not the palm, sits on the target.
    const mark = shape.pinch > 0.5 ? { x: (made.image[4].x + made.image[8].x) / 2, y: (made.image[4].y + made.image[8].y) / 2 } : made.image[8];
    const [dx, dy] = [x - mark.x, y - mark.y];
    return { image: made.image.map((p) => ({ x: p.x + dx, y: p.y + dy, z: p.z })), world: made.world };
  }
}
