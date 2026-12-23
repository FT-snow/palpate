"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ORGAN_IDS, ORGANS, startHidden, TISSUE_INK, tissuesOf, type MeshInfo, type OrganId } from "@/lib/anatomy";
import type { Action, Hand } from "@/lib/gestures";
import type { Stage } from "@/lib/stage";
import type { HandTracker } from "@/lib/tracker";

type Axis = "sagittal" | "coronal" | "axial";
type Quiz = { target: string; asked: string[]; right: number; answer: string | null };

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
const DWELL_MS = 550;

/** Stretches the middle of the camera frame over the stage, so edges are reachable. */
const reach = (v: number) => Math.min(1, Math.max(0, (v - 0.17) / 0.66));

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

  const host = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const leader = useRef<SVGPolylineElement>(null);
  const tip = useRef<SVGCircleElement>(null);
  const stage = useRef<Stage | null>(null);
  const tracker = useRef<HandTracker | null>(null);
  const [stageReady, setStageReady] = useState(false);

  const data = ORGANS[organ];
  const part = data.parts.find((p) => p.id === selected);
  // Naming what is under the pointer would give the test away.
  const asking = !!quiz && !quiz.answer;
  const caption = asking ? undefined : data.parts.find((p) => p.id === (hovered ?? selected));
  const target = quiz && data.parts.find((p) => p.id === quiz.target);

  const choose = useCallback((id: string | null) => {
    setSelected(id);
    if (!id) setIsolated(false);
    setQuiz((q) => (q && id && !q.answer ? { ...q, answer: id, right: q.right + (id === q.target ? 1 : 0) } : q));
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
        setStageReady(true);
      })
      .catch(() => setLoading("failed"));
    return () => {
      gone = true;
      tracker.current?.stop();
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

  useEffect(() => stage.current?.select(quiz && !quiz.answer ? null : selected), [selected, quiz]);
  useEffect(() => stage.current?.setHidden(hidden), [hidden]);
  useEffect(() => stage.current?.isolate(isolated ? selected : null), [isolated, selected]);

  const changeOrgan = (id: OrganId) => {
    if (id === organ) return;
    setOrgan(id);
    setSelected(null);
    setHovered(null);
    setHidden(startHidden(id));
    setIsolated(false);
    setExplode(0);
    setAxis(null);
    setQuiz(null);
  };

  const restore = useCallback(() => {
    stage.current?.restore();
    setHidden(startHidden(organ));
    setIsolated(false);
    setAxis(null);
  }, [organ]);
  // The tracker outlives an organ change, so it calls through a ref.
  const restoreNow = useRef(restore);
  useEffect(() => {
    restoreNow.current = restore;
  }, [restore]);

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
    restore();
    setSelected(null);
    setQuiz({ target: pickNext(organ, [])!, asked: [], right: 0, answer: null });
  };

  const nextQuestion = () => {
    if (!quiz) return;
    const asked = [...quiz.asked, quiz.target];
    const next = pickNext(organ, asked);
    setSelected(null);
    setQuiz(next ? { target: next, asked, right: quiz.right, answer: null } : null);
  };

  const stopCamera = () => {
    tracker.current?.stop();
    tracker.current = null;
    if (cursor.current) cursor.current.style.opacity = "0";
    setCamera("off");
    setReading("none");
  };

  const startCamera = async () => {
    setCameraError("");
    setCamera("starting");
    let previous = performance.now();
    let last: Action["type"] = "idle";
    let dwell = { part: null as string | null, since: 0, done: false };
    let over: string | null = null;

    const act = (action: Action, hands: Hand[], now: number) => {
      const s = stage.current;
      if (!s) return;
      const dt = Math.min(0.1, (now - previous) / 1000);
      previous = now;
      if (last === "grab" && action.type !== "grab") s.drop();
      if (last === "point" && action.type !== "point" && action.type !== "idle") s.setHover(null);

      switch (action.type) {
        case "rotate":
          s.glide(action.dx * 5, action.dy * 4);
          break;
        case "zoom":
          s.zoom(action.factor);
          s.roll(action.roll);
          break;
        case "point": {
          const [x, y] = [reach(action.x), reach(action.y)];
          over = s.pick(x, y)?.part ?? null;
          s.setHover(over);
          if (over !== dwell.part) dwell = { part: over, since: now, done: false };
          else if (over && !dwell.done && now - dwell.since > DWELL_MS) {
            dwell.done = true;
            choose(over);
          }
          break;
        }
        case "grab":
          if (action.phase === "start") {
            s.grab(reach(action.x), reach(action.y));
            const hand = hands.find((h) => h.pose === "pinch");
            if (hand) s.regrab(reach(hand.cursor.x), reach(hand.cursor.y));
          } else s.drag(reach(action.x), reach(action.y));
          break;
        case "explode":
          s.nudgeExplode(dt * 0.8);
          break;
        case "restore":
          if (last !== "restore") restoreNow.current();
          break;
        case "slice":
          setAxis(null);
          s.sliceAt(reach(action.x), reach(action.y), action.tilt);
          break;
      }
      last = action.type;
      setReading(hands.length ? action.type : "none");

      const dot = cursor.current;
      const box = host.current;
      if (!dot || !box) return;
      const shown = action.type === "point" || action.type === "grab";
      dot.style.opacity = shown ? "1" : "0";
      dot.classList.toggle("closed", action.type === "grab");
      if (shown) dot.style.transform = `translate(${reach(action.x) * box.clientWidth}px, ${reach(action.y) * box.clientHeight}px)`;
    };

    try {
      const { HandTracker } = await import("@/lib/tracker");
      const t = new HandTracker(() => over !== null, act);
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

  const answered = quiz?.answer;
  const correct = answered === quiz?.target;

  return (
    <main className="theatre" data-organ={organ}>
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
        <button className="button" onClick={quiz ? () => setQuiz(null) : startQuiz} disabled={loading !== "ready"}>
          {quiz ? "End test" : "Test me"}
        </button>
      </div>

      <section className="panel parts" aria-label="Parts">
        <header>
          <h2>{data.name}</h2>
          <p className="latin">{data.latin}</p>
          <p>{data.blurb}</p>
        </header>
        {quiz ? (
          <p className="quiet" style={{ padding: "0 20px", flex: 1 }}>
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
          <div className="cursor" ref={cursor} />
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
          {quiz && target && !answered ? (
            <>
              <h2>Find the {target.name[0].toLowerCase() + target.name.slice(1)}</h2>
              <p>Click it on the model, or point at it and hold still.</p>
              <p className="quiet">
                {quiz.right} right out of {quiz.asked.length}
              </p>
            </>
          ) : part ? (
            <>
              {quiz && target && (
                <p className={correct ? "right" : "wrong"} style={{ margin: "0 0 10px" }}>
                  {correct ? "Correct" : `Not the ${target.name[0].toLowerCase() + target.name.slice(1)}. You chose:`}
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
                <div className="pair">
                  <button className="button" onClick={() => setIsolated(!isolated)}>
                    {isolated ? "Show all" : "Isolate"}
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
            </>
          )}
        </div>
        <div className="hands">
          {cameraError && (
            <p className="error" role="alert">
              {cameraError}
            </p>
          )}
          <button className={camera === "off" ? "button primary" : "button"} onClick={camera === "off" ? startCamera : stopCamera}>
            {camera === "off" ? "Use my hands" : "Stop camera"}
          </button>
          <p className="reading" role="status">
            {camera === "off"
              ? "Video stays on this device."
              : camera === "starting"
                ? "Starting. The first time is slower."
                : reading === "none"
                  ? "Hold a hand up to the camera."
                  : "Hand found."}
          </p>
          <dl className="guide">
            {GESTURES.map(([type, how, what]) => (
              <div key={type} className={camera === "on" && reading === type ? "active" : undefined}>
                <dt>{how}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="credit">
          Models adapted from the <a href="https://humanatlas.io/3d-reference-library">Human Reference Atlas</a>,{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. For study, not diagnosis.
        </p>
      </aside>
    </main>
  );
}
