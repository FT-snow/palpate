import { expect, test } from "bun:test";
import { SOURCES } from "./options";
import { WINTER_FACTS, winterPlan } from "./winter";

const text = (t: number, ...facts: string[]) => JSON.stringify(winterPlan(t, new Set(facts)));

test("fever and breathing trouble always come first", () => {
  expect(winterPlan(5, new Set(["fever"])).urgent[0].title).toContain("cancer team now");
  expect(winterPlan(5, new Set(["fever", "throat"])).urgent[0].title).toContain("ambulance");
  expect(winterPlan(5, new Set(["oxaliplatin"])).urgent).toEqual([]);
});

test("cold-drink advice is only for oxaliplatin", () => {
  expect(text(5, "oxaliplatin")).toContain("Skip cold drinks");
  expect(text(5, "numb")).not.toContain("Skip cold drinks");
});

test("ice shows up at freezing, and low platelets change why it matters", () => {
  expect(text(0)).toContain("Watch for ice");
  expect(text(4)).not.toContain("Watch for ice");
  expect(text(-3, "platelets")).toContain("serious bleeding");
  expect(text(4, "numb")).toContain("not to fall");
});

test("every combination fills every part, with real sources", () => {
  for (let mask = 0; mask < 1 << WINTER_FACTS.length; mask++) {
    const plan = winterPlan(-5, new Set(WINTER_FACTS.filter((_, i) => mask & (1 << i)).map(([id]) => id)));
    for (const p of plan.parts) expect(p.items.length).toBeGreaterThan(0);
    for (const i of [...plan.urgent, ...plan.parts.flatMap((p) => p.items)]) expect(SOURCES[i.from][1]).toStartWith("https://");
  }
});
