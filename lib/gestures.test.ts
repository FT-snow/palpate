import { describe, expect, test } from "bun:test";
import { GestureMachine, readHand, Smoother, type Hand, type Point, type Pose } from "./gestures";

/** An upright hand. `curl` folds the four fingers, `gap` sets the space between them. */
function makeHand({ curl = [0, 0, 0, 0], gap = 0.09, pinch = false } = {}): Point[] {
  const p = (x: number, y: number): Point => ({ x, y, z: 0 });
  const lm = [p(0.5, 0.9), p(0.42, 0.85), p(0.36, 0.78), p(0.31, 0.72), p(0.27, 0.66)];
  curl.forEach((c, i) => {
    const base = 0.44 + i * 0.04;
    const lean = (i - 1.5) * (gap - 0.04);
    const reach = c ? [0.06, 0.02, -0.02] : [0.09, 0.15, 0.2];
    lm.push(p(base, 0.65), ...reach.map((r, j) => p(base + (c ? 0 : (lean * (j + 1)) / 3), 0.65 - r)));
  });
  if (pinch) {
    lm[8] = p(0.36, 0.55);
    lm[4] = p(0.355, 0.57);
  }
  return lm;
}

const hand = (pose: Pose, x = 0.5, y = 0.5): Hand => ({ pose, palm: { x, y }, cursor: { x, y }, tilt: 0 });

function play(machine: GestureMachine, hands: Hand[], from: number, ms: number, canGrab = false) {
  let action = machine.update(hands, from, canGrab);
  for (let t = from + 33; t <= from + ms; t += 33) action = machine.update(hands, t, canGrab);
  return action;
}

describe("readHand", () => {
  test("tells the poses apart", () => {
    expect(readHand(makeHand({ gap: 0.1 }), 1, false).pose).toBe("open");
    expect(readHand(makeHand({ gap: 0.04 }), 1, false).pose).toBe("blade");
    expect(readHand(makeHand({ curl: [1, 1, 1, 1] }), 1, false).pose).toBe("fist");
    expect(readHand(makeHand({ curl: [0, 1, 1, 1] }), 1, false).pose).toBe("point");
    expect(readHand(makeHand({ pinch: true }), 1, false).pose).toBe("pinch");
  });

  test("mirrors x so the cursor follows the user", () => {
    const lm = makeHand({ curl: [0, 1, 1, 1] });
    expect(readHand(lm, 1, false).cursor.x).toBeCloseTo(1 - lm[8].x);
  });
});

describe("GestureMachine", () => {
  test("a passing pose does nothing", () => {
    const m = new GestureMachine();
    expect(play(m, [hand("fist")], 0, 300).type).toBe("idle");
    expect(play(m, [hand("open")], 333, 150).type).toBe("idle");
  });

  test("a held fist restores and a held palm separates", () => {
    expect(play(new GestureMachine(), [hand("fist")], 0, 600).type).toBe("restore");
    expect(play(new GestureMachine(), [hand("open")], 0, 400).type).toBe("explode");
  });

  test("pinch rotates by the hand's movement, with no jump at the start", () => {
    const m = new GestureMachine();
    expect(play(m, [hand("pinch", 0.5)], 0, 100)).toEqual({ type: "rotate", dx: 0, dy: 0 });
    const next = m.update([hand("pinch", 0.6)], 133, false);
    expect(next.type === "rotate" && next.dx).toBeCloseTo(0.1);
  });

  test("point then pinch grabs the part, but only if one was under the pointer", () => {
    const on = new GestureMachine();
    play(on, [hand("point", 0.3)], 0, 300);
    const seen = [333, 366, 399, 432].map((t) => on.update([hand("pinch", 0.32)], t, true));
    const start = seen.find((a) => a.type === "grab");
    expect(start).toEqual({ type: "grab", phase: "start", x: 0.3, y: 0.5 });

    const off = new GestureMachine();
    play(off, [hand("point", 0.3)], 0, 300);
    expect(play(off, [hand("pinch", 0.3)], 333, 120).type).toBe("rotate");
  });

  test("two pinches moving apart zoom in", () => {
    const m = new GestureMachine();
    m.update([hand("pinch", 0.4), hand("pinch", 0.6)], 0, false);
    const a = m.update([hand("pinch", 0.3), hand("pinch", 0.7)], 33, false);
    expect(a.type === "zoom" && a.factor).toBeCloseTo(2);
  });

  test("losing the hand stops everything", () => {
    const m = new GestureMachine();
    play(m, [hand("open")], 0, 400);
    expect(m.update([], 433, false).type).toBe("idle");
  });
});

test("Smoother calms jitter and follows real movement", () => {
  const s = new Smoother();
  let widest = 0;
  for (let i = 0; i < 60; i++) {
    const v = s.next([0.5 + (i % 2 ? 0.004 : -0.004)], i * 33)[0];
    if (i > 10) widest = Math.max(widest, Math.abs(v - 0.5));
  }
  expect(widest).toBeLessThan(0.003);
  let v = 0;
  for (let i = 60; i < 72; i++) v = s.next([0.9], i * 33)[0];
  expect(v).toBeGreaterThan(0.87);
});
