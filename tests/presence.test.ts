// FEAT-08 — the presence layer's brain, exercised as pure functions.
//
// The property that matters is stability: a collaborator's colour, initials and
// slug derive from their name and never change, so a caret keeps its identity
// across documents, reloads and re-renders. Everything else here is about the
// roster being a union that does not duplicate a person.

import { describe, expect, test } from "bun:test";
import {
  caretsFor,
  colourOf,
  initialsOf,
  isWorking,
  rosterFor,
  slugOf,
  type Collaborator,
} from "../apps/leon-web/src/presence.ts";

describe("FEAT-08 presence", () => {
  test("a name always produces the same colour, initials and slug", () => {
    const a = colourOf("Ada Lovelace");
    const b = colourOf("Ada Lovelace");
    expect(a).toBe(b);
    expect(a).toMatch(/^hsl\(\d+ 62% 56%\)$/);
    expect(initialsOf("Ada Lovelace")).toBe("AL");
    expect(slugOf("Ada Lovelace")).toBe("ada-lovelace");
  });

  test("a one-word name and an empty name still get usable identities", () => {
    expect(initialsOf("Ada")).toBe("AD");
    expect(initialsOf("   ")).toBe("?");
    expect(slugOf("   ")).toBe("person");
    expect(slugOf("Ada Lovelace II")).toBe("ada-lovelace-ii");
  });

  test("two names do not share a colour by accident", () => {
    expect(colourOf("Ada Lovelace")).not.toBe(colourOf("Grace Hopper"));
  });

  test("the roster is the union of contributors, grants and commenters, once each", () => {
    const roster = rosterFor({
      contributors: [{ name: "Tim", role: "owner" }],
      grants: [
        { principal: "tim", role: "owner" }, // same person, different case
        { principal: "Ada Lovelace", role: "editor" },
      ],
      authors: ["Ada Lovelace", "Grace Hopper"],
    });
    expect(roster.map((r) => r.name)).toEqual(["Tim", "Ada Lovelace", "Grace Hopper"]);
    // Owners keep their owner role; a grantee gets the granted role.
    expect(roster[0]?.role).toBe("owner");
    expect(roster[1]?.role).toBe("editor");
    expect(roster[2]?.role).toBe("editor");
  });

  test("a blank name never enters the roster", () => {
    const roster = rosterFor({ contributors: [], grants: [], authors: ["  ", "Tim"] });
    expect(roster.map((r) => r.name)).toEqual(["Tim"]);
  });

  test("a caret sits at the block of the author's LAST comment", () => {
    const roster = rosterFor({ contributors: [], grants: [], authors: ["Ada Lovelace"] });
    const carets = caretsFor(
      [
        { author: "Ada Lovelace", blockId: "b1" },
        { author: "Ada Lovelace", blockId: "b2" },
        { author: "Ada Lovelace", blockId: "b3" },
      ],
      roster,
    );
    expect(carets).toHaveLength(1);
    expect(carets[0]?.blockId).toBe("b3");
    expect(carets[0]?.name).toBe("Ada Lovelace");
  });

  test("an unanchored comment places no caret, and an unknown author is dropped", () => {
    const roster = rosterFor({ contributors: [], grants: [], authors: ["Ada Lovelace"] });
    expect(caretsFor([{ author: "Ada Lovelace" }], roster)).toHaveLength(0);
    expect(caretsFor([{ author: "Nobody", blockId: "b1" }], roster)).toHaveLength(0);
  });

  test("carets are ordered by name, not by comment order", () => {
    const roster = rosterFor({
      contributors: [],
      grants: [],
      authors: ["Zoe", "Ada Lovelace"],
    });
    const carets = caretsFor(
      [
        { author: "Zoe", blockId: "b1" },
        { author: "Ada Lovelace", blockId: "b2" },
      ],
      roster,
    );
    expect(carets.map((c) => c.name)).toEqual(["Ada Lovelace", "Zoe"]);
  });

  test("isWorking answers from the carets, and a roster entry with no caret is idle", () => {
    const roster = rosterFor({
      contributors: [{ name: "Ada Lovelace", role: "editor" }],
      grants: [],
      authors: [],
    });
    const idle: Collaborator[] = roster;
    expect(isWorking(idle[0]!, [])).toBe(false);
    const carets = caretsFor([{ author: "Ada Lovelace", blockId: "b1" }], roster);
    expect(isWorking(idle[0]!, carets)).toBe(true);
  });
});