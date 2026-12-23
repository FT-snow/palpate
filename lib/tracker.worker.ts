import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

export type Delegate = "CPU" | "GPU";
export type ToWorker = { type: "start"; delegate: Delegate } | { type: "frame"; image: ImageBitmap; at: number };
export type FromWorker =
  | { type: "ready" }
  | { type: "failed" }
  | { type: "hands"; landmarks: { x: number; y: number; z: number }[][]; at: number };

let landmarker: HandLandmarker | null = null;
const send = (message: FromWorker) => postMessage(message);

async function start(delegate: Delegate) {
  const files = await FilesetResolver.forVisionTasks("/mediapipe");
  landmarker = await HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
    canvas: new OffscreenCanvas(1, 1),
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.5,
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
  const landmarks = landmarker?.detectForVideo(image, at).landmarks ?? [];
  image.close();
  send({ type: "hands", landmarks, at });
});
