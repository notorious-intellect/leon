import { beforeEach, describe, expect, test } from "bun:test";
import {
  computePermissions,
  grantRole,
  loadPermissions,
  ME,
  requestAccess,
  resolveRequest,
  revokePermission,
  roleOf,
  savePermissions,
  validatePrincipal,
  type DocumentAccessRequest,
  type Permission,
  type Role,
} from "../apps/leon-web/src/permissions.ts";

/** The store is read through globalThis at call time, so a fresh Map per test
 *  is enough — the same stand-in tests/syncClient.test.ts runs. */
function memoryStore(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length(): number {
      return m.size;
    },
  } as unknown as Storage;
}

const grant = (principal: string, role: Role): Permission => ({ principal, role });
const req = (id: string, docId: string, principal: string, at: number, state: DocumentAccessRequest["state"] = "pending"): DocumentAccessRequest =>
  ({ id, docId, principal, at, state });

describe("document permissions", () => {
  beforeEach(() => {
    globalThis.localStorage = memoryStore();
  });

  test("the strongest grant wins and an ungranted vault belongs to the owner", () => {
    expect(roleOf([grant("ana", "viewer"), grant("ana", "editor")], "ana")).toBe("editor");
    expect(roleOf([grant("ana", "owner"), grant("ana", "viewer")], "ana")).toBe("owner");
    expect(roleOf([grant("ana", "editor")], "bo")).toBeNull();
    // A document nobody has been granted is the owner's, not a stranger's.
    const fresh = computePermissions([], [], "doc-1");
    expect(fresh.role).toBe("owner");
    expect(fresh.canEdit).toBe(true);
  });

  test("a grant replaces a principal's old one instead of stacking", () => {
    const once = grantRole([grant("ana", "viewer")], "ana", "editor");
    expect(once).toHaveLength(1);
    expect(once[0]).toEqual({ principal: "ana", role: "editor" });
    // Case and padding must not fork one person into two rows.
    const fork = grantRole([grant("Ana", "viewer")], "  ana  ", "editor");
    expect(fork).toHaveLength(1);
    expect(fork[0]?.principal).toBe("ana");
    // The input array is untouched — the contract every mutation honours.
    expect(roleOf([grant("ana", "viewer")], "ana")).toBe("viewer");
  });

  test("revoking drops the principal and keeps everyone else", () => {
    const left = revokePermission([grant(ME, "owner"), grant("ana", "editor")], ME);
    expect(left).toHaveLength(1);
    expect(left[0]?.principal).toBe("ana");
  });

  test("a name is gated before it becomes a collaborator", () => {
    expect(validatePrincipal("")).toBe("Name a person");
    expect(validatePrincipal("   ")).toBe("Name a person");
    expect(validatePrincipal("x".repeat(61))).toBe("That name is too long");
    expect(validatePrincipal("  Ana  ")).toBeNull();
  });

  test("one pending request per principal per document", () => {
    const first = requestAccess([], "doc-1", ME, 1, "r1");
    const second = requestAccess(first, "doc-1", ME, 2, "r2");
    expect(second).toHaveLength(1);
    expect(second[0]?.id).toBe("r2"); // the newer request replaces the stale one
    // Another document, or another principal, is a separate request.
    const spread = requestAccess(second, "doc-2", "bo", 3, "r3");
    expect(spread).toHaveLength(2);
  });

  test("resolving a request leaves the others alone", () => {
    const many = [req("r1", "doc-1", ME, 1), req("r2", "doc-1", "bo", 2)];
    const done = resolveRequest(many, "r1", "granted");
    expect(done.map((r) => r.state)).toEqual(["granted", "pending"]);
    expect(done[0]?.at).toBe(1); // only the state moves
  });

  test("computePermissions answers edit rights and who is in", () => {
    const shared = computePermissions([grant(ME, "owner"), grant("ana", "editor")], [req("r1", "doc-1", ME, 1)], "doc-1");
    expect(shared.canEdit).toBe(true);
    expect(shared.collaborators).toEqual([grant("ana", "editor")]);
    expect(shared.pending.map((r) => r.id)).toEqual(["r1"]);
    // Shared away: the owner is now a viewer and may request access back.
    const away = computePermissions([grant("ana", "owner")], [], "doc-1");
    expect(away.role).toBe("viewer");
    expect(away.canEdit).toBe(false);
    // A resolved request is history, not a pending row.
    const resolved = computePermissions([], [req("r1", "doc-1", ME, 1, "denied")], "doc-1");
    expect(resolved.pending).toHaveLength(0);
    expect(resolved.requests).toHaveLength(1);
    // Requests from another document never leak in.
    expect(computePermissions([], [req("r9", "doc-2", ME, 1)], "doc-1").requests).toHaveLength(0);
  });

  test("permissions round-trip through the store and survive corruption", () => {
    savePermissions("doc-1", { grants: [grant(ME, "owner")], requests: [req("r1", "doc-1", ME, 5)] });
    const back = loadPermissions("doc-1");
    expect(back.grants).toEqual([grant(ME, "owner")]);
    expect(back.requests).toHaveLength(1);
    // A different document is a different key.
    expect(loadPermissions("doc-2").grants).toHaveLength(0);
    // Corrupt bytes, a wrong shape and a bad role all degrade to empty.
    globalThis.localStorage = memoryStore();
    globalThis.localStorage.setItem("leon.perm.doc-3", "{not json");
    globalThis.localStorage.setItem("leon.perm.doc-4", JSON.stringify({ grants: "nope", requests: 7 }));
    globalThis.localStorage.setItem("leon.perm.doc-5", JSON.stringify({ grants: [{ principal: "ana", role: "wizard" }], requests: [] }));
    expect(loadPermissions("doc-3").grants).toHaveLength(0);
    expect(loadPermissions("doc-4").grants).toHaveLength(0);
    expect(loadPermissions("doc-5").grants).toHaveLength(0);
  });

  test("a blocked store drops the write instead of throwing", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get(): Storage {
        throw new Error("blocked");
      },
    });
    expect(loadPermissions("doc-1").grants).toHaveLength(0);
    expect(() => savePermissions("doc-1", { grants: [grant(ME, "owner")], requests: [] })).not.toThrow();
  });
});