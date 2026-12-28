# Devpost submission

Copy each block into the field of the same name.

## Project name

Palpate

## Elevator pitch (tagline)

AI rebuilds a patient's organ from a CT scan, possible tumours included, and puts it in your hands. Turn it, slice it and pull it apart with only a webcam.

## Summary

For forms that ask for 300 words or fewer, use `ABSTRACT.md`.

## Thumbnail

`docs/thumbnail.jpg` (3:2)

## Project story

### Inspiration

The World Health Organization [projects a shortage of 11.1 million health workers by 2030](https://www.who.int/news/item/19-10-2026-one-in-four-doctors-nearing-retirement-age-as-who-warns-of-global-health-workforce-gap). Training more of them starts with anatomy. The body is three-dimensional, but much of anatomy is still learned from flat pages. Lab time is short, and headsets cost money that many students don't have.

Most students already have a laptop with a webcam. I wanted to see whether AI could turn that into a dissection table.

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

**Open a patient.** AI outlines the organ, its vessels and possible tumours on a CT scan, and Palpate rebuilds that patient's organ in 3D beside the CT itself.

- See each possible finding's size, volume, place and distance to the nearest vessel.
- Compare the AI's outline with an expert's, slice by slice.
- Tick what you know about the patient, and see the next steps and treatments that published guidance discusses, each with its source.
- Set a blockage in a coronary artery and see the narrowing on the heart, with the options for it.

**Go out safely in winter.** Oxaliplatin, a bowel cancer drug, can make the hands, mouth and throat react to cold. Palpate shows a cold breath going down the airway at the temperature you set. Patients tick what applies to them and get a plan for before, during and after going out, with a source for every line. It can be printed.

A local reader does the same as the sample scans for your own liver or lung CT, on your own graphics card, so the scan is never uploaded.

### How it helps healthcare

- **It reaches more students.** It needs a laptop and a webcam. No lab, no headset, no licence.
- **It shows what flat pages can't.** Pull the right ventricle out and you see what was behind it.
- **It links structure to care.** Every part has a note on why it matters in the clinic.
- **It checks recall.** *Test me* covers all 111 structures and lists the ones to look at again.
- **It respects privacy.** The AI runs on the device, and no video is uploaded.

Palpate does not diagnose or prescribe. What the AI outlines is a *possible finding* for a doctor to confirm, and the options are fixed rules written from published guidance.

### How I built it

- **The AI.** Two MediaPipe neural networks find each hand and its 21 joints, in a web worker, so it never slows the 3D view. My own recogniser, tuned on 1,170 photos of real people, turns those joints into poses, and a state machine turns poses over time into one action.
- **Scans.** TotalSegmentator's neural networks outline the CT on a 4 GB laptop graphics card. My pipeline measures each finding, blends the thick slices into smooth surfaces and keeps the CT lined up with the 3D model.
- **Organs.** The atlas models come from the Human Reference Atlas. A Blender script joins, cleans, colours and shades them, and works out how each part should move when the organ separates.
- **3D.** Three.js, with a custom shader that makes cut surfaces look solid and a fast lookup for whatever you are pointing at.
- **App.** Next.js, React and TypeScript on Vercel.

Everything runs on your device. The camera picture is never uploaded, and the app never displays it.

I used an AI assistant to write code and to draft the medical notes. The notes still need a clinician's review.

### Challenges I ran into

**Real hands are messy.** My first recogniser passed all its tests and still missed a third of real pinches. So I measured it on photos of real people, found that flat 2D distances fail as soon as a hand tilts, and rebuilt it on 3D joints.

**Every gesture passes through another one.** Closing a fist looks like a pinch for a moment. Letting go of a pinch looks like an open palm. Each pose now has to hold for a time that matches how hard it is to undo, and the app ignores poses that can only be a hand on its way somewhere else.

**Organs are hollow meshes.** Slice one and you see an empty shell. The shader detects the inside of the surface and shades it as flat, solid tissue.

### Accomplishments that I'm proud of

- On 1,107 photos of real hands that I had not used for tuning, it reads the gesture correctly **94.2%** of the time. Pinches went from 66% to 90%, and flat hands from 62% to 94%.
- The demo is not an animation. It poses a model hand and feeds its joints through the same recogniser you use, so it also tests the app from end to end.
- It shows its own mistakes. On the sample liver, the AI outlined a spot the expert did not mark, and Palpate says it may be a false alarm.
- It needs no headset, no account and no install. Only reading your own CT needs a local tool.

### What I learned

Passing tests that I wrote myself told me very little. Measuring on hands I had never seen told me what to fix. I also learned that a gesture interface is mostly about what *not* to react to.

### What's next for Palpate

- Have clinicians review the notes, tours, treatment options and winter plan. They have not been reviewed yet, so Palpate is for study, not diagnosis.
- Measure the scan reader on patients its AI has never seen.
- Test with medical students, and measure whether they remember more than they do from a textbook. I have not shown that yet.
- Add more organs, and shared sessions so a teacher can lead a class.

## Built with

`next.js`, `react`, `typescript`, `three.js`, `webgl`, `glsl`, `mediapipe`, `totalsegmentator`, `computer-vision`, `ai`, `machine-learning`, `healthcare`, `blender`, `python`, `bun`, `vercel`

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
| `docs/8-liver-scan.jpg` | A patient's liver rebuilt from CT, beside the scan |
| `docs/9-options.jpg` | Options from published guidance, with sources |
| `docs/10-blockage.jpg` | A narrowed coronary artery |
| `docs/11-winter.jpg` | A cold breath in the lungs, beside the winter plan |
| `docs/1-title.jpg` | The title page |

## Video demo link

Record your voice over `palpate-for-your-voice.mp4` with the lines in `VOICEOVER.md`. Upload the result to YouTube as Public or Unlisted and paste the link. The captions are in `palpate-captions.srt`.

Suggested title: **Palpate: AI that puts anatomy in your hands**

Suggested description:

> Take 3D organs apart with your hands, see a CT scan rebuilt in 3D, and plan a safe trip out in winter during cancer treatment. Try it: https://palpate.vercel.app
> A project by snow.
> Models adapted from the Human Reference Atlas (HuBMAP Consortium), CC BY 4.0.
> CT scans from the Medical Segmentation Decathlon, CC BY-SA 4.0. Outlines by TotalSegmentator.
> Workforce projection: World Health Organization, October 2026.

## Short pitches

**One sentence.** Palpate uses AI hand tracking to let medical students take six 3D organs apart with their bare hands, using only a laptop and its webcam.

**Thirty seconds.** The world is projected to be short of 11 million health workers by 2030. Training more starts with anatomy, and much of that is still learned from flat pages. Palpate uses AI to read your hands through a webcam, so you can turn an organ, pull a part out, or slice straight through. Then it tests you on all 111 structures. The AI runs on your own laptop, and no video leaves it.

## Questions judges may ask

**Does it diagnose cancer?** No. It outlines possible findings for a doctor to confirm. It can miss tumours and mark healthy tissue, and the sample liver shows an example.

**How accurate is the scan reader?** I don't have a fair number. I compared it with expert outlines on six public scans, but the AI may have been trained on them, so I don't quote a score. It tended to draw tumours smaller than the experts did.

**Does AI choose the treatment?** No. The options are fixed rules written from published guidance, each with a link. They were drafted with AI help and need a clinician's review.

**Does it find blocked arteries on a scan?** No. You enter the place and the percentage. I found no openly licensed model for coronary arteries that I could use.

**Where is the AI?** In two places. TotalSegmentator's networks outline organs and possible tumours on CT. For the controls, two neural networks find the hand and its 21 joints in every frame, on the device. A recogniser I tuned and measured on real hands turns the joints into gestures. The medical notes are fixed text, drafted with AI help and not generated live.

**Why does this need AI?** Without it, hands-on 3D needs a headset, gloves or a lab. The AI replaces that hardware with a webcam.

**Does it improve learning?** I haven't measured that yet. It is the first thing I would test with students.

**Is the winter plan medical advice?** It is general advice written from published sources, each linked. The patient's own cancer team comes first. No clinician has reviewed it yet, and the breath in the lungs is an illustration.

**Is that a real hand in the video?** In the edited film it is the app's demo hand, which runs through the same recogniser as a camera hand. In the OBS recording it is mine.

**How accurate is it?** 94.2% on 1,107 photos of real hands kept apart from tuning. It struggles with very distant hands, hands cut off by the frame and washed-out pictures.

**Is the content medically reviewed?** The 3D models come from a published reference atlas. The notes were drafted with AI help and have not been reviewed by a clinician yet.

**What about privacy?** Hand detection runs in the browser. No camera frame is sent anywhere.

## Before you submit

- [ ] Read the Inspiration section. If you have a true personal reason, put it first.
- [ ] Check the hackathon's rules on AI tools and on when the project had to be built.
- [ ] Upload the video and paste its link.
- [ ] Add teammates, and pick the prize categories.
- [ ] Open both links in a private window before you press Submit.
