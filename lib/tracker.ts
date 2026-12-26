import { FAR, GestureMachine, HandTracks, type Hand, type Point } from "./gestures";
import type { Frame, Hint } from "./pilot";
import type { Delegate, FromWorker, ToWorker } from "./tracker.worker";

export class HandTracker {
  /** Never added to the page: it only feeds the detector. */
  private video = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
  private worker: Worker | null = null;
  private workers: Worker[] = [];
  private busy = false;
  private stream: MediaStream | null = null;
  private machine = new GestureMachine();
  private tracks = new HandTracks();
  private light = 255;
  private lightAt = 0;
  private frame = 0;
  private stopped = false;
  private lastTime = -1;

  constructor(
    private canGrab: () => boolean,
    private onFrame: (frame: Frame) => void,
    private onLost: () => void,
  ) {}

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't open a camera here.");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
    this.stream = stream;
    stream.getVideoTracks()[0]?.addEventListener("ended", () => !this.stopped && this.onLost());
    if (this.stopped) return this.stop();
    this.video.srcObject = stream;
    await this.video.play();

    // Detection runs in a worker so it never holds up the 3D view. The GPU is about three times
    // faster, but compiles for several seconds on a first visit; the CPU is the fallback.
    const worker = await this.spawn("GPU", 20_000).catch(() => (this.stopped ? null : this.spawn("CPU", 30_000)));
    if (this.stopped || !worker) return this.stop();
    this.worker = worker;
    this.loop();
  }

  private spawn(delegate: Delegate, patience: number) {
    const worker = new Worker(new URL("./tracker.worker.ts", import.meta.url), { type: "module" });
    this.workers.push(worker);
    return new Promise<Worker>((resolve, reject) => {
      const fail = () => {
        worker.terminate();
        reject(new Error("Hand tracking failed to start."));
      };
      const timer = setTimeout(fail, patience);
      worker.onerror = fail;
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if (data.type === "ready") {
          clearTimeout(timer);
          resolve(worker);
        } else if (data.type === "failed") fail();
        else if (worker === this.worker) this.read(data.landmarks, data.world, data.at);
      };
      worker.postMessage({ type: "start", delegate } satisfies ToWorker);
    });
  }

  private send(message: ToWorker, transfer: Transferable[] = []) {
    this.worker?.postMessage(message, transfer);
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.workers.forEach((w) => w.terminate());
    this.worker = null;
    this.video.srcObject = null;
  }

  private loop = () => {
    if (this.stopped) return;
    this.frame = requestAnimationFrame(this.loop);
    const { video } = this;
    // One frame at a time: a slow device skips frames instead of falling behind.
    if (this.busy || video.readyState < 2 || video.currentTime === this.lastTime) return;
    this.lastTime = video.currentTime;
    this.busy = true;
    createImageBitmap(video).then(
      (image) => (this.stopped ? image.close() : this.send({ type: "frame", image, at: performance.now() }, [image])),
      () => (this.busy = false),
    );
  };

  private read(landmarks: Point[][], world: Point[][], now: number) {
    this.busy = false;
    if (this.stopped) return;
    const aspect = this.video.videoWidth / this.video.videoHeight;
    const seen = this.tracks.update(landmarks, world, aspect, now);
    const hands = seen.map((s) => s.hand);
    const images = seen.map((s) => s.image);
    this.onFrame({ action: this.machine.update(hands, now, this.canGrab(), aspect), hands, images, now, hint: this.hint(hands, images, now) });
  }

  /** What to tell someone whose hand can't be read well. */
  private hint(hands: Hand[], images: Point[][], now: number): Hint {
    if (now - this.lightAt > 1500) {
      this.lightAt = now;
      this.light = this.brightness();
    }
    if (!hands.length) return this.light < 45 ? "dark" : "none";
    if (hands.every((h) => h.size < FAR * 1.25)) return "far";
    const outside = (p: Point) => p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99;
    return hands.every((h, i) => h.pose === "none" && images[i].some(outside)) ? "edge" : "none";
  }

  private brightness() {
    const canvas = new OffscreenCanvas(16, 12);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(this.video, 0, 0, 16, 12);
    const { data } = ctx.getImageData(0, 0, 16, 12);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    return sum / (data.length / 4);
  }
}
