import type { Block, Finding, Kind } from "./scan";

/**
 * What published guidance discusses for a finding. Fixed rules, written from the sources below: no model
 * generates or ranks anything here. Drafted with AI help and not yet reviewed by a clinician.
 */
export const SOURCES = {
  acr: ["American College of Radiology, liver findings on CT, 2017", "https://www.jacr.org/article/S1546-1440(17)30889-X/fulltext"],
  nciLiver: ["National Cancer Institute, primary liver cancer, 2025", "https://www.cancer.gov/types/liver/hp/adult-liver-treatment-pdq"],
  nciColon: ["National Cancer Institute, colon cancer, 2025", "https://www.cancer.gov/types/colorectal/hp/colon-treatment-pdq"],
  spread: ["Folkerts and others, liver-directed therapies, Cancer, 2025", "https://acsjournals.onlinelibrary.wiley.com/doi/full/10.1002/cncr.70097"],
  fleischner: ["Fleischner Society, lung nodules on CT, 2017", "https://doi.org/10.1148/radiol.2017161659"],
  nciLung: ["National Cancer Institute, non-small cell lung cancer, 2025", "https://www.cancer.gov/types/lung/hp/non-small-cell-lung-treatment-pdq"],
  revasc: ["American heart societies, coronary revascularization, 2021", "https://www.ahajournals.org/doi/10.1161/CIR.0000000000001038"],
  chronic: ["American heart societies, chronic coronary disease, 2023", "https://www.ahajournals.org/doi/10.1161/CIR.0000000000001168"],
  chestPain: ["American heart societies, chest pain, 2021", "https://www.ahajournals.org/doi/10.1161/CIR.0000000000001029"],
  macmillan: ["Macmillan Cancer Support, oxaliplatin", "https://www.macmillan.org.uk/cancer-information-and-support/treatments-and-drugs/oxaliplatin"],
  nurses: ["Oncology Nursing Society, oxaliplatin and cold, 2015", "https://ons.org/01-2015/outpatient-oncology-drug-series-oxaliplatin-hates-cold"],
  rochester: ["Wilmot Cancer Institute, cancer care in cold weather", "https://www.urmc.rochester.edu/news/publications/health-matters/cold-weather-care-for-people-with-cancer"],
  northwestern: ["Northwestern Medicine, winter and cancer treatment", "https://www.nm.org/healthbeat/healthy-tips/how-does-winter-affect-people-undergoing-cancer-treatment"],
  fever: ["CDC, fever during cancer treatment", "https://www.cdc.gov/cancer-preventing-infections/patients/fever.html"],
  flu: ["CDC Foundation, preventing infections in winter", "https://www.cdcfoundation.org/blog-entry/helping-cancer-patients-prevent-infections-in-winter"],
} as const;
export type SourceId = keyof typeof SOURCES;
export type Item = { title: string; text: string; from: SourceId };
export type Advice = { urgent?: Item; next: Item[]; later: { when: string; items: Item[] }[] };

type Facts = [id: string, label: string][];
export const FACTS: Record<Kind | "heart", Facts> = {
  liver: [
    ["cirrhosis", "Cirrhosis or hepatitis B"],
    ["cancer", "Cancer elsewhere"],
    ["symptoms", "Pain, jaundice or weight loss"],
    ["fever", "Fever or signs of infection"],
  ],
  lung: [
    ["cancer", "Known cancer"],
    ["risk", "Smoking or other high risk"],
    ["symptoms", "Coughing blood or weight loss"],
    ["immune", "Weakened immune system"],
    ["young", "Under 35"],
  ],
  heart: [
    ["rest", "Chest pain at rest, or getting worse"],
    ["angina", "Angina despite medicines"],
    ["multi", "More than one artery narrowed"],
    ["weak", "Ejection fraction 35% or less"],
    ["diabetes", "Diabetes"],
  ],
};

type Has = (fact: string) => boolean;

function liver(f: Finding, all: Finding[], has: Has): Advice {
  const next: Item[] = [];
  const risky = has("cirrhosis") || has("cancer");
  if (has("fever")) next.push({ title: "Consider an abscess", text: "Infection can look like a tumour on CT. The size rules for chance findings don't cover it.", from: "acr" });
  if (has("symptoms")) next.push({ title: "Refer for full assessment", text: "The size rules are only for people without symptoms whose scan was done for another reason.", from: "acr" });
  if (f.long < 10) {
    if (has("cirrhosis")) next.push({ title: "Repeat imaging every 3 months", text: "Discussed for spots under 1 cm in people at high risk of liver cancer.", from: "nciLiver" });
    else if (has("cancer")) next.push({ title: "MRI in 3 to 6 months", text: "To see what it is and whether it grows. Most spots under 1 cm are benign, even at higher risk.", from: "acr" });
    else next.push({ title: "Often no more tests", text: "Under 1 cm and at low risk, most are benign. MRI is considered if it looks suspicious.", from: "acr" });
  } else {
    if (has("cirrhosis")) next.push({ title: "Triple-phase CT or MRI", text: "Over 1 cm in cirrhosis, a typical contrast pattern can diagnose liver cancer without a biopsy.", from: "nciLiver" });
    else next.push({ title: "Prompt MRI", text: "Advised at this size, unless the scan already shows clearly benign features.", from: "acr" });
    next.push({ title: "Biopsy if imaging can't settle it", text: risky && f.long > 15 ? "At this size and risk, going straight to biopsy may be considered. A core sample is preferred." : "Used when the answer would change treatment. A core sample is preferred.", from: "acr" });
  }

  const gap = Math.min(f.gaps.vessels ?? Infinity, f.gaps.portal ?? Infinity);
  const place = gap === Infinity ? "" : gap < 1 ? " It touches an outlined vessel here." : ` The nearest outlined vessel is about ${Math.round(gap)} mm away.`;
  const ablation = f.long < 30 ? `At ${f.long} mm this is under the usual 3 cm limit.${place}` : `Usually kept for tumours under 3 cm. This one measures ${f.long} mm.${place}`;
  // The limit is for the whole liver, so the largest one decides, whichever is on screen.
  const largest = Math.max(...all.map((a) => a.long));
  const within = all.length === 1 ? largest < 50 : all.length <= 3 && largest < 30;
  const primary = {
    when: "If it is primary liver cancer",
    items: [
      { title: "Surgery to remove it", text: "With transplant, usually the first choice for cure when the patient and the remaining liver are fit enough.", from: "nciLiver" },
      { title: "Liver transplant", text: `The Milan criteria allow one tumour under 5 cm, or two to three under 3 cm. By size and number alone, these outlines ${within ? "fall within" : "fall outside"} them.`, from: "nciLiver" },
      { title: "Ablation", text: ablation, from: "spread" },
      { title: "Chemoembolisation, radiation or drug treatment", text: "Discussed when surgery and ablation aren't possible.", from: "nciLiver" },
    ] as Item[],
  };
  const spread = {
    when: "If it has spread from the bowel",
    items: [
      { title: "Surgery to remove it", text: "Considered when tumours are few, clear of major vessels, and enough liver would remain.", from: "nciColon" },
      { title: "Ablation", text: ablation, from: "spread" },
      { title: "Chemotherapy", text: "Before or after surgery, or to shrink tumours that can't yet be removed.", from: "nciColon" },
    ] as Item[],
  };
  const benign = { when: "If it is benign", items: [{ title: "Often nothing", text: "Simple cysts, haemangiomas and similar findings with clearly benign features need no follow-up.", from: "acr" }] as Item[] };
  return { next, later: has("cancer") && !has("cirrhosis") ? [spread, primary, benign] : [primary, spread, benign] };
}

function lung(f: Finding, all: Finding[], has: Has): Advice {
  const next: Item[] = [];
  const mean = (f.long + f.short) / 2;
  const about = `Averaging its length and width gives ${Math.round(mean)} mm.`;
  if (has("cancer") || has("immune") || has("young")) next.push({ title: "Judge it on the whole case", text: "The nodule follow-up guide doesn't cover known cancer, weak immunity or people under 35.", from: "fleischner" });
  else if (has("symptoms")) next.push({ title: "Refer for full assessment", text: "The follow-up guide is for nodules found by chance, not for a patient with symptoms.", from: "fleischner" });
  else if (mean < 6) next.push({ title: has("risk") ? "Consider CT at 12 months" : "No routine follow-up", text: `${about} Under 6 mm the chance of cancer is low.`, from: "fleischner" });
  else if (all.length > 1) next.push({ title: "CT at 3 to 6 months", text: `${about} Advised when there are several solid nodules, guided by the most suspicious one.`, from: "fleischner" });
  else if (mean <= 8) next.push({ title: "CT at 6 to 12 months", text: `${about} Then consider another at 18 to 24 months.`, from: "fleischner" });
  else next.push({ title: "CT at 3 months, PET/CT or a tissue sample", text: `${about} Any of the three may be considered for a single solid nodule over 8 mm.`, from: "fleischner" });
  next.push({ title: "Confirm with a biopsy", text: "Treatment depends on the cell type and stage. This outline shows neither.", from: "nciLung" });
  return {
    next,
    later: [
      {
        when: "If it is early lung cancer (stage I)",
        items: [
          { title: "Surgery", text: "The treatment of choice: removing the lobe, or a smaller part when that is appropriate.", from: "nciLung" },
          { title: "Radiation", text: "For patients who can't have surgery or choose not to.", from: "nciLung" },
          { title: "Drugs after surgery", text: "For some stage IB tumours, guided by size and by EGFR and ALK tests.", from: "nciLung" },
        ],
      },
      {
        when: "If it has reached lymph nodes (stage II or III)",
        items: [
          { title: "Surgery with drug treatment", text: "Chemotherapy, immunotherapy or targeted drugs before or after, if it can be removed.", from: "nciLung" },
          { title: "Chemotherapy with radiation", text: "When it can't be removed. Immunotherapy may follow.", from: "nciLung" },
        ],
      },
      { when: "If it has spread further (stage IV)", items: [{ title: "Drugs matched to the tumour", text: "Chemotherapy, immunotherapy or targeted drugs, chosen after testing the tumour for changes such as EGFR and ALK.", from: "nciLung" }] },
    ],
  };
}

/** Diameter narrowing at which guidelines call a blockage significant. */
export const significantAt = (block: Block) => (block.site === "left-main" ? 50 : 70);

export function grade(block: Block) {
  if (block.percent >= significantAt(block)) return "Significant";
  return block.percent >= 40 ? "Intermediate" : "Below the treatment range";
}

/** Share of the channel's area lost, for a round channel. */
export const areaLost = (percent: number) => Math.round((1 - (1 - percent / 100) ** 2) * 100);

export function heartAdvice(block: Block, facts: Set<string>): Advice {
  const has: Has = (f) => facts.has(f);
  const main = block.site === "left-main";
  const level = grade(block);
  const next: Item[] = [{ title: "Medicines and risk factors first", text: "Cholesterol, blood pressure, smoking, diabetes and exercise. This applies whatever else is done.", from: "chronic" }];
  if (level === "Intermediate") next.push({ title: "Pressure-wire test (FFR or iFR)", text: "Measures whether this narrowing really limits flow. If it doesn't, a stent shouldn't be placed.", from: "revasc" });
  if (level === "Significant") {
    if (main) {
      next.push({ title: "Bypass surgery", text: "Recommended to improve survival when the left main artery is significantly narrowed.", from: "revasc" });
      next.push({ title: "Stent", text: "Reasonable in selected patients whose arteries suit a stent as well as surgery.", from: "revasc" });
    } else {
      if (has("multi") && has("weak")) next.push({ title: "Bypass surgery", text: "Recommended to improve survival with several narrowed arteries and an ejection fraction of 35% or less.", from: "revasc" });
      else if (has("multi") && has("diabetes") && block.site.startsWith("lad")) next.push({ title: "Bypass surgery over stents", text: "Recommended in diabetes when several arteries are narrowed, including the anterior descending.", from: "revasc" });
      if (has("angina")) next.push({ title: "Stent or bypass for symptoms", text: "Recommended when angina still limits daily life despite medicines.", from: "chronic" });
      else next.push({ title: "Opening it may not be needed", text: "In stable disease without troublesome angina, medicines alone are often enough.", from: "chronic" });
    }
  }
  if (level !== "Below the treatment range" && (main || has("multi"))) next.push({ title: "Heart Team meeting", text: "A cardiologist and a heart surgeon decide together when disease is complex.", from: "revasc" });
  return {
    urgent: has("rest") ? { title: "Treat as an emergency", text: "Chest pain at rest or getting worse can be a heart attack. Call an ambulance. Don't wait for this page.", from: "chestPain" } : undefined,
    next,
    later: [],
  };
}

export const scanAdvice = (kind: Kind, finding: Finding, all: Finding[], facts: Set<string>) => (kind === "liver" ? liver : lung)(finding, all, (f) => facts.has(f));

export function sourcesOf(advice: Advice) {
  const items = [...(advice.urgent ? [advice.urgent] : []), ...advice.next, ...advice.later.flatMap((l) => l.items)];
  return [...new Set(items.map((i) => i.from))];
}
