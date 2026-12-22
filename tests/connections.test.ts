import { describe, expect, test } from "bun:test";
import {
  addConnection,
  connKindLabel,
  CONN_KINDS,
  CONN_STORE_KEY,
  loadConnections,
  makeConnection,
  maskKey,
  revokeConnection,
  saveConnections,
  updateConnection,
  validateConnection,
} from "../apps/leon-web/src/connections.ts";
import type { ConnKind, ConnStore, Connection } from "../apps/leon-web/src/connections.ts";

/** A Map-backed store so the persistence round-trip needs no DOM. */
function fakeStore(): ConnStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe("FEAT-59 connections & API-key management", () => {
  test("masks a secret keeping only the last four characters", () => {
    expect(maskKey("")).toBe("");
    expect(maskKey("ab")).toBe("••");
    expect(maskKey("abcd")).toBe("••••");
    expect(maskKey("sk-proj-abc123xyz")).toBe("••••••3xyz");
  });

  test("labels every kind and falls back for an unknown one", () => {
    for (const k of CONN_KINDS) {
      expect(connKindLabel(k.id).length).toBeGreaterThan(0);
    }
    expect(connKindLabel("nope" as ConnKind)).toBe("nope");
  });

  test("validates a draft: name and key are both required", () => {
    expect(validateConnection({ name: "", key: "k" })).toBe("Give the connection a name.");
    expect(validateConnection({ name: "n", key: "   " })).toBe("Paste an API key.");
    expect(validateConnection({ name: "n", key: "k" })).toBeNull();
  });

  test("makeConnection trims and stamps id + createdAt", () => {
    const c = makeConnection({ name: "  Prod  ", kind: "mcp", key: "  secret  " });
    expect(c.name).toBe("Prod");
    expect(c.key).toBe("secret");
    expect(c.kind).toBe("mcp");
    expect(c.id.length).toBeGreaterThan(0);
    expect(typeof c.createdAt).toBe("number");
  });

  test("generated ids are unique", () => {
    const a = makeConnection({ name: "a", kind: "rest", key: "k1" });
    const b = makeConnection({ name: "b", kind: "rest", key: "k2" });
    expect(a.id).not.toBe(b.id);
  });

  test("add appends, update edits in place by id, revoke removes — all immutable", () => {
    const base: Connection[] = [];
    const one = addConnection(base, { name: "One", kind: "mcp", key: "key-one-aaaa" });
    expect(one).toHaveLength(1);
    expect(base).toHaveLength(0); // the original list is untouched
    const two = addConnection(one, { name: "Two", kind: "rest", key: "key-two-bbbb" });
    expect(two).toHaveLength(2);

    const id = one[0]!.id;
    const edited = updateConnection(two, id, { name: "One!", kind: "mcp", key: "key-one-cccc" });
    expect(edited[0]!.name).toBe("One!");
    expect(edited[0]!.key).toBe("key-one-cccc");
    expect(two[0]!.name).toBe("One"); // immutable update
    expect(edited).toHaveLength(2);

    const revoked = revokeConnection(edited, id);
    expect(revoked).toHaveLength(1);
    expect(revoked[0]!.name).toBe("Two");
    expect(edited).toHaveLength(2); // immutable revoke
  });

  test("persists and reloads the list through an injectable store", () => {
    const store = fakeStore();
    const list = addConnection([], { name: "Persisted", kind: "assistant", key: "sk-byo-9999" });
    saveConnections(list, store);
    const reloaded = loadConnections(store);
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0]!.name).toBe("Persisted");
    expect(reloaded[0]!.kind).toBe("assistant");
    expect(reloaded[0]!.key).toBe("sk-byo-9999");
  });

  test("a corrupt or non-array store reads as empty", () => {
    const store = fakeStore();
    store.map.set(CONN_STORE_KEY, "{not json");
    expect(loadConnections(store)).toEqual([]);
    store.map.set(CONN_STORE_KEY, '{"a":1}');
    expect(loadConnections(store)).toEqual([]);
    store.map.set(CONN_STORE_KEY, '[{"id":"x","name":"n","kind":"bogus","key":"k"}]');
    expect(loadConnections(store)).toEqual([]); // unknown kind is dropped
    store.map.set(CONN_STORE_KEY, '[{"id":"x","name":"n","kind":"mcp","key":"k"}]');
    expect(loadConnections(store)).toHaveLength(1);
  });
});