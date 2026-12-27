import parts from "@/content/scan-parts.json";
import type { MeshInfo, Organ, OrganId, Part } from "./anatomy";
import type { Step } from "./tours";

export type Kind = "liver" | "lung";
export type Size = { ml: number; long: number; short: number };
export type Finding = Size & {
  id: string;
  /** The segment or lobe it sits in. */
  in: string;
  /** Shortest distance to each outlined vessel or airway, in millimetres. */
  gaps: Record<string, number>;
  slice: number;
  /** The same spot as an expert drew it. Null when the expert did not mark it, absent when nobody has checked. */
  expert?: Size | null;
};
type Line = [number, number][];
/** What pipeline/scan/build.py writes for one CT scan. */
export type Chart = {
  id: string;
  base: string;
  kind: Kind;
  spacing: number[];
  findings: Finding[];
  slices: { size: number; columns: number; heights: number[]; lines: Partial<Record<"ai" | "expert", Record<string, Line[]>>> };
  meshes: MeshInfo[];
};

export const SAMPLES: Record<Kind, string> = { liver: "liver-77", lung: "lung-078" };
export const ORGAN_OF: Record<Kind, OrganId> = { liver: "liver", lung: "lungs" };

export async function openChart(id: string, base = "/models"): Promise<Chart> {
  const reply = await fetch(`${base}/${id}.json`);
  if (!reply.ok) throw new Error(`No scan called ${id}`);
  return { ...(await reply.json()), id, base, kind: id.split("-")[0] as Kind };
}

export const partOf = (chart: Chart, id: string) => (parts[chart.kind] as Part[]).find((p) => p.id === id);

/** The nearest outlined vessel or airway. */
export function nearest(finding: Finding) {
  const [id, mm] = Object.entries(finding.gaps).sort((a, b) => a[1] - b[1])[0] ?? [];
  return id === undefined ? null : { id, mm };
}

export const gapText = (mm: number) => (mm < 1 ? "Touching" : `${Math.round(mm)} mm away`);

export const countText = (n: number) => (n === 0 ? "Nothing found" : n === 1 ? "1 possible finding" : `${n} possible findings`);

/** A scan, described the same way as an atlas organ, so lists, tours and tests all work on it. */
export function organOf(chart: Chart): Organ {
  const built = new Set(chart.meshes.map((m) => m.part));
  const found: Part[] = chart.findings.map((f, i) => ({
    id: f.id,
    name: `Possible finding ${i + 1}`,
    latin: partOf(chart, f.in)?.name ?? "",
    tissue: "lesion",
    note: "",
    clinical: "",
  }));
  return {
    name: chart.kind === "liver" ? "Liver scan" : "Lung scan",
    latin: countText(chart.findings.length),
    blurb: chart.id === SAMPLES[chart.kind] ? "A real patient's CT, outlined by AI." : "Your CT, outlined by AI on your computer.",
    view: [0, 0.1, 1],
    parts: [...found, ...(parts[chart.kind] as Part[]).filter((p) => built.has(p.id))],
  };
}

export function scanTour(chart: Chart): Step[] {
  const main = chart.findings[0];
  const steps: Step[] = [
    { title: "One patient's own anatomy", text: `Not an atlas. AI outlined this ${chart.kind} on ${chart.slices.heights.length} CT slices, and the model was built from those outlines.`, view: [0, 0.1, 1] },
  ];
  if (!main) return [...steps, { title: "Nothing was outlined", text: "That is not an all-clear. The AI can miss disease, so the scan still needs a radiologist.", through: true }];
  const place = partOf(chart, main.in);
  const near = nearest(main);
  const vessel = near && partOf(chart, near.id);
  steps.push(
    { title: "A possible finding", text: `The AI marked an area ${main.long} by ${main.short} mm. The CT beside the model shows the slice where it is largest.`, part: main.id, through: true, view: [0.1, 0.1, 1] },
    { title: place?.name ?? "Where it sits", text: `Most of it lies here. ${place?.note ?? ""}`, part: main.in, explode: 0.4, view: [0, 0.15, 1] },
  );
  if (near && vessel) steps.push({ title: vessel.name, text: `The nearest vessel or airway the AI outlined, ${near.mm < 1 ? "touching the finding" : `about ${Math.round(near.mm)} mm from the finding`}. ${vessel.note}`, part: near.id, through: true, view: [0.2, 0.1, 1] });
  steps.push({ title: "What a doctor does next", text: "A CT outline can't say what this is. Finish here, then open Options and enter what you know about the patient.", part: main.id, through: true, view: [0, 0.1, 1] });
  return steps;
}

/** Places on the heart model's arteries where a narrowing can be drawn, as short centre lines. */
export type SiteId = "left-main" | "lad-proximal" | "lad-mid" | "circumflex" | "rca-proximal" | "rca-mid";
export type Site = { name: string; short: string; part: string; feeds: string; path: number[][]; radius: number; view: [number, number, number] };
export const SITES: Record<SiteId, Site> = {
  "left-main": { name: "Left main artery", short: "Left main", part: "left-coronary", feeds: "Feeds the anterior descending and circumflex arteries, so most of the left ventricle depends on it.", path: [[-0.093, 0.359, -0.035], [-0.119, 0.344, -0.02], [-0.145, 0.321, -0.005], [-0.153, 0.296, 0.022], [-0.164, 0.267, 0.047]], radius: 0.018, view: [0.25, 0.75, 0.6] },
  "lad-proximal": { name: "Anterior descending, first part", short: "LAD, first part", part: "lad", feeds: "Feeds the front wall, the apex and most of the septum.", path: [[-0.057, 0.373, 0.026], [0.012, 0.37, 0.058], [0.077, 0.363, 0.082], [0.132, 0.355, 0.123]], radius: 0.016, view: [0.3, 0.5, 0.8] },
  "lad-mid": { name: "Anterior descending, middle", short: "LAD, middle", part: "lad", feeds: "Feeds the lower front wall and the apex.", path: [[0.244, 0.23, 0.257], [0.25, 0.172, 0.299], [0.27, 0.109, 0.332], [0.296, 0.051, 0.359]], radius: 0.014, view: [0.35, 0.15, 0.95] },
  circumflex: { name: "Circumflex artery", short: "Circumflex", part: "left-coronary", feeds: "Feeds the side wall of the left ventricle.", path: [[-0.104, 0.343, -0.055], [-0.072, 0.341, -0.114], [-0.041, 0.317, -0.183], [-0.013, 0.297, -0.24]], radius: 0.016, view: [0.75, 0.6, -0.2] },
  "rca-proximal": { name: "Right coronary, first part", short: "RCA, first part", part: "right-coronary", feeds: "Feeds the right ventricle and, in most people, the lower wall of the left.", path: [[-0.245, 0.183, 0.202], [-0.28, 0.15, 0.259], [-0.314, 0.106, 0.303], [-0.354, 0.048, 0.329]], radius: 0.013, view: [-0.5, 0.2, 0.85] },
  "rca-mid": { name: "Right coronary, middle", short: "RCA, middle", part: "right-coronary", feeds: "Feeds the lower wall and, in most people, the atrioventricular node.", path: [[-0.405, -0.08, 0.359], [-0.416, -0.148, 0.348], [-0.422, -0.213, 0.323], [-0.426, -0.28, 0.3]], radius: 0.012, view: [-0.6, 0, 0.8] },
};
export const SITE_IDS = Object.keys(SITES) as SiteId[];
export type Block = { site: SiteId; percent: number };
