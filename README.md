# Palpate

**Take anatomy apart with your hands.** AI reads your hands through an ordinary webcam, so medical students can turn, slice and pull apart six 3D organs.

**Try it: [palpate.vercel.app](https://palpate.vercel.app)**. No webcam? Press *Watch a demo*, or use a mouse.

![A heart coming apart above an open palm](docs/thumbnail.jpg)

A project by snow.

## AI for healthcare: why this helps

The World Health Organization [projects a shortage of 11.1 million health workers by 2030](https://www.who.int/news/item/19-10-2026-one-in-four-doctors-nearing-retirement-age-as-who-warns-of-global-health-workforce-gap). Training more of them starts with anatomy, a three-dimensional subject that is still often learned from flat pages.

| Problem | What Palpate does |
| --- | --- |
| Lab time is short and headsets are expensive | Needs only a laptop and its webcam |
| Flat pictures hide what sits behind what | Lets you pull a part out and see |
| Reading is not recall | Tests you on all 111 structures and lists what you missed |
| Cameras in study spaces raise privacy worries | Runs the AI on the device and uploads no video |

**Where the AI is.** Two neural networks in MediaPipe find a hand and its 21 joints in each frame. Palpate's own recogniser, tuned on photos of real hands, turns those joints into gestures.

**What the AI does not do.** It does not diagnose, and the hand tracking has no say in the medical content. Whether Palpate improves learning has not been tested yet.

## What you can do

- Turn, zoom, slice and separate the heart, lungs, liver, kidney, eye and brain: 111 named structures.
- Point at a structure to see its name, its Latin name, what it does and why it matters in the clinic.
- Pinch it and pull it out to see what was behind it.
- Take a guided tour of each organ. In the heart, you follow the blood.
- Use X-ray to see one structure through all the others.
- Test yourself on every part, then go back over the ones you missed.

| Pull a part out | Slice through |
| --- | --- |
| ![](docs/2-pull.jpg) | ![](docs/3-slice.jpg) |
| **Follow the blood** | **X-ray** |
| ![](docs/5-blood.jpg) | ![](docs/6-brain.jpg) |

## Gestures

| Gesture | What it does |
| --- | --- |
| Pinch and drag | Rotate |
| Pinch with both hands, move apart or together | Zoom |
| Point and hold still | Identify a part |
| Point at a part, then pinch and drag | Pull it out |
| Spread palm | Separate the parts |
| Flat hand, fingers together | Slice |
| Hold a fist | Put everything back. In a tour or test: go on |

With a mouse: drag, scroll, click, and Shift-drag to pull a part out. With a keyboard: arrow keys turn, `+` and `-` zoom, `R` puts everything back, `Esc` leaves a tour or test.

## How well do the gestures work?

On 1,107 photos of real hands that were not used for tuning, Palpate read the gesture correctly **94.2%** of the time. That includes signs it should ignore, such as a thumbs-up. [eval/README.md](eval/README.md) has the method, its limits and the numbers for each gesture. Run it with `bun run eval`.

## How it works

```
webcam ─► worker: MediaPipe finds 21 joints per hand
              │
              ▼
          HandTracks      keeps each hand's identity, smooths jitter
              ▼
          readPose        joints ─► pinch, point, open, blade, fist or none
              ▼
          GestureMachine  poses over time ─► one action, with no accidental triggers
              ▼
          Pilot ─► Stage  Three.js: rotate, pick, pull, slice, separate
```

Everything runs in the browser. Camera frames go to a worker on the same device and are thrown away. Nothing is uploaded, and the app never shows you the video.

The demo uses the same pipeline. It poses a model hand, hands its joints to the recogniser and lets the app respond, so it also serves as an end-to-end test.

| Where | What |
| --- | --- |
| `lib/gestures.ts` | Poses, timing rules, smoothing |
| `lib/tracker.ts`, `lib/tracker.worker.ts` | Camera and hand detection |
| `lib/pilot.ts` | Carries out gestures on the model |
| `lib/stage.ts` | 3D view, slicing, picking, labels, blood flow |
| `lib/demo.ts`, `lib/handmodel.ts` | The demo and its model hand |
| `lib/tours.ts`, `content/anatomy.json` | Tours, and all 111 parts with their notes |
| `pipeline/build.py` | Blender script that cleans, colours and shades the models |

**Built with** Next.js, React, TypeScript, Three.js, three-mesh-bvh, MediaPipe, Blender, Bun and Vercel.

## Run it

```bash
bun install
bun run dev    # http://localhost:3000
bun run test   # gesture tests
bun run eval   # gesture accuracy on real hands
```

The camera needs `localhost` or HTTPS.

To rebuild the models, put the source GLBs in `pipeline/raw` and run `pipeline/build.sh [organ ...]`. Set `BLENDER` if Blender is somewhere else. File names are listed under `sources` in `content/anatomy.json`; download them from the [HRA 3D reference library](https://humanatlas.io/3d-reference-library).

## Known limits

- The clinical notes and tours were drafted with AI help and have not been reviewed by a clinician. Palpate is for study, not diagnosis.
- The path of the blood is a simplified illustration, not a flow simulation.
- In the source data the renal vein stops short of the kidney.
- Hands are hard to read when they are very far away, cut off by the frame or in poor light. The app tells you when that happens.

## Credits

- Models adapted from the Human Reference Atlas 3D Reference Object Library (HuBMAP Consortium), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: parts were grouped and relabelled, vessels trimmed, meshes smoothed and simplified, and colour and shading added.
- Hand tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe), Apache 2.0.
- Test photos from [HaGRID](https://github.com/hukenovs/hagrid), CC BY-SA 4.0. Only hand landmarks are included here, no photos.

Code is under the [MIT licence](LICENSE).
