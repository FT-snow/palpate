import type { Action, Hand, Point } from "./gestures";
import type { Stage } from "./stage";

export type Hint = "none" | "far" | "edge" | "dark";
/** One look at the hands, from the camera or from the demo. */
export type Frame = { action: Action; hands: Hand[]; images: Point[][]; now: number; hint: Hint };

export type PilotEvents = {
  onChoose: (part: string) => void;
  onRestore: () => void;
  onSlice: () => void;
};

const DWELL_MS = 520;
/** A part has to stay under the pointer this long before it takes the highlight. */
const SWITCH_MS = 80;
const REMEMBER_MS = 800;

/** Stretches the middle of the camera frame over the stage, so the edges are in easy reach. */
export const reach = (v: number) => Math.min(1, Math.max(0, (v - 0.17) / 0.66));
export const unreach = (v: number) => v * 0.66 + 0.17;

/** Carries out gestures on the stage. */
export class Pilot {
  cursor: { x: number; y: number; held: boolean; dwell: number } | null = null;
  /** The gesture under way, for the guide. */
  doing: Action["type"] = "idle";
  private before = 0;
  private over: string | null = null;
  private overAt = -Infinity;
  private next: { part: string | null; since: number } = { part: null, since: 0 };
  private dwellFrom = 0;
  private chosen = false;

  constructor(
    private stage: Stage,
    private events: PilotEvents,
  ) {}

  canGrab = () => this.over !== null && performance.now() - this.overAt < REMEMBER_MS;

  run({ action, now }: Frame) {
    const s = this.stage;
    const dt = Math.min(0.1, (now - this.before) / 1000);
    this.before = now;
    if (action.type === "hold") return;
    const from = this.doing;
    this.doing = action.type;
    if (from === "grab" && action.type !== "grab") s.drop();
    if (from === "point" && action.type !== "point") s.setHover(null);
    this.cursor = null;

    switch (action.type) {
      case "rotate":
        s.glide(action.dx * 5, action.dy * 4);
        break;
      case "zoom":
        s.zoom(action.factor);
        s.roll(action.roll);
        break;
      case "point":
        this.point(reach(action.x), reach(action.y), now, from !== "point");
        break;
      case "grab": {
        const [x, y] = [reach(action.x), reach(action.y)];
        if (action.phase === "start") {
          if (this.over && s.grabPart(this.over, x, y)) this.events.onChoose(this.over);
        } else s.drag(x, y);
        this.cursor = { x, y, held: true, dwell: 1 };
        break;
      }
      case "explode":
        s.nudgeExplode(dt * 0.75);
        break;
      case "restore":
        if (from !== "restore") this.events.onRestore();
        break;
      case "slice":
        if (from !== "slice") this.events.onSlice();
        s.sliceAt(reach(action.x), reach(action.y), action.tilt);
        break;
    }
  }

  private point(x: number, y: number, now: number, fresh: boolean) {
    const under = this.stage.pickNear(x, y);
    if (fresh) {
      this.over = null;
      this.next = { part: under, since: now - SWITCH_MS };
    }
    if (under !== this.next.part) this.next = { part: under, since: now };
    if (this.next.part !== this.over && now - this.next.since >= SWITCH_MS) {
      this.over = this.next.part;
      this.dwellFrom = now;
      this.chosen = false;
    }
    if (this.over) this.overAt = performance.now();
    this.stage.setHover(this.over);
    const dwell = this.over ? Math.min(1, (now - this.dwellFrom) / DWELL_MS) : 0;
    if (dwell === 1 && !this.chosen && this.over) {
      this.chosen = true;
      this.events.onChoose(this.over);
    }
    this.cursor = { x, y, held: false, dwell };
  }

  rest() {
    this.stage.drop();
    this.stage.setHover(null);
    this.cursor = null;
    this.doing = "idle";
  }
}
