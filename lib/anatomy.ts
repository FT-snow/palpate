import content from "@/content/anatomy.json";

export type OrganId = keyof typeof content;

export type Part = { id: string; name: string; latin: string; tissue: string; note: string; clinical: string; startHidden?: boolean };
export type Organ = { name: string; latin: string; blurb: string; view?: number[]; parts: Part[] };

/** One mesh in a built model, written by pipeline/build.py. */
export type MeshInfo = {
  mesh: string;
  part: string;
  name: string;
  centre: number[];
  size: number;
  explode: number[];
  tris: number;
  tissue?: string;
};

export const ORGANS = content as unknown as Record<OrganId, Organ>;
export const ORGAN_IDS = Object.keys(content) as OrganId[];

export const tissuesOf = (organ: Organ) => Object.fromEntries(organ.parts.map((p) => [p.id, p.tissue]));

/** Parts that cover the organ and start out of the way. */
export const startHidden = (organ: Organ) => new Set(organ.parts.filter((p) => p.startHidden).map((p) => p.id));

export const TISSUE_LOOK: Record<string, { opacity?: number; roughness?: number; wet?: number; bump?: number }> = {
  membrane: { opacity: 0.12, roughness: 0.3, wet: 0.8, bump: 0.1 },
  clear: { opacity: 0.32, roughness: 0.08, wet: 1, bump: 0 },
  fluid: { opacity: 0.24, roughness: 0.1, wet: 1, bump: 0 },
  lens: { opacity: 0.62, roughness: 0.12, wet: 1, bump: 0 },
  pleura: { opacity: 0.4 },
  csf: { opacity: 0.6, roughness: 0.15, wet: 1, bump: 0 },
  artery: { roughness: 0.38, wet: 0.6, bump: 0.2 },
  vein: { roughness: 0.38, wet: 0.6, bump: 0.2 },
  portal: { roughness: 0.38, wet: 0.6, bump: 0.2 },
  cartilage: { roughness: 0.34, wet: 0.6, bump: 0.15 },
  sclera: { roughness: 0.3, wet: 0.8, bump: 0.1 },
  pupil: { roughness: 0.2, bump: 0 },
  white: { roughness: 0.6, wet: 0.15 },
  lesion: { roughness: 0.55, wet: 0.2, bump: 0.8 },
};

/** Key colours for the part list, matching the TISSUE table in pipeline/build.py. */
export const TISSUE_INK: Record<string, string> = {
  muscle: "#c05850",
  muscleDark: "#ac5053",
  muscleLight: "#d27a6c",
  valve: "#f6dcc2",
  artery: "#dc3934",
  vein: "#4766a6",
  portal: "#875fac",
  airway: "#eec2b5",
  airwayDark: "#dca39a",
  cartilage: "#e8f0ee",
  pleura: "#dc9f9c",
  lungA: "#d28481",
  lungB: "#d89c87",
  lungC: "#bb6a70",
  liverA: "#84392c",
  liverB: "#924536",
  liverC: "#75312a",
  membrane: "#ebd0c2",
  ligament: "#f3e8d0",
  fat: "#f6d58f",
  kidneyCortex: "#b95f4d",
  kidneyColumn: "#cb7a64",
  kidneyPyramid: "#a6404a",
  urinary: "#f6d89f",
  mucosa: "#e89792",
  clear: "#dcf0f6",
  fluid: "#b9e2ee",
  iris: "#5f8481",
  pupil: "#141418",
  lens: "#f3ebcb",
  retina: "#e58a5f",
  macula: "#ebb94a",
  nerve: "#f9e5b1",
  choroid: "#8f4439",
  sclera: "#f6f3eb",
  cortexA: "#c88a7f",
  cortexB: "#d2a37a",
  cortexC: "#b9757c",
  cortexD: "#d5ac97",
  cortexE: "#c08766",
  white: "#f6f0e3",
  csf: "#77b9cf",
  nucleusA: "#c8846c",
  nucleusB: "#dcac6c",
  nucleusC: "#9fa88a",
  nucleusD: "#b97a8f",
  stemA: "#e8cbae",
  stemB: "#f0d8c0",
  cerebellum: "#b57266",
  lesion: "#e8c34a",
};
