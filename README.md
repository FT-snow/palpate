# Palpate, iteration 2

The second design: an anatomy atlas plate. The first is in `palpate`.

Take anatomy apart with your hands. Six organs in the browser, controlled by hand gestures through a webcam, or by mouse and touch. Built for medical students.

Hand tracking runs on the device. No video is uploaded.

## Run it

```bash
bun install
bun run dev
bun run test
```

The camera needs `localhost` or HTTPS.

## Gestures

| Gesture | What it does |
| --- | --- |
| Pinch and drag | Rotate |
| Pinch with both hands, move apart or together | Zoom |
| Point and hold still | Identify a part |
| Point at a part, then pinch and drag | Pull it out |
| Spread palm | Separate the parts |
| Flat hand, fingers together | Slice |
| Hold a fist | Put everything back |

With a mouse: drag, scroll, click, and Shift-drag to pull a part out.

## How it fits together

- `content/anatomy.json`: every part, with its source meshes, tissue, explode direction, description and clinical note. Blender and the app both read it.
- `pipeline/build.py`: Blender script that joins, cleans, trims, colours and shades the meshes.
- `lib/gestures.ts`: turns hand landmarks into poses, and poses into actions. `lib/tracker.ts` runs the camera.
- `lib/stage.ts`: the 3D view.

To rebuild models, put the source GLBs in `pipeline/raw` and run `pipeline/build.sh [organ ...]`. Set `BLENDER` if Blender is somewhere else. File names are listed under `sources` in `content/anatomy.json`; download them from the [HRA 3D reference library](https://humanatlas.io/3d-reference-library).

## Credits

Models are adapted from the Human Reference Atlas 3D Reference Object Library (HuBMAP Consortium), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Changes: parts were grouped and relabelled, vessels trimmed, meshes smoothed and simplified, and colour and shading added.

Hand tracking uses [MediaPipe](https://ai.google.dev/edge/mediapipe) (Apache 2.0).

The clinical notes have not been reviewed by a clinician. For study, not diagnosis.
