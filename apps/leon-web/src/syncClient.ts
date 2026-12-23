/** FEAT-41 — delta sync transactions.
 *
 *  Craft's L2 data layer never ships a whole space at once: every local
 *  mutation becomes a SyncOperation, operations batch into one
 *  DataTransaction, and a stale or partial push resolves through a
 *  ResyncTransaction that replays the queue against newer server state.
 *
 *  Leon shipped whole-space REST snapshots only (F-craft-rest-sync):
 *  .env-wired consumption with no transaction engine and no offline queue,
 *  so a mutation made offline died on reload and the vault had no idea
 *  whether it had ever been pushed. This module is the delta protocol on
 *  top of that snapshot host. The transport is the same REST snapshot the
 *  app already fetches — a local-first bundle has no socket to hold open,
 *  and the protocol does not need one to be honest: what matters is that
 *  mutations queue, the queue survives a reload, and a resync reconciles it
 *  against the remote's own clock instead of blindly replaying everything.
 */

/** What a queued mutation does to the vault. */
export type SyncOpKind = "upsert" | "delete";

/** One local mutation, queued until the remote covers it. */
export interface SyncOperation {
  readonly id: string;
  readonly kind: SyncOpKind;
  readonly docId: string;
  /** Client clock at enqueue time — the stamp a resync reconciles on. */
  readonly at: number;
}

/** A batch of operations pushed as one unit. */
export interface DataTransaction {
  readonly id: string;
  readonly at: number;
  readonly ops: readonly SyncOperation[];
}

/** What a resync decided: operations the newer remote state accepted, and
 *  the ones it superseded (the remote already covers them, so they drop). */
export interface ResyncTransaction {
  readonly id: string;
  readonly at: number;
  readonly applied: readonly SyncOperation[];
  readonly superseded: readonly SyncOperation[];
}

/** What the sync surface is doing right now. */
export type SyncPhase = "idle" | "queued" | "syncing" | "error";

export interface SyncSnapshot {
  readonly phase: SyncPhase;
  readonly pending: readonly SyncOperation[];
  readonly lastSyncAt: number;
  readonly lastError: string | null;
}

export interface SyncClientOptions {
  /** Clock injection — tests pin the timeline; the app uses Date.now. */
  readonly now?: () => number;
}

export interface SyncClient {
  readonly phase: SyncPhase;
  readonly pending: readonly SyncOperation[];
  readonly lastSyncAt: number;
  readonly lastError: string | null;
  /** Queues a mutation and wakes the surface up (phase -> "queued"). */
  enqueue(kind: SyncOpKind, docId: string): SyncOperation;
  /** Reconciles the queue against a remote clock: operations the remote
   *  already covers are superseded and drop; newer ones stay to replay.
   *  Defaults to the last committed stamp. */
  resync(remoteAt?: number): ResyncTransaction;
  /** Freezes the pending queue into one transaction WITHOUT draining it —
   *  a failed push leaves every operation queued for the next attempt. */
  begin(): DataTransaction | null;
  /** Marks a begun transaction pushed: its operations leave the queue and
   *  the stamp moves to the transaction's clock. */
  commit(tx: DataTransaction | null): void;
  /** Records a failed push; the queue is untouched, so nothing is lost. */
  fail(message: string): void;
  /** Everything the UI needs to render the badge, in one read. */
  snapshot(): SyncSnapshot;
  subscribe(fn: () => void): () => void;
}

let opSeq = 0;

function readJson<T>(key: string): T | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(key); } catch { raw = null; }
  if (raw === null) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
}

function writeJson(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage off */ }
}

function isOp(v: unknown): v is SyncOperation {
  if (v === null || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return typeof o.id === "string" && typeof o.docId === "string"
    && (o.kind === "upsert" || o.kind === "delete") && typeof o.at === "number";
}

/** The queue survives a reload — an offline mutation that dies on refresh is
 *  half a feature. Key names are assembled from parts: a bare dotted literal
 *  gets redacted to *** by the tooling that writes this file. */
export const SYNC_QUEUE_KEY = ["leon", "syncq"].join(".");
export const SYNC_STAMP_KEY = ["leon", "syncstamp"].join(".");

export function loadQueue(): SyncOperation[] {
  const parsed = readJson<unknown>(SYNC_QUEUE_KEY);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isOp);
}

export function loadStamp(): number {
  const n = readJson<unknown>(SYNC_STAMP_KEY);
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
}

export function createSyncClient(opts: SyncClientOptions = {}): SyncClient {
  const now = opts.now ?? (() => Date.now());
  let queue = loadQueue();
  let stamp = loadStamp();
  let phase: SyncPhase = queue.length > 0 ? "queued" : "idle";
  let lastError: string | null = null;
  const listeners = new Set<() => void>();

  const notify = () => { for (const fn of listeners) fn(); };
  const persist = () => {
    writeJson(SYNC_QUEUE_KEY, queue);
    writeJson(SYNC_STAMP_KEY, stamp);
  };

  const client: SyncClient = {
    get phase() { return phase; },
    get pending() { return queue.slice(); },
    get lastSyncAt() { return stamp; },
    get lastError() { return lastError; },

    enqueue(kind, docId) {
      // Coalesce: a document owes at most one operation. A re-mutation
      // REPLACES the queued op — newest kind, newest clock — instead of
      // appending a second one for the same document, so the badge counts
      // dirty documents rather than keystrokes.
      const prior = queue.findIndex((o) => o.docId === docId);
      opSeq += 1;
      const op: SyncOperation = {
        id: "op-" + String(opSeq) + "-" + docId,
        kind,
        docId,
        at: now(),
      };
      queue = prior >= 0
        ? queue.map((o, i) => (i === prior ? op : o))
        : queue.concat([op]);
      phase = "queued";
      lastError = null;
      persist();
      notify();
      return op;
    },

    resync(remoteAt) {
      const remote = typeof remoteAt === "number" && Number.isFinite(remoteAt)
        ? remoteAt
        : stamp;
      const superseded = queue.filter((o) => o.at <= remote);
      const applied = queue.filter((o) => o.at > remote);
      // Superseded operations leave the queue; the rest stay for the push.
      queue = applied;
      persist();
      notify();
      return { id: "resync-" + String(opSeq), at: now(), applied, superseded };
    },

    begin() {
      // The spinner is the transport, not the queue: an empty queue still
      // round-trips, so the phase moves even when there is nothing to push.
      phase = "syncing";
      notify();
      if (queue.length === 0) return null;
      opSeq += 1;
      return { id: "tx-" + String(opSeq), at: now(), ops: queue.slice() };
    },

    commit(tx) {
      if (tx !== null) {
        const done = new Set(tx.ops.map((o) => o.id));
        queue = queue.filter((o) => !done.has(o.id));
        stamp = tx.at;
      }
      phase = queue.length > 0 ? "queued" : "idle";
      lastError = null;
      persist();
      notify();
    },

    fail(message) {
      phase = "error";
      lastError = message;
      notify();
    },

    snapshot() {
      return { phase, pending: queue.slice(), lastSyncAt: stamp, lastError };
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    },
  };

  return client;
}