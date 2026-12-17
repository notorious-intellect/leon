// Small shared helpers for leon-core.

export const MAX_INDENT = 5;

let counter = 0;

/** Deterministic-ish unique id for newly parsed blocks. */
export function newId(): string {
  counter += 1;
  return `lb-${counter.toString(36)}-${Date.now().toString(36)}`;
}

/** Reset the id counter (used by tests for stable output). */
export function resetIds(): void {
  counter = 0;
}

export function clampIndent(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.floor(n) : 0;
  return Math.max(0, Math.min(MAX_INDENT, v));
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export function asNumber(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

export function asBoolean(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
}