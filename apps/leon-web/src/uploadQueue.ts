/**
 * FEAT-45 — the upload task scheduler.
 *
 * idea's appFileUpload is a task scheduler, not a call: an offline upload
 * queue, resumable uploads, scheduled retries. Leon uploaded nothing at all —
 * a `file` block only ever existed through a template factory, so its `url`,
 * `mimeType` and `fileSize` were never written and a dropped file had no path
 * into the document.
 *
 * The scheduler is pure and takes its transfer as a parameter, so the same
 * queue drives a real chunked read in the app and a flaky one in the tests.
 * Every transition returns a NEW task and a NEW array; nothing mutates.
 *
 * Resumable means resumable: a retry continues from `resumeFrom`, the byte
 * offset the last successful chunk reached, so a large file that fails at 90%
 * does not start over. Scheduled retries mean scheduled: `canStart` will not
 * pick a task that has already failed until its exponential backoff
 * (`retryDelay`, capped) has elapsed, and once MAX_AUTO_RETRIES attempts are
 * spent the task stops re-queueing itself and waits for a human. Offline
 * deferral is the queue's reason to exist — `canStart` returns nothing while
 * the browser is offline, and the pending tasks flush the moment it is back.
 *
 * What is NOT here: persistence. The queue lives for the page session, because
 * the bytes belong to `File` handles the App holds in memory and an object URL
 * dies with the document — leon's audio and drawing blocks already behave the
 * same way. The catalogue claims a queue, resumability and a retry schedule,
 * not a durable store, so nothing is invented to cover a fourth attribute.
 */
import { newId } from "@leon/core";

/** One unit of work: a single file moving into the vault. */
export type UploadState = "queued" | "uploading" | "done" | "error" | "cancelled";

export interface UploadTask {
  id: string;
  name: string;
  size: number;
  mime: string;
  state: UploadState;
  /** 0..1 — how much of the file the last successful chunk covered. */
  progress: number;
  /** Transfers attempted, including the first. Drives the retry schedule. */
  attempts: number;
  /** When the transfer threw. Cleared on retry. */
  error?: string;
  createdAt: number;
  updatedAt: number;
}

/** Chunk size the transfer reads in. Progress is only as fine as this. */
export const CHUNK = 64 * 1024;
/** How many transfers may be in flight at once. */
export const MAX_CONCURRENCY = 2;
/** Automatic attempts before the task waits for a human. */
export const MAX_AUTO_RETRIES = 3;
/** Backoff floor and ceiling, in ms. */
const RETRY_FLOOR = 250;
const RETRY_CEILING = 4000;

/** Exponential backoff: 250, 500, 1000, 2000, then the 4 s ceiling. */
export function retryDelay(attempts: number): number {
  const n = Math.max(1, attempts);
  return Math.min(RETRY_CEILING, RETRY_FLOOR * 2 ** (n - 1));
}

/** A task the queue will accept. The id and the timestamps are the queue's. */
export function enqueue(
  file: { name: string; size: number; mime?: string },
  now: number,
  id?: string,
): UploadTask {
  return {
    id: id ?? newId(),
    name: file.name,
    size: file.size,
    mime: file.mime ?? "application/octet-stream",
    state: "queued",
    progress: 0,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
}

const touch = (t: UploadTask, patch: Partial<UploadTask>, now: number): UploadTask => ({
  ...t,
  ...patch,
  updatedAt: now,
});

/** A task moves to `uploading` when the scheduler picks it up. */
export function markUploading(t: UploadTask, now: number): UploadTask {
  return touch(t, { state: "uploading", attempts: t.attempts + 1 }, now);
}

/** Chunk-level progress. Clamped, and never moves backwards. */
export function setProgress(t: UploadTask, done: number, now: number): UploadTask {
  const p = t.size <= 0 ? 1 : Math.min(1, Math.max(t.progress, done / t.size));
  return touch(t, { progress: p }, now);
}

export function markDone(t: UploadTask, now: number): UploadTask {
  return touch(t, { state: "done", progress: 1, error: undefined }, now);
}

/**
 * A failed transfer. While the task is inside its automatic retry budget it
 * goes straight back to the queue — that IS the schedule — and only the
 * attempt that exhausts the budget leaves it as an error.
 */
export function markFailed(t: UploadTask, message: string, now: number): UploadTask {
  const attempts = t.attempts + (t.state === "uploading" ? 0 : 1);
  if (attempts < MAX_AUTO_RETRIES) {
    return touch(t, { state: "queued", error: message, attempts }, now);
  }
  return touch(t, { state: "error", error: message, attempts }, now);
}

/** The byte offset a retry continues at — resumability, made explicit. */
export function resumeFrom(t: UploadTask): number {
  return Math.floor(t.progress * t.size);
}

/** A human answering an error: back to the queue, progress kept. */
export function retry(t: UploadTask, now: number): UploadTask {
  return touch(t, { state: "queued", error: undefined, progress: t.progress }, now);
}

export function cancel(t: UploadTask, now: number): UploadTask {
  return touch(t, { state: "cancelled", error: undefined }, now);
}

/** Take a task out of the tray entirely — the ✕ on a finished row. */
export function without(tasks: UploadTask[], id: string): UploadTask[] {
  return tasks.filter((t) => t.id !== id);
}

/**
 * Queued tasks the scheduler may pick up. Two gates: the browser must be
 * online (offline means nothing runs and the queue waits), and a task that has
 * already failed once must have waited out its backoff — that wait IS the
 * retry schedule, so it lives here rather than in a timer of its own. A fresh
 * task has no backoff to serve.
 */
export function canStart(tasks: UploadTask[], online: boolean, now: number): UploadTask[] {
  if (!online) return [];
  const active = tasks.filter((t) => t.state === "uploading").length;
  const room = Math.max(0, MAX_CONCURRENCY - active);
  return tasks
    .filter(
      (t) =>
        t.state === "queued" && (t.attempts === 0 || now - t.updatedAt >= retryDelay(t.attempts)),
    )
    .slice(0, room);
}

export interface UploadCounts {
  queued: number;
  uploading: number;
  done: number;
  error: number;
}

export function counts(tasks: UploadTask[]): UploadCounts {
  const c: UploadCounts = { queued: 0, uploading: 0, done: 0, error: 0 };
  for (const t of tasks) {
    if (t.state === "queued") c.queued += 1;
    else if (t.state === "uploading") c.uploading += 1;
    else if (t.state === "done") c.done += 1;
    else if (t.state === "error") c.error += 1;
  }
  return c;
}

/** Anything still worth showing in the tray. */
export function inFlight(tasks: UploadTask[]): UploadTask[] {
  return tasks.filter((t) => t.state !== "cancelled");
}

/**
 * The transfer the scheduler drives. It reads `bytes` from `from` onward and
 * reports progress in chunks; it may throw, and the queue treats a throw as a
 * failed attempt. The App's transfer reads the File in CHUNK slices and
 * resolves an object URL; the tests' throws on demand.
 */
export type Transfer = (
  task: UploadTask,
  from: number,
  onProgress: (done: number) => void,
) => Promise<string>;

/**
 * Run one task to completion. Returns the task as it ended and the url the
 * transfer resolved — the seam the App uses to write the block's `url`.
 */
export async function runTask(
  task: UploadTask,
  transfer: Transfer,
  stamp: () => number,
): Promise<{ task: UploadTask; url?: string }> {
  let cur = markUploading(task, stamp());
  try {
    const url = await transfer(cur, resumeFrom(cur), (done) => {
      cur = setProgress(cur, done, stamp());
    });
    return { task: markDone(cur, stamp()), url };
  } catch (e) {
    return { task: markFailed(cur, e instanceof Error ? e.message : String(e), stamp()) };
  }
}