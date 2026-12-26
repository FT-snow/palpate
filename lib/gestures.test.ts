import { describe, expect, test } from "bun:test";
import { GestureMachine, HandTracks, readHand, Smoother, type Hand, type Pose } from "./gestures";
import { landmarks, SHAPES } from "./handmodel";

const hand = (pose: Pose, x = 0.5, y = 0.5, id = 1): Hand => ({ id, size: 0.24, pose, palm: { x, y }, cursor: { x, y }, tilt: 0 });

function play(machine: GestureMachine, hands: Hand[], from: number, ms: number, canGrab = false) {
  let action = machine.update(hands, from, canGrab);
  for (let t = from + 33; t <= from + ms; t += 33) action = machine.update(hands, t, canGrab);
  return action;
}

const read = (shape: keyof typeof SHAPES, tilt = 0, size = 0.22, left = false) => {
  const { image, world } = landmarks(SHAPES[shape], 0.5, 0.5, size, tilt, 4 / 3, left);
  return { hand: readHand(image, world, 4 / 3, false), image };
};

describe("readHand", () => {
  for (const pose of ["open", "blade", "fist", "point", "pinch"] as const) {
    test(`reads ${pose} upright, leaning, near, far and with either hand`, () => {
      for (const tilt of [-0.6, 0, 0.6]) for (const size of [0.1, 0.22, 0.4]) for (const left of [false, true]) expect(read(pose, tilt, size, left).hand.pose).toBe(pose);
    });
  }

  test("ignores a relaxed hand, a lowered hand and a distant one", () => {
    expect(read("rest").hand.pose).toBe("none");
    expect(read("open", Math.PI).hand.pose).toBe("none");
    expect(read("open", 0, 0.04).hand.pose).toBe("none");
  });

  test("mirrors x so the cursor follows the user", () => {
    const { hand, image } = read("point");
    expect(hand.cursor.x).toBeCloseTo(1 - image[8].x);
  });
});

describe("GestureMachine", () => {
  test("a passing pose does nothing", () => {
    const m = new GestureMachine();
    expect(play(m, [hand("fist")], 0, 300).type).toBe("idle");
    expect(play(m, [hand("open")], 333, 150).type).toBe("idle");
  });

  test("a held fist restores and a held palm separates", () => {
    expect(play(new GestureMachine(), [hand("fist")], 0, 750).type).toBe("restore");
    expect(play(new GestureMachine(), [hand("open")], 0, 500).type).toBe("explode");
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
    expect(start).toEqual({ type: "grab", phase: "start", x: 0.32, y: 0.5 });

    const off = new GestureMachine();
    play(off, [hand("point", 0.3)], 0, 300);
    expect(play(off, [hand("pinch", 0.3)], 333, 120).type).toBe("rotate");
  });

  test("two pinches moving apart zoom in", () => {
    const m = new GestureMachine();
    play(m, [hand("pinch", 0.4, 0.5, 1), hand("pinch", 0.6, 0.5, 2)], 0, 100);
    const a = m.update([hand("pinch", 0.39, 0.5, 1), hand("pinch", 0.61, 0.5, 2)], 133, false);
    expect(a.type === "zoom" && a.factor).toBeCloseTo(1.1);
  });

  test("a dropped frame does not break a drag, a lost hand does", () => {
    const m = new GestureMachine();
    play(m, [hand("pinch")], 0, 200);
    expect(m.update([], 233, false).type).toBe("hold");
    expect(m.update([hand("pinch", 0.52)], 266, false).type).toBe("rotate");
    expect(play(m, [], 299, 300).type).toBe("idle");
  });

  test("opening the hand to let go does not separate the organ", () => {
    const m = new GestureMachine();
    play(m, [hand("pinch")], 0, 300);
    for (let t = 333; t < 900; t += 33) expect(["hold", "idle"]).toContain(m.update([hand("open")], t, false).type);
  });

  test("a fist still works when closing the hand looks like a pinch for a moment", () => {
    const m = new GestureMachine();
    play(m, [hand("pinch")], 0, 130);
    expect(play(m, [hand("fist")], 163, 700).type).toBe("restore");
  });

  test("letting go of a zoom one hand at a time does not turn the organ", () => {
    const m = new GestureMachine();
    play(m, [hand("pinch", 0.3, 0.5, 1), hand("pinch", 0.7, 0.5, 2)], 0, 300);
    expect(play(m, [hand("pinch", 0.35, 0.5, 1)], 333, 500).type).toBe("idle");
    play(m, [hand("none", 0.35, 0.5, 1)], 866, 100);
    expect(play(m, [hand("pinch", 0.35, 0.5, 1)], 1000, 200).type).toBe("rotate");
  });

  test("a second hand can't take over from the first", () => {
    const m = new GestureMachine();
    play(m, [hand("pinch", 0.3, 0.5, 1)], 0, 200);
    expect(play(m, [hand("open", 0.8, 0.5, 2), hand("pinch", 0.3, 0.5, 1)], 233, 600).type).toBe("rotate");
  });

  test("a hand sweeping past does nothing", () => {
    const m = new GestureMachine();
    for (let t = 0; t < 800; t += 33) expect(m.update([hand("open", (t / 800) * 0.9)], t, false).type).toBe("idle");
  });
});

test("HandTracks keeps identities when the detector swaps the order", () => {
  const at = (x: number) => landmarks(SHAPES.pinch, x, 0.5, 0.2, 0, 4 / 3);
  const tracks = new HandTracks();
  const [a, b] = [at(0.3), at(0.7)];
  const first = tracks.update([a.image, b.image], [a.world, b.world], 4 / 3, 0).map((h) => h.hand.id);
  const second = tracks.update([b.image, a.image], [b.world, a.world], 4 / 3, 33).map((h) => h.hand.id);
  expect(second).toEqual([first[1], first[0]]);
  expect(tracks.update([a.image, a.image], [a.world, a.world], 4 / 3, 66)).toHaveLength(1);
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
