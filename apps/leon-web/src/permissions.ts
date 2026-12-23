// FEAT-44 — document permissions.
//
// The reference surface is the idea app's PermissionsAPI: a
// DocumentAccessRequest / Permission / PermissionsResult triple that governs
// who may view or edit a document. Leon is a single-user vault, so the
// principals are local — "me" holds the document's own role and every other
// principal is a collaborator grant you add. That is the honest shape of the
// API here: the request/grant flow is real, the directory of people is not.
//
// Pure functions returning NEW arrays, the same contract
// tests/connections.test.ts pins for the connections pane.

import { newId } from "@leon/core";

export type Role = "owner" | "editor" | "viewer";

/** Every role the picker offers, strongest first. */
export const ROLES: Role[] = ["owner", "editor", "viewer"];

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  editor: "Can edit",
  viewer: "Can view",
};

/** The vault's own principal. Revoking it is how a shared document turns
 *  read-only for you, which is the state the access request exists for. */
export const ME = "me";

export interface Permission {
  principal: string;
  role: Role;
}

export type RequestState = "pending" | "granted" | "denied";

export interface DocumentAccessRequest {
  id: string;
  docId: string;
  principal: string;
  state: RequestState;
  at: number;
}

export interface PermissionsResult {
  /** The principal's strongest role. A document with no grants at all is the
   *  owner's; a granted document that dropped this principal makes them a
   *  viewer, which is the state the access request exists for. */
  role: Role;
  canEdit: boolean;
  grants: Permission[];
  /** Every grant that is not the principal's own — what the panel lists. */
  collaborators: Permission[];
  /** This principal's requests on this document, oldest first. */
  requests: DocumentAccessRequest[];
  pending: DocumentAccessRequest[];
}

export interface PermissionsRecord {
  grants: Permission[];
  requests: DocumentAccessRequest[];
}

const RANK: Record<Role, number> = { owner: 3, editor: 2, viewer: 1 };

/** The strongest role a principal holds, or null when the list grants them nothing. */
export function roleOf(grants: Permission[], principal: string): Role | null {
  let best: Role | null = null;
  for (const g of grants) {
    if (g.principal !== principal) continue;
    if (best === null || RANK[g.role] > RANK[best]) best = g.role;
  }
  return best;
}

/** Trim and bound a collaborator's name. Returns the error the panel shows,
 *  or null when the name is usable — the same gate validateConnection runs. */
export function validatePrincipal(name: string): string | null {
  const t = name.trim();
  if (t.length === 0) return "Name a person";
  if (t.length > 60) return "That name is too long";
  return null;
}

/** Replace (not append) a principal's grant: two rows for one person would
 *  make the picker ambiguous about which role is live. */
export function grantRole(grants: Permission[], principal: string, role: Role): Permission[] {
  const key = principal.trim().toLowerCase();
  const rest = grants.filter((g) => g.principal.trim().toLowerCase() !== key);
  return [...rest, { principal: principal.trim(), role }];
}

export function revokePermission(grants: Permission[], principal: string): Permission[] {
  const key = principal.trim().toLowerCase();
  return grants.filter((g) => g.principal.trim().toLowerCase() !== key);
}

/** One pending request per principal per document — a second click must not
 *  stack duplicates on the owner's list. */
export function requestAccess(
  requests: DocumentAccessRequest[],
  docId: string,
  principal: string,
  at: number,
  id: string = newId(),
): DocumentAccessRequest[] {
  const rest = requests.filter(
    (r) => !(r.docId === docId && r.principal === principal && r.state === "pending"),
  );
  return [...rest, { id, docId, principal, state: "pending", at }];
}

export function resolveRequest(
  requests: DocumentAccessRequest[],
  id: string,
  state: RequestState,
): DocumentAccessRequest[] {
  return requests.map((r) => (r.id === id ? { ...r, state } : r));
}

/** The whole surface in one call: what the principal may do, who else is in,
 *  and what is waiting on an answer. */
export function computePermissions(
  grants: Permission[],
  requests: DocumentAccessRequest[],
  docId: string,
  principal: string = ME,
): PermissionsResult {
  const own = roleOf(grants, principal);
  // No grants at all is a fresh vault, which belongs to the owner. Grants that
  // omit this principal mean the document was shared away from them.
  const role: Role = own ?? (grants.length === 0 ? "owner" : "viewer");
  const mine = requests
    .filter((r) => r.docId === docId && r.principal === principal)
    .slice()
    .sort((a, b) => a.at - b.at);
  return {
    role,
    canEdit: role === "owner" || role === "editor",
    grants,
    collaborators: grants.filter((g) => g.principal !== principal),
    requests: mine,
    pending: mine.filter((r) => r.state === "pending"),
  };
}

// --- persistence -------------------------------------------------------------
//
// Permissions are local: the vault snapshot carries no contributor fields, so
// the grants and the requests live in localStorage under one key per document.
// A blocked store must not take the app down — the same swallow
// saveConnections runs.

const key = (docId: string): string => ["leon", "perm", docId].join(".");

function store(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

const EMPTY: PermissionsRecord = { grants: [], requests: [] };

export function loadPermissions(docId: string): PermissionsRecord {
  const s = store();
  if (s === null) return EMPTY;
  let raw: string | null;
  try {
    raw = s.getItem(key(docId));
  } catch {
    return EMPTY;
  }
  if (raw === null) return EMPTY;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return EMPTY;
  }
  const rec = parsed as Partial<PermissionsRecord> | null;
  if (rec === null || typeof rec !== "object") return EMPTY;
  return {
    grants: Array.isArray(rec.grants) ? rec.grants.filter((g): g is Permission =>
      typeof g?.principal === "string" && ROLES.includes(g.role as Role)) : [],
    requests: Array.isArray(rec.requests) ? rec.requests.filter((r): r is DocumentAccessRequest =>
      typeof r?.id === "string" && typeof r?.docId === "string" && typeof r?.principal === "string"
      && typeof r?.at === "number" && (r.state === "pending" || r.state === "granted" || r.state === "denied")) : [],
  };
}

export function savePermissions(docId: string, rec: PermissionsRecord): void {
  const s = store();
  if (s === null) return;
  try {
    s.setItem(key(docId), JSON.stringify(rec));
  } catch {
    // a blocked or full store drops the write; the panel keeps its own state
  }
}