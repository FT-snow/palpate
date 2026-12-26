# Devpost submission

Copy each block into the field of the same name.

## Project name

Palpate

## Elevator pitch (tagline)

Take anatomy apart with your hands. Turn, slice and pull apart six 3D organs with a webcam, then test yourself on every part.

## Thumbnail

`docs/thumbnail.jpg` (3:2)

## Project story

### Inspiration

You can read about the heart for weeks and still not know what sits behind what. Anatomy is three-dimensional, but most of it is studied from flat pages. Cadaver time is short, and headsets cost money that many students don't have.

Nearly every student already has a laptop with a webcam. I wanted to see how much of the feeling of taking something apart could come from just that.

To *palpate* is to examine the body by touch.

### What it does

Palpate puts six organs in your browser: heart, lungs, liver, kidney, eye and brain, with 111 named structures. You work on them with your bare hands.

- **Pinch and drag** to turn the organ. Pinch with both hands to zoom.
- **Point** at a structure to see its name, its Latin name, what it does and why it matters in the clinic.
- **Pinch it and pull** to take it out and see what was behind it.
- **Hold your hand flat** to slice through at any angle.
- **Spread your palm** to separate the whole organ.
- **Hold a fist** to put everything back.

Each organ has a guided tour. In the heart, you follow the blood through all four chambers. X-ray shows one structure through all the others. Then *Test me* asks you to find every part and lists the ones you missed.

No webcam? Press *Watch a demo*, or use a mouse, a touchscreen or a keyboard.

### How I built it

- **Hands.** MediaPipe finds 21 joints per hand in a web worker, so it never slows the 3D view. My own recogniser turns those joints into poses, and a state machine turns poses over time into one action.
- **Organs.** The models come from the Human Reference Atlas. A Blender script joins, cleans, colours and shades them, and works out how each part should move when the organ separates.
- **3D.** Three.js, with a custom shader that makes cut surfaces look solid and a fast lookup for whatever you are pointing at.
- **App.** Next.js, React and TypeScript on Vercel.

Everything runs on your device. The camera picture is never uploaded, and the app never displays it.

I used an AI coding assistant while building this.

### Challenges I ran into

**Real hands are messy.** My first recogniser passed all its tests and still missed a third of real pinches. So I measured it on photos of real people, found that flat 2D distances fail as soon as a hand tilts, and rebuilt it on 3D joints.

**Every gesture passes through another one.** Closing a fist looks like a pinch for a moment. Letting go of a pinch looks like an open palm. Each pose now has to hold for a time that matches how hard it is to undo, and the app ignores poses that can only be a hand on its way somewhere else.

**Organs are hollow meshes.** Slice one and you see an empty shell. The shader detects the inside of the surface and shades it as flat, solid tissue.

### Accomplishments that I'm proud of

- On 1,107 photos of real hands that I had not used for tuning, it reads the gesture correctly **94.2%** of the time. Pinches went from 66% to 90%, and flat hands from 62% to 94%.
- The demo is not an animation. It poses a model hand and feeds its joints through the same recogniser you use, so it also tests the app from end to end.
- It needs no headset, no account and no install.

### What I learned

Passing tests that I wrote myself told me very little. Measuring on hands I had never seen told me what to fix. I also learned that a gesture interface is mostly about what *not* to react to.

### What's next for Palpate

- Have clinicians review the notes and tours. They have not been reviewed yet, so Palpate is for study, not diagnosis.
- Test with medical students, and measure whether they remember more than they do from a textbook.
- Add more organs, and shared sessions so a teacher can lead a class.

## Built with

`next.js`, `react`, `typescript`, `three.js`, `webgl`, `glsl`, `mediapipe`, `computer-vision`, `blender`, `python`, `bun`, `vercel`

## Try it out links

- https://palpate.vercel.app
- https://github.com/FT-snow/palpate

## Image gallery, in this order

| File | Caption |
| --- | --- |
| `docs/2-pull.jpg` | Point at the right ventricle, pinch, and pull it out |
| `docs/3-slice.jpg` | A flat hand cuts straight through |
| `docs/4-separate.jpg` | Spread your palm to take the whole heart apart |
| `docs/5-blood.jpg` | The heart tour follows the blood |
| `docs/6-brain.jpg` | X-ray shows the hippocampus inside the brain |
| `docs/7-test.jpg` | Test yourself on every part |
| `docs/1-title.jpg` | The title page |

## Video demo link

Upload `palpate-pitch.mp4`, or your own OBS recording, to YouTube as Public or Unlisted and paste the link. The captions are in `palpate-pitch.srt`.

Suggested title: **Palpate: take anatomy apart with your hands**

Suggested description:

> Six 3D organs you control with your bare hands and a webcam. Try it: https://palpate.vercel.app
> A project by snow.
> Models adapted from the Human Reference Atlas (HuBMAP Consortium), CC BY 4.0.

## Short pitches

**One sentence.** Palpate lets medical students take six 3D organs apart with their bare hands, using only a laptop and its webcam.

**Thirty seconds.** Anatomy is three-dimensional, but most students learn it from flat pages. Palpate puts six organs in the browser and lets you work on them with your hands. Pinch to turn, point to identify, pull a part out, or slice straight through. Then it tests you on all 111 structures. No headset and no install, and the video never leaves your device.

## Questions judges may ask

**Is that a real hand in the video?** In the edited film it is the app's demo hand, which runs through the same recogniser as a camera hand. In the OBS recording it is mine.

**How accurate is it?** 94.2% on 1,107 photos of real hands kept apart from tuning. It struggles with very distant hands, hands cut off by the frame and washed-out pictures.

**Is the content medically reviewed?** The 3D models come from a published reference atlas. The notes have not been reviewed by a clinician yet.

**What about privacy?** Hand detection runs in the browser. No camera frame is sent anywhere.

## Before you submit

- [ ] Read the Inspiration section. If you have a true personal reason, put it first.
- [ ] Check the hackathon's rules on AI tools and on when the project had to be built.
- [ ] Make the GitHub repo public, or invite the judges. It is private now, so the link gives them a 404.
- [ ] Upload the video and paste its link.
- [ ] Add teammates, and pick the prize categories.
- [ ] Open both links in a private window before you press Submit.
