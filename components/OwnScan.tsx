import { useEffect, useRef, useState } from "react";
import { checkScan, findReader, READER, sendScan, type Job } from "@/lib/reader";
import type { Kind } from "@/lib/scan";

const KINDS: [Kind, string][] = [
  ["liver", "Liver"],
  ["lung", "Lungs"],
];

const KEPT = "palpate-scan";

/** Sends a CT to the reader on this computer and opens the finished model. */
export function OwnScan({ onReady, onBack }: { onReady: (id: string, base: string) => void; onBack: () => void }) {
  const [reader, setReader] = useState<"looking" | "found" | "missing">("looking");
  const [kind, setKind] = useState<Kind>("liver");
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState("");
  const ready = useRef(onReady);
  useEffect(() => {
    ready.current = onReady;
  });

  const look = () => {
    setReader("looking");
    findReader().then((found) => setReader(found ? "found" : "missing"));
  };
  useEffect(() => {
    look();
    // A scan takes minutes, so pick up one that was started before this panel was closed.
    const id = sessionStorage.getItem(KEPT);
    if (id) checkScan(id).then((old) => (old.state === "working" ? setJob(old) : old.state === "ready" ? (sessionStorage.removeItem(KEPT), ready.current(old.id, `${READER}/files`)) : sessionStorage.removeItem(KEPT)), () => {});
  }, []);

  const working = job?.state === "working" ? job.id : null;
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(async () => {
      try {
        const next = await checkScan(working);
        setJob(next);
        if (next.state !== "working") sessionStorage.removeItem(KEPT);
        if (next.state === "ready") ready.current(next.id, `${READER}/files`);
      } catch {
        setError("The reader stopped answering. Check that it is still running.");
        setJob(null);
        setReader("missing");
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [working]);

  const send = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      const sent = await sendScan(kind, file);
      sessionStorage.setItem(KEPT, sent.id);
      setJob(sent);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file didn't reach the reader.");
    }
  };

  return (
    <>
      <h2>Read your own CT</h2>
      <p>The AI runs on your computer, so the scan never leaves it.</p>
      {reader !== "found" && <p className="quiet">If your browser asks to connect to this device, allow it.</p>}
      {reader === "missing" ? (
        <>
          <p>Start the reader first. It needs Python and an NVIDIA graphics card.</p>
          <pre>
            <code>bash pipeline/scan/reader.sh</code>
          </pre>
        </>
      ) : job?.state === "working" ? (
        <div role="status">
          <p>
            <b>{job.step}</b>
          </p>
          <progress value={job.done} max={job.of} />
          <p className="quiet">
            Step {job.done + 1} of {job.of}. This can take 15 minutes. Keep this page open.
          </p>
        </div>
      ) : (
        <>
          <div className="segments two" role="group" aria-label="Organ" style={{ marginTop: 18 }}>
            {KINDS.map(([id, label]) => (
              <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>
                {label}
              </button>
            ))}
          </div>
          <label className={reader === "found" ? "button primary wide file" : "button wide file off"}>
            {reader === "found" ? "Choose a scan" : "Looking for the reader"}
            <input type="file" accept=".nii,.gz,.zip" disabled={reader !== "found"} onChange={(e) => send(e.target.files?.[0])} />
          </label>
          <p className="quiet">A NIfTI file (.nii or .nii.gz), or a .zip of DICOM images.</p>
        </>
      )}
      {(error || job?.state === "failed") && (
        <p className="wrong" role="alert">
          {error || job?.error}
        </p>
      )}
      <div className="pair">
        <button className="button" onClick={onBack}>
          Back
        </button>
        <button className="button" onClick={look} disabled={reader === "looking" || !!working}>
          Check again
        </button>
      </div>
    </>
  );
}
