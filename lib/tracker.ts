import { GestureMachine, readHand, Smoother, type Action, type Hand, type Point } from "./gestures";
import type { Delegate, FromWorker, ToWorker } from "./tracker.worker";

export class HandTracker {
  /** Never added to the page: it only feeds the detector. */
  private video = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
  private worker: Worker | null = null;
  private workers: Worker[] = [];
  private busy = false;
  private stream: MediaStream | null = null;
  private machine = new GestureMachine();
  private smoothers = [new Smoother(), new Smoother()];
  private pinching = [false, false];
  private frame = 0;
  private stopped = false;
  private lastTime = -1;

  constructor(
    private canGrab: () => boolean,
    private onAction: (action: Action, hands: Hand[], now: number) => void,
  ) {}

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't open a camera here.");
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
      audio: false,
    });
    this.stream = stream;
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
        else if (worker === this.worker) this.read(data.landmarks, data.at);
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

  private read(landmarks: Point[][], now: number) {
    this.busy = false;
    if (this.stopped) return;
    const aspect = this.video.videoWidth / this.video.videoHeight;
    // Slots follow screen order so each hand keeps its own smoothing.
    const sorted = landmarks.length === 2 ? [...landmarks].sort((a, b) => a[0].x - b[0].x) : landmarks;
    const smooth = sorted.map((lm, i) => {
      const flat = this.smoothers[i].next(lm.flatMap((p) => [p.x, p.y, p.z]), now);
      return lm.map((_, j): Point => ({ x: flat[j * 3], y: flat[j * 3 + 1], z: flat[j * 3 + 2] }));
    });
    const hands = smooth.map((lm, i) => {
      const hand = readHand(lm, aspect, this.pinching[i]);
      this.pinching[i] = hand.pose === "pinch";
      return hand;
    });
    this.onAction(this.machine.update(hands, now, this.canGrab(), aspect), hands, now);
  }
}
