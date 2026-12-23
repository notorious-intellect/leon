import { beforeEach, describe, expect, test } from "bun:test";
import {
  createSyncClient,
  loadQueue,
  loadStamp,
  SYNC_QUEUE_KEY,
  SYNC_STAMP_KEY,
} from "../apps/leon-web/src/syncClient.ts";

/** The app reads localStorage behind try/catch; the test runtime has none,
 *  so the queue's persistence is pinned with an in-memory stand-in that
 *  survives across clients — which is exactly what "survives a reload" means
 *  inside one process. */
const store = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  writable: true,
  value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  },
});

beforeEach(() => { store.clear(); });

/** A pinned clock: every enqueue/resync/commit stamp is explicit, so the
 *  reconciliation assertions read as arithmetic instead of "whenever". */
function pinnedClient(start = 1_000) {
  let t = start;
  const client = createSyncClient({ now: () => t });
  return { client, tick: (by = 10) => { t += by; return t; } };
}

describe("delta sync transactions", () => {
  test("a mutation queues an operation and wakes the surface up", () => {
    const { client } = pinnedClient();
    expect(client.phase).toBe("idle");
    const op = client.enqueue("upsert", "doc-a");
    expect(op.kind).toBe("upsert");
    expect(op.docId).toBe("doc-a");
    expect(op.at).toBe(1_000);
    expect(client.phase).toBe("queued");
    expect(client.pending).toHaveLength(1);
    expect(client.pending[0]?.id).toBe(op.id);
  });

  test("a transaction batches the queue and a commit drains it", () => {
    const { client, tick } = pinnedClient();
    client.enqueue("upsert", "doc-a");
    tick();
    client.enqueue("delete", "doc-b");
    const begun = client.begin();
    expect(begun).not.toBeNull();
    if (begun === null) throw new Error("begin() must return a transaction");
    expect(begun.ops).toHaveLength(2);
    expect(client.phase).toBe("syncing");
    // begin() does NOT drain — a failed push has to keep every operation.
    expect(client.pending).toHaveLength(2);
    client.commit(begun);
    expect(client.pending).toHaveLength(0);
    expect(client.phase).toBe("idle");
    expect(client.lastSyncAt).toBe(begun.at);
  });

  test("a failed push leaves every operation queued", () => {
    const { client } = pinnedClient();
    client.enqueue("upsert", "doc-a");
    const begun = client.begin();
    client.fail("snapshot 503");
    expect(client.phase).toBe("error");
    expect(client.lastError).toBe("snapshot 503");
    expect(client.pending).toHaveLength(1);
    // The next push succeeds and clears the error.
    client.commit(begun);
    expect(client.phase).toBe("idle");
    expect(client.lastError).toBeNull();
  });

  test("begin() on an empty queue is null, not an empty transaction", () => {
    const { client } = pinnedClient();
    expect(client.begin()).toBeNull();
  });

  test("a resync supersedes what the remote covers and replays the rest", () => {
    const { client, tick } = pinnedClient(100);
    client.enqueue("upsert", "stale-one"); // at 100
    tick(50);
    client.enqueue("upsert", "fresh-one"); // at 150
    const resync = client.resync(120); // the remote covers up to 120
    expect(resync.superseded.map((o) => o.docId)).toEqual(["stale-one"]);
    expect(resync.applied.map((o) => o.docId)).toEqual(["fresh-one"]);
    expect(client.pending.map((o) => o.docId)).toEqual(["fresh-one"]);
  });

  test("a resync with no remote clock falls back to the last stamp", () => {
    const { client, tick } = pinnedClient(100);
    client.enqueue("upsert", "doc-a");
    tick();
    client.enqueue("upsert", "doc-b");
    client.commit(client.begin()); // stamp = 110, queue drained
    tick();
    client.enqueue("upsert", "doc-c"); // at 120 — newer than the stamp
    const resync = client.resync();
    expect(resync.superseded).toHaveLength(0);
    expect(resync.applied.map((o) => o.docId)).toEqual(["doc-c"]);
  });

  test("an empty resync is a no-op that still reports", () => {
    const { client } = pinnedClient();
    const resync = client.resync();
    expect(resync.applied).toHaveLength(0);
    expect(resync.superseded).toHaveLength(0);
    expect(client.phase).toBe("idle");
  });

  test("the queue and the stamp survive a reload", () => {
    const { client, tick } = pinnedClient(500);
    client.enqueue("upsert", "doc-a");
    tick();
    client.enqueue("delete", "doc-b");
    const stored = loadQueue();
    expect(stored).toHaveLength(2);
    expect(stored.map((o) => o.docId)).toEqual(["doc-a", "doc-b"]);
    expect(loadStamp()).toBe(0); // nothing committed yet

    // A second client over the same storage replays the queue as pending.
    const revived = createSyncClient({ now: () => 9_999 });
    expect(revived.pending).toHaveLength(2);
    expect(revived.phase).toBe("queued");
  });

  test("a re-mutation replaces the queued operation instead of stacking", () => {
    const { client, tick } = pinnedClient(1_000);
    const first = client.enqueue("upsert", "doc-a");
    tick(50);
    const second = client.enqueue("delete", "doc-a");
    expect(client.pending).toHaveLength(1);
    expect(client.pending[0]?.id).toBe(second.id);
    expect(client.pending[0]?.kind).toBe("delete");
    expect(client.pending[0]?.at).toBe(1_050);
    expect(first.id).not.toBe(second.id);
    // A different document still queues beside it.
    client.enqueue("upsert", "doc-b");
    expect(client.pending.map((o) => o.docId)).toEqual(["doc-a", "doc-b"]);
  });

  test("a committed stamp survives a reload too", () => {
    const { client } = pinnedClient(500);
    client.enqueue("upsert", "doc-a");
    client.commit(client.begin());
    expect(loadStamp()).toBe(500);
    const revived = createSyncClient({ now: () => 9_999 });
    expect(revived.lastSyncAt).toBe(500);
  });

  test("a corrupt queue entry is dropped, not trusted", () => {
    store.set(SYNC_QUEUE_KEY, JSON.stringify([
      { id: "ok", kind: "upsert", docId: "doc-a", at: 1 },
      { id: "bad", kind: "rewrite", docId: "doc-b", at: 2 },
      "nope",
      null,
    ]));
    const parsed = loadQueue();
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.id).toBe("ok");
  });

  test("a malformed stamp reads as zero", () => {
    store.set(SYNC_STAMP_KEY, JSON.stringify("yesterday"));
    expect(loadStamp()).toBe(0);
  });

  test("subscribers hear every phase change and unsubscribe cleanly", () => {
    const { client } = pinnedClient();
    const heard: string[] = [];
    const off = client.subscribe(() => heard.push(client.phase));
    client.enqueue("upsert", "doc-a");
    client.commit(client.begin());
    off();
    client.enqueue("upsert", "doc-b"); // heard by nobody
    expect(heard).toEqual(["queued", "syncing", "idle"]);
  });

  test("snapshot() is one read of everything the badge renders", () => {
    const { client } = pinnedClient();
    client.enqueue("upsert", "doc-a");
    const snap = client.snapshot();
    expect(snap.phase).toBe("queued");
    expect(snap.pending).toHaveLength(1);
    expect(snap.lastError).toBeNull();
    expect(snap.lastSyncAt).toBe(0);
  });

  test("pending hands back a fresh array every read", () => {
    const { client } = pinnedClient();
    client.enqueue("upsert", "doc-a");
    const first = client.pending;
    const second = client.pending;
    expect(first).not.toBe(second);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
  });
});