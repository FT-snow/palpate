import type { OrganId } from "./anatomy";
import { SITES, type Block, type SiteId } from "./scan";

export type Step = {
  title: string;
  text: string;
  part?: string;
  explode?: number;
  cut?: ["sagittal" | "coronal" | "axial", number];
  /** Fade everything except the part. */
  through?: boolean;
  /** Direction to look from: subject's left, up, front. */
  view?: [number, number, number];
  /** Heart only: show blood moving. */
  flow?: "right" | "left" | "both";
  /** Heart only: where to draw a narrowing. */
  block?: Block;
};

export const TOURS: Record<OrganId, { name: string; steps: Step[] }> = {
  heart: {
    name: "Follow the blood",
    steps: [
      { title: "Two pumps, side by side", text: "The right side sends blood to the lungs. The left side sends it to the body. Blue marks blood low in oxygen, red marks blood rich in it.", through: true, flow: "both", view: [0, 0, 1] },
      { title: "In through the great veins", text: "The venae cavae empty into the right atrium. No valve worth the name guards the way in, so pressure here shows in the neck veins.", part: "right-atrium", through: true, flow: "right", view: [-0.5, 0.1, 0.85] },
      { title: "The right ventricle", text: "Blood drops through the tricuspid valve, then turns sharply up to the pulmonary valve. The wall is thin because the lungs offer little resistance.", part: "right-ventricle", through: true, flow: "right", view: [0, 0, 1] },
      { title: "Back from the lungs", text: "Pulmonary veins return bright blood to the left atrium, at the back of the heart. They are the only veins that normally carry oxygen-rich blood after birth.", part: "left-atrium", through: true, flow: "left", view: [0.2, 0.25, -0.95] },
      { title: "The left ventricle", text: "The mitral valve opens and the strongest chamber fills. Cut through it and compare the two walls.", part: "left-ventricle", cut: ["coronal", 0], view: [0.15, 0.05, 1] },
      { title: "Out to the body", text: "The aortic valve opens and blood climbs the ascending aorta. The coronary arteries leave just above the valve, so the heart feeds itself first.", part: "ascending-aorta", through: true, flow: "left", view: [-0.2, 0.2, 0.95] },
    ],
  },
  lungs: {
    name: "Down the airway",
    steps: [
      { title: "The trachea", text: "C-shaped rings hold it open. The gap faces backwards, so the oesophagus can bulge forward when you swallow.", part: "trachea", view: [0.15, 0.05, 1] },
      { title: "The right-hand bend", text: "The right main bronchus is wider and steeper. That is why an inhaled peanut usually ends up on the right.", part: "main-bronchi", through: true, view: [0, 0, 1] },
      { title: "The bronchial tree", text: "Lobar bronchi divide into segmental bronchi. Each segment has its own airway and artery, so a surgeon can remove one and leave its neighbours.", part: "segmental-bronchi", through: true, view: [0.3, 0.1, 0.95] },
      { title: "The right middle lobe", text: "It touches the right border of the heart. When it fills with fluid, that border blurs on an X-ray.", part: "r-middle", explode: 0.4, view: [-0.45, 0, 0.9] },
      { title: "The lingula", text: "The left lung has no middle lobe. This tongue of the upper lobe is its counterpart, and it touches the left border of the heart.", part: "l-lingula", explode: 0.4, view: [0.45, 0, 0.9] },
    ],
  },
  liver: {
    name: "A surgeon's map",
    steps: [
      { title: "Two supplies", text: "The portal vein brings about three quarters of the blood, straight from the gut. The hepatic artery brings the rest, and around half of the oxygen.", part: "portal-vein", through: true, view: [0, -0.15, 1] },
      { title: "The planes between", text: "Three hepatic veins run between the sections. Surgeons follow them like borders on a map.", part: "hepatic-veins", through: true, view: [0, 0.35, 0.95] },
      { title: "Eight segments", text: "Every segment has its own inflow, bile duct and drainage. One can come out while the rest keeps working.", explode: 0.55, view: [0, 0.05, 1] },
      { title: "The independent one", text: "The caudate lobe drains directly into the vena cava. If the hepatic veins clot, it often survives and swells.", part: "seg-1", through: true, view: [0.1, 0.1, -1] },
      { title: "The falciform ligament", text: "It looks like the border between left and right, but it isn't. The true line runs from the gallbladder to the vena cava.", part: "falciform", view: [0.1, 0, 1] },
    ],
  },
  kidney: {
    name: "How urine leaves",
    steps: [
      { title: "Cortex and medulla", text: "Blood is filtered in the pale outer cortex. The darker pyramids beneath it concentrate the urine.", part: "cortex", cut: ["coronal", 0], view: [-0.2, 0.1, 1] },
      { title: "The pyramids", text: "Each cone drains through its tip. They work close to the limit of their oxygen supply, so low blood pressure harms them early.", part: "pyramids", through: true, view: [-0.3, 0.1, 0.95] },
      { title: "The calyces", text: "Small cups catch urine at each tip and join into larger ones. When the exit is blocked, these are the first to swell.", part: "calyces", through: true, view: [-0.35, 0.05, 0.95] },
      { title: "Pelvis and ureter", text: "Waves of muscle push urine down. The narrow join between the two is a common place for a stone to stick.", part: "pelvis-ureter", through: true, view: [-0.3, 0, 0.95] },
      { title: "Layer by layer", text: "Capsule, cortex, columns, pyramids, calyces, pelvis. Pull any of them out and look inside.", explode: 1, view: [0, 0.1, 1] },
    ],
  },
  eye: {
    name: "The path of light",
    steps: [
      { title: "The cornea", text: "Light bends here first, and most. About two thirds of the eye's focusing happens at this clear surface.", part: "cornea", view: [0.55, 0.15, 0.85] },
      { title: "The iris", text: "A ring of muscle sets the size of the pupil. Shine a torch in one eye and both should shrink.", part: "iris", view: [0.45, 0.15, 0.9] },
      { title: "The lens", text: "It rounds up to focus on near things. It stiffens with age, which is why reading glasses arrive in the forties.", part: "lens", cut: ["sagittal", 0], view: [0.95, 0.1, 0.3] },
      { title: "The retina", text: "Light passes through the nerve layers before it reaches the rods and cones at the back.", part: "retina", cut: ["sagittal", 0], view: [0.95, 0.1, 0.3] },
      { title: "Sharpest, and blind", text: "The macula gives your sharpest vision. Just to the side, the optic disc has no receptors at all: your blind spot.", part: "macula", cut: ["sagittal", 0], view: [0.8, 0.1, 0.6] },
    ],
  },
  brain: {
    name: "From cortex to core",
    steps: [
      { title: "Moving and feeling", text: "The motor cortex sits just in front of the central sulcus and the sensory cortex just behind it. Each runs the opposite side of the body.", part: "motor", view: [0.8, 0.45, 0.4] },
      { title: "Understanding speech", text: "On the dominant side, damage at the back of the temporal lobe leaves speech that flows but makes no sense.", part: "temporal", view: [1, 0, 0.15] },
      { title: "The hippocampus", text: "Curled inside the temporal lobe, it turns today into memory. It is among the first regions to shrink in Alzheimer's disease.", part: "hippocampus", through: true, view: [0.8, 0.2, 0.55] },
      { title: "The basal ganglia", text: "The caudate and putamen help choose which movements to allow. Lose their dopamine supply and movement slows, as in Parkinson's disease.", part: "caudate", through: true, view: [0.75, 0.25, 0.6] },
      { title: "The ventricles", text: "Cerebrospinal fluid is made here and flows down to the fourth ventricle. Block the narrow aqueduct and the chambers above it swell.", part: "ventricles", through: true, view: [0.9, 0.2, 0.4] },
      { title: "The brainstem", text: "Breathing, heart rate and waking all depend on this stalk. That is why pressure on it is an emergency.", part: "medulla", cut: ["sagittal", 0.12], view: [1, 0.05, 0.1] },
    ],
  },
};

const narrowed = (site: SiteId, percent: number, text: string): Step => ({ title: SITES[site].name, text, part: SITES[site].part, through: true, view: SITES[site].view, block: { site, percent } });

export const BLOCKAGE_TOUR: Step[] = [
  narrowed("left-main", 60, "Everything the left coronary system feeds hangs on this short stem. Guidelines call it significant from 50%, not 70%."),
  narrowed("lad-proximal", 80, "A blockage this early in the vessel puts the front wall, the apex and most of the septum at risk."),
  narrowed("circumflex", 75, "It feeds the side wall. A blockage here can be easy to miss on a standard 12-lead ECG."),
  narrowed("rca-mid", 75, "In most people it feeds the atrioventricular node, so an infarct here can cause heart block."),
];

export const WINTER_TOUR: Step[] = [
  { title: "One cold breath", text: "Winter air comes in cold and warms on its way down. Blue marks cold air and orange marks warm. It is an illustration, not a simulation.", part: "trachea", through: true, view: [0.1, 0.1, 1] },
  { title: "When the throat feels it", text: "Oxaliplatin, used for bowel cancer, can make nerves react to cold. People feel tingling in the hands, feet, mouth or throat, often within two days of a dose.", part: "trachea", through: true, view: [0.55, 0.15, 0.85] },
  { title: "It usually passes", text: "The drug's label says this usually clears within 14 days, but often returns with the next dose. A scarf over the nose and mouth helps keep cold air out.", part: "main-bronchi", through: true, view: [0, 0.1, 1] },
  { title: "Infections in winter", text: "Chemotherapy can weaken the immune system. A fever of 38 °C or more is an emergency, even in someone who feels well.", part: "l-basal", through: true, view: [0.35, 0, 0.95] },
];
