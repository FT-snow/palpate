import type { Kind } from "./scan";

/** The scan reader runs on the user's own computer (pipeline/scan/reader.py), so a CT never goes over the internet. */
export const READER = "http://localhost:7430";
export type Job = { id: string; step: string; done: number; of: number; state: "working" | "ready" | "failed"; error?: string };

export async function findReader() {
  try {
    // Long enough to answer the browser's question about reaching this device. A missing reader fails at once.
    const reply = await fetch(`${READER}/health`, { signal: AbortSignal.timeout(60000) });
    return reply.ok;
  } catch {
    return false;
  }
}

export async function sendScan(kind: Kind, file: File): Promise<Job> {
  const reply = await fetch(`${READER}/scans?kind=${kind}&name=${encodeURIComponent(file.name)}`, { method: "POST", body: file });
  const job = await reply.json();
  if (!reply.ok) throw new Error(job.error ?? "The reader refused the file.");
  return job;
}

export async function checkScan(id: string): Promise<Job> {
  return (await fetch(`${READER}/scans/${id}`)).json();
}
