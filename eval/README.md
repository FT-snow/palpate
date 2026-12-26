# Gesture accuracy on real hands

`bun run eval` scores `lib/gestures.ts` on hand landmarks from photos of many different people, taken in ordinary rooms.

| Sign in the photo | Should be read as | Correct |
| --- | --- | --- |
| OK sign | Pinch | 90% of 185 |
| One finger | Point | 96% of 141 |
| Spread palm | Separate | 94% of 178 |
| Flat hand | Slice | 94% of 174 |
| Fist | Put back | 95% of 154 |
| Peace, three, rock, call, thumbs-up | Nothing | 95% of 275 |
| **All** | | **94.2% of 1,107** |

The first version of the recogniser found 66% of pinches and 62% of flat hands on the same photos.

## Method

- Photos come from the [HaGRID 30k sample](https://huggingface.co/datasets/cj-mills/hagrid-sample-30k-384p) (CC BY-SA 4.0). Landmarks were extracted with the same MediaPipe model the app uses.
- Limits were tuned on a separate set of 1,170 photos. This set of 1,750 was drawn afterwards, with no photo in common.
- `landmarks.json` holds landmarks only, with no pictures. It is adapted from HaGRID and shared under CC BY-SA 4.0.

## What this does not measure

- Photos where the detector found no hand at all, 254 of the 1,750, are not in the file. The app now runs the detector at a lower threshold and retries with adjusted contrast, which finds more of them.
- 389 hands that were lowered or too far away are left out of the score, because the app ignores those on purpose.
- These are single photos. In use, a pose must also hold for a moment before it acts, which removes many one-frame mistakes.
- HaGRID does not guarantee that the same person never appears in both sets.
