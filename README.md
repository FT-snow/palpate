# Palpate

**Take anatomy apart with your hands.** Six 3D organs for medical students, controlled by hand gestures through an ordinary webcam.

**Try it: [palpate.vercel.app](https://palpate.vercel.app)**. No webcam? Press *Watch a demo*, or use a mouse.

![A heart coming apart above an open palm](docs/thumbnail.jpg)

A project by snow.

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

- The clinical notes and tours have not been reviewed by a clinician. Palpate is for study, not diagnosis.
- The path of the blood is a simplified illustration, not a flow simulation.
- In the source data the renal vein stops short of the kidney.
- Hands are hard to read when they are very far away, cut off by the frame or in poor light. The app tells you when that happens.

## Credits

- Models adapted from the Human Reference Atlas 3D Reference Object Library (HuBMAP Consortium), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: parts were grouped and relabelled, vessels trimmed, meshes smoothed and simplified, and colour and shading added.
- Hand tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe), Apache 2.0.
- Test photos from [HaGRID](https://github.com/hukenovs/hagrid), CC BY-SA 4.0. Only hand landmarks are included here, no photos.

Code is under the [MIT licence](LICENSE).
