// Scores lib/gestures.ts against landmarks taken from photos of real hands. See eval/README.md.
import { isRaised, readHand, type Point, type Pose } from "../lib/gestures";

type Row = { f: string; a: number; lm: number[][][]; w: number[][][] };
const WANT: Record<string, Pose[]> = {
  ok: ["pinch"],
  one: ["point"],
  palm: ["open"],
  stop: ["blade"],
  fist: ["fist"],
  // Signs that are not Palpate gestures should do nothing.
  peace: ["none"],
  three: ["none"],
  rock: ["none"],
  call: ["none"],
  like: ["none"],
};

const rows = (await Bun.file(process.argv[2] ?? "eval/landmarks.json").json()) as Row[];
const points = (hand: number[][]) => hand.map(([x, y, z]): Point => ({ x, y, z }));
let right = 0;
let total = 0;
let skipped = 0;
for (const [label, want] of Object.entries(WANT)) {
  const seen: Partial<Record<Pose, number>> = {};
  for (const r of rows.filter((r) => r.f.startsWith(label + "__"))) {
    // The raised hand is the one making the sign.
    const i = r.lm.reduce((best, hand, j) => (hand[0][1] < r.lm[best][0][1] ? j : best), 0);
    const { pose, tilt, size } = readHand(points(r.lm[i]), points(r.w[i]), r.a, false);
    if (isRaised(tilt, size)) seen[pose] = (seen[pose] ?? 0) + 1;
    else skipped++;
  }
  const n = Object.values(seen).reduce((a, b) => a + b, 0);
  const ok = want.reduce((sum, p) => sum + (seen[p] ?? 0), 0);
  right += ok;
  total += n;
  console.log(label.padEnd(6), `${((ok / n) * 100).toFixed(0)}%`.padStart(5), `of ${n}`.padEnd(7), JSON.stringify(seen));
}
console.log(`all     ${((right / total) * 100).toFixed(1)}% of ${total}. ${skipped} lowered or distant hands were left out, as the app ignores them.`);
