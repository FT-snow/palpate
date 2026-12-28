# Palpate

**Take anatomy apart with your hands.** AI rebuilds a patient's organ from a CT scan, with its possible tumours. A webcam reads your hands, so doctors and students can turn it, slice it and pull it apart.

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

In the scan reader, TotalSegmentator's neural networks outline the organ, its vessels and possible tumours.

**What the AI does not do.** It does not diagnose or choose a treatment. Everything it outlines is called a *possible finding*, for a doctor to confirm. The treatment options are fixed rules written from published guidance, not AI output. Whether Palpate improves learning or care has not been tested.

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

## Patients

Open **Patients** to work on a real CT scan.

![A patient's liver rebuilt from CT, beside the scan](docs/8-liver-scan.jpg)

- **Two sample scans**, a liver and a pair of lungs, rebuilt in 3D from what the AI outlined. Each possible finding has its size, volume, segment or lobe, and distance to the nearest vessel.
- **The CT beside the model.** Scroll through the slices, compare the AI's outline with the expert's, and press *Cut model* to slice the organ at the same level.
- **Honest about mistakes.** On the liver scan, the AI outlined a third spot that the expert did not mark, and the app says it may be a false alarm. On the lung scan it drew the tumour at about a third of the expert's volume.
- **Options.** Tick what you know about the patient (cirrhosis, cancer elsewhere, symptoms) and the list changes. Every option links to its source.
- **Blocked arteries.** Choose a coronary artery and how narrow it is, and see it on the heart with the options guidelines discuss. You enter this yourself: Palpate does not read blockages from a scan.

### Winter, during cancer treatment

Cold air is harder on some people having cancer treatment. Oxaliplatin, a bowel cancer drug, can make the hands, mouth and throat react to cold. Numb hands miss frostbite, and a fall is worse with low platelets.

Open **Patients**, then **Winter**. Set the temperature, or use today's weather, and watch a cold breath go down the airway. Tick what applies, and Palpate writes a plan for going out safely, with a source for every line. It can be printed.

![A cold breath in the lungs, beside the winter plan](docs/11-winter.jpg)

### Read your own CT

The reader runs on your computer, so the scan is never uploaded. It needs [uv](https://docs.astral.sh/uv/) and an NVIDIA graphics card. It was built and tested on 4 GB of graphics memory, on Linux under Windows (WSL).

```bash
bash pipeline/scan/reader.sh
```

Then press **Read your own CT** and choose a NIfTI file, or a `.zip` of DICOM images, of a liver or lungs. The first run downloads the AI models.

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
| `lib/scan.ts`, `lib/options.ts` | Patient scans, and the rules behind the options |
| `lib/winter.ts` | The winter plan and its rules |
| `pipeline/scan/` | Reads a CT: outlines, measurements, 3D model, local reader |
| `pipeline/build.py` | Blender script that cleans, colours and shades the models |

**Built with** Next.js, React, TypeScript, Three.js, three-mesh-bvh, MediaPipe, TotalSegmentator, Python, Blender, Bun and Vercel.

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
- Palpate is not a medical device. The scan reader can miss tumours, outline healthy tissue and get sizes wrong. "Nothing found" is not an all-clear.
- The treatment options cover common cases only, were drafted with AI help, and have not been reviewed by a clinician.
- The sample scans come from a public dataset that may overlap with the data the AI was trained on, so how well it does on them says little about new patients.
- The winter plan is general advice, drafted with AI help from the linked sources. The breath in the lungs is an illustration, not a simulation.
- *Use the weather here* sends your position, rounded to about 10 km, to [Open-Meteo](https://open-meteo.com). Nothing else you enter is sent.
- The path of the blood is a simplified illustration, not a flow simulation.
- In the source data the renal vein stops short of the kidney.
- Hands are hard to read when they are very far away, cut off by the frame or in poor light. The app tells you when that happens.

## Credits

- Models adapted from the Human Reference Atlas 3D Reference Object Library (HuBMAP Consortium), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: parts were grouped and relabelled, vessels trimmed, meshes smoothed and simplified, and colour and shading added.
- Sample CT scans and expert outlines from the [Medical Segmentation Decathlon](http://medicaldecathlon.com), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The files made from them are shared under the same licence ([details](public/models/SCANS-LICENSE.md)).
- Scan outlines by [TotalSegmentator](https://github.com/wasserth/TotalSegmentator) (Wasserthal and others, 2023), Apache 2.0. Only its openly licensed models are used.
- Weather by [Open-Meteo](https://open-meteo.com), CC BY 4.0.
- Hand tracking by [MediaPipe](https://ai.google.dev/edge/mediapipe), Apache 2.0.
- Test photos from [HaGRID](https://github.com/hukenovs/hagrid), CC BY-SA 4.0. Only hand landmarks are included here, no photos.

Code is under the [MIT licence](LICENSE).
