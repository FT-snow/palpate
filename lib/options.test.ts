import { expect, test } from "bun:test";
import liverChart from "../public/models/liver-77.json";
import lungChart from "../public/models/lung-078.json";
import { areaLost, grade, heartAdvice, scanAdvice, sourcesOf, SOURCES } from "./options";
import { nearest, organOf, SITES, type Chart, type Finding } from "./scan";

const spot = (long: number, short = long): Finding => ({ id: "finding-1", in: "seg-4", ml: 1, long, short, slice: 0, gaps: { vessels: 10 } });
const titles = (a: ReturnType<typeof heartAdvice>) => a.next.map((i) => i.title).join("|");
const lungNext = (mm: number, facts: string[] = [], count = 1) => titles(scanAdvice("lung", spot(mm), Array(count).fill(spot(mm)), new Set(facts)));
const liverNext = (mm: number, facts: string[] = []) => titles(scanAdvice("liver", spot(mm), [spot(mm)], new Set(facts)));

test("lung nodules follow the Fleischner size bands", () => {
  expect(lungNext(5)).toContain("No routine follow-up");
  expect(lungNext(5, ["risk"])).toContain("12 months");
  expect(lungNext(6)).toContain("6 to 12 months");
  expect(lungNext(8)).toContain("6 to 12 months");
  expect(lungNext(9)).toContain("CT at 3 months");
  expect(lungNext(9, [], 2)).toContain("3 to 6 months");
});

test("the Fleischner bands are not used where they do not apply", () => {
  for (const fact of ["cancer", "immune", "young", "symptoms"]) expect(lungNext(9, [fact])).not.toContain("CT at");
});

test("liver findings follow size and risk", () => {
  expect(liverNext(8)).toContain("Often no more tests");
  expect(liverNext(8, ["cancer"])).toContain("MRI in 3 to 6 months");
  expect(liverNext(8, ["cirrhosis"])).toContain("every 3 months");
  expect(liverNext(12)).toContain("Prompt MRI");
  expect(liverNext(12, ["cirrhosis"])).toContain("Triple-phase");
});

test("transplant size limits match the Milan criteria", () => {
  const milan = (mm: number, count: number) => scanAdvice("liver", spot(mm), Array(count).fill(spot(mm)), new Set()).later[0].items[1].text;
  expect(milan(49, 1)).toContain("within");
  expect(milan(50, 1)).toContain("outside");
  expect(milan(29, 3)).toContain("within");
  expect(milan(33, 3)).toContain("outside");
  expect(milan(20, 4)).toContain("outside");
  // Looking at the small one must not hide the large one.
  expect(scanAdvice("liver", spot(17), [spot(33), spot(17)], new Set()).later[0].items[1].text).toContain("outside");
});

test("a left main narrowing is significant from 50 percent, others from 70", () => {
  expect(grade({ site: "left-main", percent: 50 })).toBe("Significant");
  expect(grade({ site: "lad-mid", percent: 69 })).toBe("Intermediate");
  expect(grade({ site: "lad-mid", percent: 70 })).toBe("Significant");
  expect(grade({ site: "lad-mid", percent: 39 })).toBe("Below the treatment range");
  expect(areaLost(70)).toBe(91);
});

test("heart advice changes with the patient", () => {
  const at = (percent: number, facts: string[], site: "left-main" | "lad-proximal" | "rca-mid" = "lad-proximal") => heartAdvice({ site, percent }, new Set(facts));
  expect(titles(at(55, []))).toContain("FFR");
  expect(titles(at(80, []))).not.toContain("Bypass");
  expect(titles(at(80, ["angina"]))).toContain("Stent or bypass");
  expect(titles(at(80, ["multi", "weak"]))).toContain("Bypass surgery");
  expect(titles(at(80, ["multi", "diabetes"]))).toContain("over stents");
  expect(titles(at(80, ["multi", "diabetes"], "rca-mid"))).not.toContain("over stents");
  expect(titles(at(60, [], "left-main"))).toContain("Bypass surgery");
  expect(at(10, ["rest"]).urgent?.title).toContain("emergency");
});

test("every option has a source", () => {
  for (const s of sourcesOf(scanAdvice("liver", spot(20), [spot(20)], new Set()))) expect(SOURCES[s][1]).toStartWith("https://");
});

test("sample scans are complete", () => {
  for (const [id, kind, raw] of [["liver-77", "liver", liverChart], ["lung-078", "lung", lungChart]] as const) {
    const chart = { ...raw, id, kind, base: "" } as unknown as Chart;
    const listed = new Set(organOf(chart).parts.map((p) => p.id));
    for (const mesh of chart.meshes) expect(listed.has(mesh.part)).toBe(true);
    for (const f of chart.findings) {
      expect(chart.slices.lines.ai?.[f.slice]?.length).toBeGreaterThan(0);
      expect(nearest(f)).not.toBeNull();
    }
  }
  for (const site of Object.values(SITES)) expect(site.path.length).toBeGreaterThan(2);
});
