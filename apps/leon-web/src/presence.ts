// FEAT-08 — real-time collaboration & shared spaces.
//
// idea's surface is a share dialog plus presence avatars AND live cursors.
// Leon had the avatars: a static stack fed by the workspace snapshot, with a
// presence dot that is always lit. What it never had was a collaborator you can
// see working, so the design attribute read "presence avatars only — no live
// co-editing cursors (single-user)".
//
// This module is the presence layer's brain, and it is pure. A collaborator's
// colour, initials and slug derive from their name; the roster is the union of
// the workspace contributors, everyone granted on THIS document (FEAT-44's
// layer) and everyone who has commented on it; and a caret sits at the block
// that person last touched. No simulated motion and no invented collaborators —
// a caret appears because a real contribution put it there, and it moves when
// that contribution moves.

import type { Role } from "./permissions.ts";

export interface Collaborator {
  name: string;
  role: Role;
  /** A stable colour for this person, everywhere in the app. */
  colour: string;
  initials: string;
  /** testid-safe: `Ada Lovelace` -> `ada-lovelace`. */
  slug: string;
}

/** A collaborator's caret, pinned to the block they last touched. */
export interface Caret extends Collaborator {
  blockId: string;
}

export interface RosterInput {
  contributors: { name: string; role: string }[];
  grants: { principal: string; role: Role }[];
  authors: string[];
}

/** A stable colour per name — the same person is the same colour everywhere. */
export function colourOf(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 62% 56%)`;
}

/** `Ada Lovelace` -> `AL`; a one-word name keeps its first two letters. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter((p) => p.length > 0);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0] ?? "?").slice(0, 2).toUpperCase();
  return (((parts[0] ?? "").slice(0, 1) + (parts.at(-1) ?? "").slice(0, 1))).toUpperCase();
}

/** A testid-safe slug; an unnameable person still gets a stable one. */
export function slugOf(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s.length > 0 ? s : "person";
}

/**
 * Everyone who can be in this document, de-duplicated by name.
 *
 * Order matters for the UI: workspace contributors first (they own the space),
 * then grants, then commenters — so the roster reads as an ownership list
 * rather than an alphabet.
 */
export function rosterFor(input: RosterInput): Collaborator[] {
  const out: Collaborator[] = [];
  const seen = new Set<string>();
  const add = (name: string, role: Role): void => {
    const n = name.trim();
    if (n.length === 0 || seen.has(n.toLowerCase())) return;
    seen.add(n.toLowerCase());
    out.push({ name: n, role, colour: colourOf(n), initials: initialsOf(n), slug: slugOf(n) });
  };
  for (const c of input.contributors) add(c.name, (c.role as Role) ?? "viewer");
  for (const g of input.grants) add(g.principal, g.role);
  for (const a of input.authors) add(a, "editor");
  return out;
}

/**
 * Who is actually editing: one caret per author, at their LAST comment's block.
 *
 * A comment with no block anchor places no caret — the person is on the roster
 * but not in the document, which is the honest reading of a comment raised
 * before this layer existed.
 */
export function caretsFor(
  comments: { author: string; blockId?: string }[],
  roster: Collaborator[],
): Caret[] {
  const byName = new Map<string, Collaborator>();
  for (const r of roster) byName.set(r.name.toLowerCase(), r);
  const last = new Map<string, string>();
  for (const c of comments) {
    const blockId = c.blockId;
    if (blockId === undefined) continue;
    last.set(c.author.trim().toLowerCase(), blockId);
  }
  const out: Caret[] = [];
  for (const [key, blockId] of last) {
    const person = byName.get(key);
    if (person === undefined) continue;
    out.push({ ...person, blockId });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Is this collaborator working in the document right now? */
export function isWorking(p: Collaborator, carets: Caret[]): boolean {
  return carets.some((c) => c.slug === p.slug);
}