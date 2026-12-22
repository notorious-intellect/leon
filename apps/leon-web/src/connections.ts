// connections.ts — FEAT-59: the pure key store behind the Settings
// Connections pane. A Connection is an on-device API key (an MCP server, a
// REST service, or the AI assistant) carrying a name, a kind and a secret.
//
// The module owns the CRUD over the list, the mask that hides the secret in
// the resting view (last four characters behind a dot run, so two keys can be
// told apart without exposing the whole value), the validation that gates a
// bad add/edit, and the localStorage persistence. Every storage access is
// try/catch-guarded (house rule) and the store is injectable, so the pure
// CRUD is unit-testable without a DOM and the round-trip is testable against
// a fake store.
//
// This is the runtime, user-facing counterpart to config.ts (FEAT-63), which
// reads build-time VITE_LEON_* env. Keys added here survive reloads because
// they persist to localStorage; the assistant kind is the BYO OpenAI/
// Anthropic key F-ai-assistant consumes.

import { newId } from "@leon/core";

export type ConnKind = "mcp" | "rest" | "assistant";

export interface Connection {
  id: string;
  name: string;
  kind: ConnKind;
  /** The secret. Stored as-is; masked on render, never shown in full at rest. */
  key: string;
  createdAt: number;
}

/** The three key kinds leon manages, in select order. */
export const CONN_KINDS: readonly { id: ConnKind; label: string }[] = [
  { id: "mcp", label: "MCP server" },
  { id: "rest", label: "REST API" },
  { id: "assistant", label: "AI assistant" },
];

/** The localStorage key the connection list persists under. */
export const CONN_STORE_KEY = "***";

/** A minimal storage seam so the round-trip is testable without a DOM. */
export interface ConnStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Human label for a kind (falls back to the raw id for an unknown kind). */
export function connKindLabel(kind: ConnKind): string {
  return CONN_KINDS.find((k) => k.id === kind)?.label ?? kind;
}

/**
 * Mask a secret for the resting list view: keep the last four characters
 * (the distinctive tail of an API key) behind a dot run. Short keys are fully
 * masked; an empty key masks to nothing.
 */
export function maskKey(key: string): string {
  const t = key.trim();
  if (t.length === 0) return "";
  if (t.length <= 4) return "•".repeat(t.length);
  return "••••••" + t.slice(-4);
}

/** Validation gate for an add/edit draft. Returns an error string, or null. */
export function validateConnection(draft: { name: string; key: string }): string | null {
  if (draft.name.trim().length === 0) return "Give the connection a name.";
  if (draft.key.trim().length === 0) return "Paste an API key.";
  return null;
}

/** Build a Connection from a draft; the id and timestamp are generated here. */
export function makeConnection(draft: { name: string; kind: ConnKind; key: string }): Connection {
  return {
    id: newId(),
    name: draft.name.trim(),
    kind: draft.kind,
    key: draft.key.trim(),
    createdAt: Date.now(),
  };
}

/** CRUD over an immutable list — every operation returns a NEW array. */
export function addConnection(
  list: Connection[],
  draft: { name: string; kind: ConnKind; key: string },
): Connection[] {
  return [...list, makeConnection(draft)];
}

export function updateConnection(
  list: Connection[],
  id: string,
  draft: { name: string; kind: ConnKind; key: string },
): Connection[] {
  return list.map((c) =>
    c.id === id ? { ...c, name: draft.name.trim(), kind: draft.kind, key: draft.key.trim() } : c,
  );
}

export function revokeConnection(list: Connection[], id: string): Connection[] {
  return list.filter((c) => c.id !== id);
}

/** Load the persisted list; an absent or corrupt store reads as empty. */
export function loadConnections(store: ConnStore = globalThis.localStorage): Connection[] {
  try {
    const raw = store.getItem(CONN_STORE_KEY);
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c): c is Connection => {
      if (typeof c !== "object" || c === null) return false;
      const r = c as Record<string, unknown>;
      return (
        typeof r.id === "string" &&
        typeof r.name === "string" &&
        typeof r.key === "string" &&
        CONN_KINDS.some((k) => k.id === r.kind)
      );
    });
  } catch {
    return [];
  }
}

/** Persist the list; a blocked or full store is silently skipped. */
export function saveConnections(list: Connection[], store: ConnStore = globalThis.localStorage): void {
  try {
    store.setItem(CONN_STORE_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable (private mode / quota) — the pane keeps working in memory */
  }
}