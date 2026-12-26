import type { Point } from "./gestures";
import { reach } from "./pilot";

const PALM = [0, 1, 5, 9, 13, 17];
const FINGERS = [
  [1, 2, 3, 4],
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];
const TIPS = [4, 8, 12, 16, 20];
/** Drawn smaller than life, around the fingertip that does the pointing. */
const SCALE = 0.52;

/** Draws the tracked hands over the stage as an inked outline. There is never a picture of the user. */
export class InkHand {
  private hands: { x: number; y: number }[][] = [];
  private targets: { x: number; y: number }[][] = [];
  private strength = 0;
  private drawn = false;

  constructor(private canvas: HTMLCanvasElement) {}

  see(images: Point[][]) {
    this.targets = images.map((points) => {
      const pivot = { x: (points[4].x + points[8].x) / 2, y: (points[4].y + points[8].y) / 2 };
      const anchor = Math.hypot(points[4].x - points[8].x, points[4].y - points[8].y) < 0.06 ? pivot : points[8];
      return points.map((p) => ({ x: reach(1 - anchor.x) + ((anchor.x - p.x) / 0.66) * SCALE, y: reach(anchor.y) + ((p.y - anchor.y) / 0.66) * SCALE }));
    });
    if (this.hands.length !== this.targets.length) this.hands = this.targets.map((h) => h.map((p) => ({ ...p })));
  }

  clear() {
    this.targets = [];
  }

  /** Call once per screen frame. */
  draw() {
    const visible = this.targets.length > 0;
    this.strength += ((visible ? 1 : 0) - this.strength) * 0.18;
    if (!visible && this.strength < 0.02) {
      if (this.drawn) this.canvas.getContext("2d")!.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.drawn = false;
      return;
    }
    this.drawn = true;
    const ratio = Math.min(window.devicePixelRatio, 2);
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (this.canvas.width !== Math.round(w * ratio) || this.canvas.height !== Math.round(h * ratio)) {
      this.canvas.width = Math.round(w * ratio);
      this.canvas.height = Math.round(h * ratio);
    }
    const ctx = this.canvas.getContext("2d")!;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = ctx.lineJoin = "round";
    this.hands.forEach((hand, i) => {
      const target = this.targets[i];
      if (target) hand.forEach((p, j) => ((p.x += (target[j].x - p.x) * 0.35), (p.y += (target[j].y - p.y) * 0.35)));
      const at = (j: number) => [hand[j].x * w, hand[j].y * h] as const;
      const span = (a: number, b: number) => Math.hypot(at(a)[0] - at(b)[0], at(a)[1] - at(b)[1]);
      const thick = Math.max(9, Math.min(26, Math.max(span(0, 9), span(5, 17) * 1.2) * 0.2));
      // A dark hand with a slightly smaller pale one on top leaves an outline, folds and all.
      for (const [width, colour] of [
        [thick + 4, "#16232c"],
        [thick, "#e9eeef"],
      ] as const) {
        ctx.strokeStyle = ctx.fillStyle = colour;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (const j of PALM) ctx.lineTo(...at(j));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        for (const line of FINGERS) {
          ctx.beginPath();
          for (const j of line) ctx.lineTo(...at(j));
          ctx.stroke();
        }
      }
      ctx.fillStyle = "#a81c28";
      for (const j of TIPS) {
        ctx.beginPath();
        ctx.arc(...at(j), thick * 0.24, 0, 7);
        ctx.fill();
      }
    });
    this.canvas.style.opacity = String(this.strength * 0.88);
  }
}
