"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ORGAN_IDS, ORGANS, startHidden, TISSUE_INK, tissuesOf, type MeshInfo, type OrganId } from "@/lib/anatomy";
import type { Demo } from "@/lib/demo";
import type { Action } from "@/lib/gestures";
import { InkHand } from "@/lib/inkhand";
import { Pilot, type Frame, type Hint } from "@/lib/pilot";
import type { Stage } from "@/lib/stage";
import { TOURS } from "@/lib/tours";
import type { HandTracker } from "@/lib/tracker";
import { Cover } from "./Cover";

type Axis = "sagittal" | "coronal" | "axial";
type Quiz = { target: string; asked: string[]; missed: string[]; answer: string | null; done: boolean };
type Flow = "right" | "left" | "both" | null;

const AXES: Axis[] = ["sagittal", "coronal", "axial"];
const STEPS: [string, number][] = [
  ["Whole", 0],
  ["Open", 0.4],
  ["Apart", 1],
];
const GESTURES: [Action["type"], string, string][] = [
  ["rotate", "Pinch, drag", "Rotate"],
  ["zoom", "Two pinches", "Zoom"],
  ["point", "Point, hold", "Identify"],
  ["grab", "Point, pinch", "Pull a part out"],
  ["explode", "Spread palm", "Separate"],
  ["slice", "Flat blade", "Slice"],
  ["restore", "Fist, hold", "Put back"],
];
const HINTS: Record<Hint, string> = {
  none: "",
  far: "Move a little closer.",
  edge: "Bring your whole hand into view.",
  dark: "Too dark to see. Turn on a light.",
};
/** An easy part to point at in each organ, for the demonstration. */
const DEMO_PART: Record<OrganId, string> = { heart: "right-ventricle", lungs: "r-middle", liver: "seg-4b", kidney: "cortex", eye: "cornea", brain: "temporal" };

const lower = (name: string) => name[0].toLowerCase() + name.slice(1);

function pickNext(organ: OrganId, asked: string[]) {
  const left = ORGANS[organ].parts.filter((p) => !asked.includes(p.id));
  return left.length ? left[Math.floor(Math.random() * left.length)].id : null;
}

export function Theatre() {
  const [organ, setOrgan] = useState<OrganId>("heart");
  const [loading, setLoading] = useState<"loading" | "ready" | "failed">("loading");
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [isolated, setIsolated] = useState(false);
  const [explode, setExplode] = useState(0);
  const [axis, setAxis] = useState<Axis | null>(null);
  const [offset, setOffset] = useState(0);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [camera, setCamera] = useState<"off" | "starting" | "on">("off");
  const [cameraError, setCameraError] = useState("");
  const [reading, setReading] = useState<Action["type"] | "none">("none");
  const [hint, setHint] = useState<Hint>("none");
  const [cover, setCover] = useState(true);
  const [through, setThrough] = useState(false);
  const [flow, setFlow] = useState<Flow>("both");
  const [tour, setTour] = useState<number | null>(null);
  const [demoLine, setDemoLine] = useState<string | null>(null);

  const host = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const leader = useRef<SVGPolylineElement>(null);
  const tip = useRef<SVGCircleElement>(null);
  const stage = useRef<Stage | null>(null);
  const tracker = useRef<HandTracker | null>(null);
  const demo = useRef<Demo | null>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const ink = useRef<InkHand | null>(null);
  const pilot = useRef<Pilot | null>(null);
  const [stageReady, setStageReady] = useState(false);

  const data = ORGANS[organ];
  const part = data.parts.find((p) => p.id === selected);
  // Naming what is under the pointer would give the test away.
  const asking = !!quiz && !quiz.answer && !quiz.done;
  const caption = asking || cover ? undefined : data.parts.find((p) => p.id === (hovered ?? selected));
  const steps = TOURS[organ].steps;
  const step = tour === null ? null : steps[tour];
  const target = quiz && data.parts.find((p) => p.id === quiz.target);

  const choose = useCallback((id: string | null) => {
    setSelected(id);
    if (!id) setIsolated(false);
    setQuiz((q) => (q && id && !q.answer && !q.done ? { ...q, answer: id, missed: id === q.target ? q.missed : [...q.missed, q.target] } : q));
  }, []);

  // Runs every frame, so it writes to the SVG directly.
  const drawLeader = useCallback((at: { x: number; y: number; behind: boolean } | null) => {
    const box = host.current;
    if (!box || !leader.current || !tip.current) return;
    leader.current.style.opacity = tip.current.style.opacity = at ? "1" : "0";
    if (!at) return;
    leader.current.style.strokeDasharray = at.behind ? "5 5" : "";
    tip.current.style.fillOpacity = at.behind ? "0" : "1";
    const middle = box.clientWidth / 2;
    leader.current.setAttribute("points", `${middle},0 ${middle},18 ${at.x},${at.y}`);
    tip.current.setAttribute("cx", String(at.x));
    tip.current.setAttribute("cy", String(at.y));
  }, []);

  useEffect(() => {
    let gone = false;
    import("@/lib/stage")
      .then(({ Stage }) => {
        if (gone || !host.current) return;
        stage.current = new Stage(host.current, { onHover: setHovered, onSelect: choose, onExplode: setExplode, onAnchor: drawLeader });
        pilot.current = new Pilot(stage.current, { onChoose: choose, onRestore: () => fist.current(), onSlice: () => setAxis(null) });
        setStageReady(true);
      })
      .catch(() => setLoading("failed"));
    return () => {
      gone = true;
      tracker.current?.stop();
      demo.current?.stop();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [choose, drawLeader]);

  useEffect(() => {
    if (!stageReady) return;
    let stale = false;
    setLoading("loading");
    fetch(`/models/${organ}.json`)
      .then((r) => r.json() as Promise<MeshInfo[]>)
      .then((info) => (stale ? undefined : stage.current?.load(organ, info, tissuesOf(ORGANS[organ]), ORGANS[organ].view ?? [0, 0, 1])))
      .then(() => !stale && setLoading("ready"))
      .catch(() => !stale && setLoading("failed"));
    return () => {
      stale = true;
    };
  }, [organ, stageReady]);

  useEffect(() => {
    if (!paper.current) return;
    ink.current = new InkHand(paper.current);
    let frame = requestAnimationFrame(function draw() {
      ink.current?.draw();
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  // Loading a model resets the stage, so these run again once it is ready.
  useEffect(() => {
    if (loading !== "ready") return;
    stage.current?.seeThrough(cover || through);
    stage.current?.setFlow(organ === "heart" ? flow : null);
    stage.current?.drift(cover);
  }, [loading, organ, cover, through, flow]);
  useEffect(() => stage.current?.select(asking ? null : selected), [selected, asking]);
  useEffect(() => stage.current?.setHidden(hidden), [hidden]);
  useEffect(() => stage.current?.isolate(isolated ? selected : null), [isolated, selected]);

  /** Clears whatever is being shown, so a new organ, tour or test starts clean. */
  const reset = (id: OrganId) => {
    stage.current?.restore();
    stage.current?.resetZoom();
    setSelected(null);
    setHovered(null);
    setHidden(startHidden(id));
    setIsolated(false);
    setThrough(false);
    setFlow(null);
    setExplode(0);
    setAxis(null);
    setQuiz(null);
    setTour(null);
  };

  const changeOrgan = (id: OrganId) => {
    if (id === organ) return;
    stopDemo();
    reset(id);
    setOrgan(id);
  };

  const restore = () => {
    stage.current?.restore();
    setHidden(startHidden(organ));
    setIsolated(false);
    setThrough(false);
    setFlow(null);
    setAxis(null);
  };

  const goTo = (index: number) => {
    const next = steps[index];
    const s = stage.current;
    if (!next || !s) return endTour();
    s.restore();
    s.resetZoom();
    s.setExplode(next.explode ?? 0);
    if (next.view) s.lookFrom(next.view);
    setTour(index);
    setQuiz(null);
    setIsolated(false);
    const out = startHidden(organ);
    if (next.part) out.delete(next.part);
    setHidden(out);
    setSelected(next.part ?? null);
    setThrough(!!next.through);
    setFlow(next.flow ?? null);
    cut(next.cut?.[0] ?? null, next.cut?.[1] ?? 0);
  };

  const endTour = () => {
    reset(organ);
    stage.current?.lookFrom(data.view ?? [0, 0, 1]);
  };

  const cut = (next: Axis | null, at: number) => {
    setAxis(next);
    setOffset(at);
    if (next) stage.current?.slicePlane(next, at);
    else stage.current?.clearSlice();
  };

  const toggleHidden = (id: string) => {
    const next = new Set(hidden);
    if (!next.delete(id)) next.add(id);
    setHidden(next);
    if (id === selected && next.has(id)) choose(null);
  };

  const startQuiz = () => {
    stopDemo();
    reset(organ);
    setQuiz({ target: pickNext(organ, [])!, asked: [], missed: [], answer: null, done: false });
  };

  const nextQuestion = () => {
    if (!quiz) return;
    const asked = [...quiz.asked, quiz.target];
    const next = pickNext(organ, asked);
    setSelected(null);
    setQuiz({ ...quiz, asked, target: next ?? quiz.target, answer: null, done: !next });
  };

  // The camera and the demo outlive a render, so they reach the latest state through a ref.
  const fist = useRef(restore);
  useEffect(() => {
    fist.current = quiz?.answer ? nextQuestion : tour !== null ? () => goTo(tour + 1) : restore;
  });

  const showFrame = (frame: Frame) => {
    const p = pilot.current;
    if (!p) return;
    p.run(frame);
    ink.current?.see(frame.images);
    setReading(frame.hands.length ? p.doing : "none");
    setHint(frame.hint);
    const [dot, box] = [cursor.current, host.current];
    if (!dot || !box) return;
    dot.style.opacity = p.cursor ? "1" : "0";
    if (!p.cursor) return;
    dot.classList.toggle("closed", p.cursor.held);
    dot.style.setProperty("--dwell", String(p.cursor.dwell));
    dot.style.transform = `translate(${p.cursor.x * box.clientWidth}px, ${p.cursor.y * box.clientHeight}px)`;
  };

  const lowerHands = () => {
    pilot.current?.rest();
    ink.current?.clear();
    if (cursor.current) cursor.current.style.opacity = "0";
    setReading("none");
    setHint("none");
  };

  const stopCamera = () => {
    tracker.current?.stop();
    tracker.current = null;
    lowerHands();
    setCamera("off");
  };

  const stopDemo = () => {
    if (!demo.current) return;
    demo.current.stop();
    demo.current = null;
    lowerHands();
    setDemoLine(null);
  };

  const startDemo = async () => {
    stopCamera();
    reset(organ);
    stage.current?.lookFrom(data.view ?? [0, 0, 1]);
    setDemoLine("Watch the hand.");
    const { Demo, scenes } = await import("@/lib/demo");
    const s = stage.current;
    const p = pilot.current;
    if (!s || !p) return;
    demo.current?.stop();
    demo.current = new Demo(scenes((part) => s.spotOf(part), DEMO_PART[organ]), p.canGrab, showFrame, (scene) => (scene ? setDemoLine(scene.line) : stopDemo()));
    demo.current.start();
  };

  const startCamera = async () => {
    stopDemo();
    setCameraError("");
    setCamera("starting");
    try {
      const { HandTracker } = await import("@/lib/tracker");
      const lost = () => {
        stopCamera();
        setCameraError("The camera stopped. Check that it is still connected, then start again.");
      };
      const t = new HandTracker(() => pilot.current?.canGrab() ?? false, showFrame, lost);
      tracker.current = t;
      await t.start();
      if (tracker.current === t) setCamera("on");
    } catch (error) {
      stopCamera();
      const name = error instanceof DOMException ? error.name : "";
      setCameraError(
        name === "NotAllowedError"
          ? "Camera access is blocked. Allow it in your browser's address bar, then try again."
          : name === "NotFoundError"
            ? "No camera found. Connect one and try again."
            : "Hand tracking didn't start. Check that no other app is using the camera.",
      );
    }
  };

  const open = (then?: () => void) => {
    const enter = () => {
      flushSync(() => {
        setCover(false);
        setFlow(null);
      });
      stage.current?.lookFrom(data.view ?? [0, 0, 1]);
    };
    if (document.startViewTransition) document.startViewTransition(enter);
    else enter();
    then?.();
  };

  const onKey = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    onKey.current = (e) => {
      if (cover || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      const s = stage.current;
      if (e.key === "ArrowLeft") s?.glide(-0.3, 0);
      else if (e.key === "ArrowRight") s?.glide(0.3, 0);
      else if (e.key === "ArrowUp") s?.glide(0, -0.3);
      else if (e.key === "ArrowDown") s?.glide(0, 0.3);
      else if (e.key === "+" || e.key === "=") s?.zoom(1.2);
      else if (e.key === "-") s?.zoom(1 / 1.2);
      else if (e.key === "Escape") {
        stopDemo();
        if (quiz || tour !== null) endTour();
      } else if (e.key === "r") restore();
      else return;
      e.preventDefault();
    };
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey.current(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  const answered = quiz?.answer;
  const correct = answered === quiz?.target;

  return (
    <main className={cover ? "theatre covered" : "theatre"} data-organ={organ}>
      {cover && <Cover onHands={() => open(startCamera)} onDemo={() => open(startDemo)} onMouse={() => open()} ready={loading === "ready"} />}
      <div className="brand">
        <h1>Palpate</h1>
      </div>
      <nav className="organs" aria-label="Organs">
        {ORGAN_IDS.map((id) => (
          <button key={id} aria-pressed={id === organ} onClick={() => changeOrgan(id)}>
            {ORGANS[id].name}
          </button>
        ))}
      </nav>
      <div className="mode">
        <button className="button" onClick={tour === null ? () => (stopDemo(), goTo(0)) : endTour} disabled={loading !== "ready"}>
          {tour === null ? "Tour" : "End tour"}
        </button>
        <button className="button primary" onClick={quiz ? endTour : startQuiz} disabled={loading !== "ready"}>
          {quiz ? "End test" : "Test me"}
        </button>
      </div>

      <section className="panel parts" aria-label="Parts">
        <header>
          <h2>{data.name}</h2>
          <p className="latin">{data.latin}</p>
          <p>{data.blurb}</p>
        </header>
        {quiz && !quiz.done ? (
          <p className="quiet" style={{ flex: 1 }}>
            The list is hidden during the test.
          </p>
        ) : (
          <ul>
            {data.parts.map((p) => (
              <li
                key={p.id}
                className={[p.id === selected && "selected", p.id === hovered && "hovered", hidden.has(p.id) && "hidden"].filter(Boolean).join(" ")}
                onMouseEnter={() => stage.current?.setHover(p.id)}
                onMouseLeave={() => stage.current?.setHover(null)}
              >
                <button
                  onClick={() => {
                    if (hidden.has(p.id)) toggleHidden(p.id);
                    choose(p.id);
                  }}
                >
                  <i style={{ background: TISSUE_INK[p.tissue] }} />
                  {p.name}
                </button>
                <button onClick={() => toggleHidden(p.id)} aria-label={`${hidden.has(p.id) ? "Show" : "Hide"} ${p.name}`}>
                  {hidden.has(p.id) ? "Show" : "Hide"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="stage" aria-label={`3D model of the ${data.name.toLowerCase()}`}>
        <p className="caption">{caption?.name}</p>
        <div className="field">
          <div className="canvas" ref={host} />
          <svg className={asking ? "leader off" : "leader"} aria-hidden="true">
            <polyline ref={leader} />
            <circle ref={tip} r="4" />
          </svg>
          <canvas className="ink" ref={paper} aria-hidden="true" />
          <div className="cursor" ref={cursor} />
          {demoLine && (
            <p className="say" role="status">
              {demoLine}
              <button onClick={stopDemo}>Stop</button>
            </p>
          )}
        </div>
        {loading !== "ready" && (
          <p className="status" role="status">
            {loading === "loading" ? `Loading the ${data.name.toLowerCase()}` : "The model didn't load. Refresh the page to try again."}
          </p>
        )}
      </section>

      <section className="panel tools" aria-label="Tools">
        <div className="tool">
          <div className="segments" role="group" aria-label="Separation">
            {STEPS.map(([label, amount]) => (
              <button key={label} aria-pressed={Math.abs(explode - amount) < 0.005} onClick={() => stage.current?.setExplode(amount)}>
                {label}
              </button>
            ))}
          </div>
          <input type="range" aria-label="Separation amount" min={0} max={1} step={0.01} value={explode} onChange={(e) => stage.current?.setExplode(+e.target.value)} />
        </div>
        <button className="button" onClick={restore}>
          Put back
        </button>
        <div className="tool">
          <div className="segments" role="group" aria-label="Cut direction">
            {AXES.map((a) => (
              <button key={a} aria-pressed={axis === a} onClick={() => cut(axis === a ? null : a, organ === "brain" && a === "sagittal" ? 0.12 : 0)}>
                {a[0].toUpperCase() + a.slice(1)}
              </button>
            ))}
          </div>
          <input type="range" aria-label="Cut position" min={-0.8} max={0.8} step={0.01} value={offset} disabled={!axis} onChange={(e) => cut(axis, +e.target.value)} />
        </div>
      </section>

      <aside className="panel detail" aria-label="Details">
        <div className="read" aria-live="polite">
          {step && tour !== null ? (
            <>
              <h2>{step.title}</h2>
              <p className="latin">
                {TOURS[organ].name}, {tour + 1} of {steps.length}
              </p>
              <p>{step.text}</p>
              <div className="pair">
                <button className="button" onClick={() => goTo(tour - 1)} disabled={tour === 0}>
                  Back
                </button>
                <button className="button primary" onClick={() => goTo(tour + 1)}>
                  {tour + 1 < steps.length ? "Next" : "Finish"}
                </button>
              </div>
              {camera === "on" && <p className="quiet">Or hold a fist to go on.</p>}
            </>
          ) : quiz?.done ? (
            <>
              <h2>
                {quiz.asked.length - quiz.missed.length} out of {quiz.asked.length}
              </h2>
              {quiz.missed.length ? (
                <>
                  <p>Look at these again:</p>
                  <ul className="missed">
                    {quiz.missed.map((id) => (
                      <li key={id}>
                        <button onClick={() => (setQuiz(null), choose(id))}>{data.parts.find((p) => p.id === id)?.name}</button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p>Every part found. Try another organ.</p>
              )}
              <div className="pair">
                <button className="button" onClick={endTour}>
                  Close
                </button>
                <button className="button primary" onClick={startQuiz}>
                  Try again
                </button>
              </div>
            </>
          ) : quiz && target && !answered ? (
            <>
              <h2>Find the {lower(target.name)}</h2>
              <p>Click it on the model, or point at it and hold still.</p>
              <p className="quiet">
                {quiz.asked.length - quiz.missed.length} right out of {quiz.asked.length}
              </p>
            </>
          ) : part ? (
            <>
              {quiz && target && (
                <p className={correct ? "right" : "wrong"} style={{ margin: "0 0 10px" }}>
                  {correct ? "Correct" : `Not the ${lower(target.name)}. You chose:`}
                </p>
              )}
              <h2>{part.name}</h2>
              <p className="latin">{part.latin}</p>
              <p>{part.note}</p>
              <p className="clinical">
                <b>In the clinic</b>
                {part.clinical}
              </p>
              {quiz ? (
                <div className="pair">
                  <button className="button" onClick={() => setSelected(quiz.target)} disabled={selected === quiz.target}>
                    Show me
                  </button>
                  <button className="button primary" onClick={nextQuestion}>
                    {quiz.asked.length + 1 < data.parts.length ? "Next" : "Finish"}
                  </button>
                </div>
              ) : (
                <div className="pair three">
                  <button className="button" aria-pressed={isolated} onClick={() => (setIsolated(!isolated), setThrough(false))}>
                    Isolate
                  </button>
                  <button className="button" aria-pressed={through} onClick={() => (setThrough(!through), setIsolated(false))}>
                    X-ray
                  </button>
                  <button className="button" onClick={() => toggleHidden(part.id)}>
                    Hide
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <h2>Pick a part</h2>
              <p>Click any structure to read about it. Drag to rotate and scroll to zoom.</p>
              <p className="mouse-only">Hold Shift and drag to pull a part out.</p>
              {organ === "heart" && (
                <button className="button wide" aria-pressed={flow === "both"} onClick={() => (setThrough(!flow), setFlow(flow ? null : "both"))}>
                  {flow ? "Stop the blood flow" : "Show the blood flow"}
                </button>
              )}
            </>
          )}
        </div>
        <div className="hands">
          {cameraError && (
            <p className="error" role="alert">
              {cameraError}
            </p>
          )}
          <div className="pair">
            <button className={camera === "off" ? "button primary" : "button"} onClick={camera === "off" ? startCamera : stopCamera} disabled={loading !== "ready"}>
              {camera === "off" ? "Use my hands" : "Stop camera"}
            </button>
            <button className="button" onClick={demoLine ? stopDemo : startDemo} disabled={loading !== "ready"}>
              {demoLine ? "Stop" : "Show me how"}
            </button>
          </div>
          <p className="reading" role="status">
            {camera === "off"
              ? "Video stays on this device."
              : camera === "starting"
                ? "Starting. The first time is slower."
                : HINTS[hint] || (reading === "none" ? "Hold a hand up to the camera." : "Hand found.")}
          </p>
          <dl className={camera === "off" && !demoLine ? "guide idle" : "guide"}>
            {GESTURES.map(([type, how, what]) => (
              <div key={type} className={reading === type ? "active" : undefined}>
                <dt>{how}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="credit">
          Models adapted from the <a href="https://humanatlas.io/3d-reference-library">Human Reference Atlas</a>,{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. For study, not diagnosis. A project by snow.
        </p>
      </aside>
    </main>
  );
}
