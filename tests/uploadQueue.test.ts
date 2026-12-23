/**
 * FEAT-45 — the upload task scheduler. Fixtures are ground truth: the retry
 * schedule, the resumable offset and the concurrency gate are the attributes
 * the catalogue entry claims, so each one gets a case that would fail if the
 * code merely looked right.
 */
import { describe, expect, test } from "bun:test";
import {
  CHUNK,
  MAX_AUTO_RETRIES,
  MAX_CONCURRENCY,
  canStart,
  counts,
  enqueue,
  inFlight,
  markDone,
  markFailed,
  markUploading,
  retry,
  retryDelay,
  resumeFrom,
  runTask,
  setProgress,
  without,
  type Transfer,
  type UploadTask,
} from "../apps/leon-web/src/uploadQueue.ts";

const FILE = { name: "spec.pdf", size: CHUNK * 3, mime: "application/pdf" };
const t0 = 1_000;

const task = (over: Partial<UploadTask> = {}): UploadTask => ({
  ...enqueue(FILE, t0, "u1"),
  ...over,
});

describe("enqueue", () => {
  test("a dropped file enters the queue with no work done", () => {
    const t = enqueue(FILE, t0);
    expect(t.state).toBe("queued");
    expect(t.progress).toBe(0);
    expect(t.attempts).toBe(0);
    expect(t.name).toBe("spec.pdf");
    expect(t.size).toBe(CHUNK * 3);
    expect(t.mime).toBe("application/pdf");
    expect(t.id.length).toBeGreaterThan(0);
  });

  test("a file with no mime gets the octet-stream default", () => {
    expect(enqueue({ name: "blob", size: 4 }, t0).mime).toBe("application/octet-stream");
  });
});

describe("retryDelay", () => {
  test("the schedule doubles and then holds at the ceiling", () => {
    expect([1, 2, 3, 4].map(retryDelay)).toEqual([250, 500, 1000, 2000]);
    expect(retryDelay(5)).toBe(4000);
    expect(retryDelay(99)).toBe(4000);
  });

  test("a non-positive attempt count clamps to the floor", () => {
    expect(retryDelay(0)).toBe(250);
    expect(retryDelay(-3)).toBe(250);
  });
});

describe("transitions", () => {
  test("picking a task up counts the attempt", () => {
    const up = markUploading(task(), t0 + 1);
    expect(up.state).toBe("uploading");
    expect(up.attempts).toBe(1);
    expect(up.updatedAt).toBe(t0 + 1);
  });

  test("progress clamps to 0..1 and never runs backwards", () => {
    const half = setProgress(task(), CHUNK, t0);
    expect(half.progress).toBeCloseTo(1 / 3);
    expect(setProgress(half, CHUNK * 9, t0).progress).toBe(1);
    expect(setProgress(half, 0, t0).progress).toBeCloseTo(1 / 3);
  });

  test("a zero-byte file is complete the moment it starts", () => {
    expect(setProgress(task({ size: 0 }), 0, t0).progress).toBe(1);
  });

  test("completing clears the error a previous attempt left", () => {
    const done = markDone(task({ state: "error", error: "boom", progress: 0.4 }), t0);
    expect(done.state).toBe("done");
    expect(done.progress).toBe(1);
    expect(done.error).toBeUndefined();
  });
});

describe("the retry schedule", () => {
  test("a failure inside the budget goes straight back to the queue", () => {
    const up = markUploading(task(), t0);
    const again = markFailed(up, "network", t0 + 1);
    expect(again.state).toBe("queued");
    expect(again.error).toBe("network");
    expect(again.attempts).toBe(1);
  });

  test("only the attempt that exhausts the budget surfaces as an error", () => {
    // markUploading counts the attempt; markFailed must not count it twice.
    let t = markUploading(task(), t0);
    t = markFailed(t, "network", t0 + 1);
    expect(t.state).toBe("queued");
    t = markUploading(t, t0 + 2);
    t = markFailed(t, "network", t0 + 3);
    expect(t.state).toBe("queued");
    t = markUploading(t, t0 + 4);
    t = markFailed(t, "network", t0 + 5);
    expect(t.state).toBe("error");
    expect(t.attempts).toBe(MAX_AUTO_RETRIES);
  });

  test("a failure that was never uploading still counts an attempt", () => {
    expect(markFailed(task(), "network", t0).attempts).toBe(1);
  });

  test("the scheduler waits out the backoff before re-picking a failed task", () => {
    // attempts 2 -> retryDelay(2) = 500ms of quiet before it may run again.
    const hurt = task({ state: "queued", attempts: 2, updatedAt: t0 });
    expect(canStart([hurt], true, t0 + 249)).toHaveLength(0);
    expect(canStart([hurt], true, t0 + 499)).toHaveLength(0);
    expect(canStart([hurt], true, t0 + 500)).toHaveLength(1);
    // A fresh task has no backoff to serve.
    expect(canStart([task()], true, t0)).toHaveLength(1);
  });

  test("a manual retry keeps the progress it had — that is what resumable means", () => {
    const back = retry(task({ state: "error", error: "network", progress: 0.6 }), t0);
    expect(back.state).toBe("queued");
    expect(back.error).toBeUndefined();
    expect(back.progress).toBeCloseTo(0.6);
    expect(resumeFrom(back)).toBe(Math.floor(0.6 * FILE.size));
  });
});

describe("the scheduler gate", () => {
  test("offline means nothing runs and the queue waits", () => {
    const q = [task(), task({ id: "u2" })];
    expect(canStart(q, false, t0)).toHaveLength(0);
    expect(canStart(q, true, t0)).toHaveLength(MAX_CONCURRENCY);
  });

  test("in-flight work is never stacked past the concurrency limit", () => {
    const busy = Array.from({ length: MAX_CONCURRENCY }, (_, i) =>
      task({ id: "b" + i, state: "uploading" }),
    );
    expect(canStart([...busy, task({ id: "q1" })], true, t0)).toHaveLength(0);
    expect(canStart([...busy.slice(1), task({ id: "q1" })], true, t0)).toHaveLength(1);
  });

  test("counts tallies by state and inFlight hides cancelled tasks", () => {
    const all = [
      task({ id: "a" }),
      task({ id: "b", state: "uploading" }),
      task({ id: "c", state: "done" }),
      task({ id: "d", state: "error", error: "x" }),
      task({ id: "e", state: "cancelled" }),
    ];
    expect(counts(all)).toEqual({ queued: 1, uploading: 1, done: 1, error: 1 });
    expect(inFlight(all).map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
    expect(without(all, "e").map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("runTask", () => {
  const okTransfer: Transfer = async (_t, from, onProgress) => {
    for (let done = from + CHUNK; done <= FILE.size; done += CHUNK) onProgress(done);
    return "blob:spec";
  };

  test("a clean transfer completes and hands back the url", async () => {
    const { task: end, url } = await runTask(task(), okTransfer, () => t0);
    expect(end.state).toBe("done");
    expect(end.progress).toBe(1);
    expect(end.attempts).toBe(1);
    expect(url).toBe("blob:spec");
  });

  test("a transfer that throws fails the attempt and re-queues it", async () => {
    const bad: Transfer = async () => {
      throw new Error("device offline");
    };
    const { task: end, url } = await runTask(task(), bad, () => t0);
    expect(end.state).toBe("queued");
    expect(end.error).toBe("device offline");
    expect(end.attempts).toBe(1);
    expect(url).toBeUndefined();
  });

  test("a transfer that throws a non-Error still records a message", async () => {
    const weird: Transfer = async () => {
      throw "quota";
    };
    const { task: end } = await runTask(task(), weird, () => t0);
    expect(end.error).toBe("quota");
  });

  test("a resumed transfer continues from the recorded offset", async () => {
    const seen: number[] = [];
    const spy: Transfer = async (_t, from, onProgress) => {
      seen.push(from);
      onProgress(FILE.size);
      return "blob:spec";
    };
    await runTask(task({ progress: 0.5 }), spy, () => t0);
    expect(seen).toEqual([Math.floor(0.5 * FILE.size)]);
  });

  test("the queue never mutates the task it was given", async () => {
    const given = task();
    const before = JSON.stringify(given);
    await runTask(given, okTransfer, () => t0);
    expect(JSON.stringify(given)).toBe(before);
  });
});