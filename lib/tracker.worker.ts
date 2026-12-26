import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

export type Delegate = "CPU" | "GPU";
export type ToWorker = { type: "start"; delegate: Delegate } | { type: "frame"; image: ImageBitmap; at: number };
export type FromWorker =
  | { type: "ready" }
  | { type: "failed" }
  | { type: "hands"; landmarks: { x: number; y: number; z: number }[][]; world: { x: number; y: number; z: number }[][]; at: number };

let landmarker: HandLandmarker | null = null;
const send = (message: FromWorker) => postMessage(message);

/**
 * Washed-out and dim pictures hide hands from the detector. While none is found, each frame tries the
 * next look; the one that works stays until the hand is lost.
 */
const LOOKS = ["none", "brightness(0.75) contrast(1.4)", "none", "brightness(1.5) contrast(1.1)"];
let look = 0;
const canvas = new OffscreenCanvas(1, 1);

function adjusted(image: ImageBitmap) {
  const ctx = LOOKS[look] === "none" ? null : canvas.getContext("2d");
  if (!ctx) return image;
  canvas.width = image.width;
  canvas.height = image.height;
  ctx.filter = LOOKS[look];
  ctx.drawImage(image, 0, 0);
  return canvas;
}

async function start(delegate: Delegate) {
  const files = await FilesetResolver.forVisionTasks("/mediapipe");
  landmarker = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
    canvas: new OffscreenCanvas(1, 1),
    runningMode: "VIDEO",
    numHands: 2,
    // Lower than the default of 0.5: finds more real hands, with no more wrong gestures. See eval/README.md.
    minHandDetectionConfidence: 0.25,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  // The first detection compiles everything, so get it over with before saying we are ready.
  landmarker.detectForVideo(new ImageData(64, 64), 1);
}

addEventListener("message", ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === "start") {
    start(data.delegate).then(
      () => send({ type: "ready" }),
      (error) => {
        console.error(error);
        send({ type: "failed" });
      },
    );
    return;
  }
  const { image, at } = data;
  const found = landmarker?.detectForVideo(adjusted(image), at);
  image.close();
  if (!found?.landmarks.length) look = (look + 1) % LOOKS.length;
  send({ type: "hands", landmarks: found?.landmarks ?? [], world: found?.worldLandmarks ?? [], at });
});
