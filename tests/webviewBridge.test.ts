import { describe, expect, test } from "bun:test";
import {
  BRIDGE_CONTRACT,
  BRIDGE_EVENTS,
  SAVE_COMMAND,
  isTauriShell,
} from "../apps/leon-web/src/webviewBridge.ts";

// FEAT-61 — the bridge contract is pinned here so a rename on either side
// (Rust emit/listen literals vs. the web module) reddens the suite.

describe("webviewBridge contract (FEAT-61)", () => {
  test("event names match the shell's emit/listen literals", () => {
    expect(BRIDGE_EVENTS.open).toBe("leon://open");
    expect(BRIDGE_EVENTS.save).toBe("leon://save");
    expect(BRIDGE_EVENTS.menu).toBe("leon://menu");
    expect(BRIDGE_EVENTS.docs).toBe("leon://docs");
    expect(BRIDGE_EVENTS.tab).toBe("leon://tab");
  });

  test("the shell's one command is save_markdown", () => {
    expect(SAVE_COMMAND).toBe("save_markdown");
  });

  test("the contract exposes all five events + the command", () => {
    expect(BRIDGE_CONTRACT.events).toEqual([
      "leon://open",
      "leon://save",
      "leon://menu",
      "leon://docs",
      "leon://tab",
    ]);
    expect(BRIDGE_CONTRACT.command).toBe("save_markdown");
  });

  test("isTauriShell is false outside the native shell", () => {
    // bun: no window, and even with one there are no __TAURI_INTERNALS__.
    expect(isTauriShell()).toBe(false);
  });
});