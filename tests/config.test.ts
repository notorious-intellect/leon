// config.test.ts — FEAT-63 the config service. The flag surface is pinned
// end-to-end by the journey's "config service gates surfaces by environment"
// step (window.__leonConfig + the gated stress button).
import { describe, expect, test } from "bun:test";
import { defaultFlags, loadConfig, SNAPSHOT_URL } from "../apps/leon-web/src/config.ts";

describe("FEAT-63 config service", () => {
  test("the environment model derives from DEV, and the defaults follow it", () => {
    expect(loadConfig({ DEV: true }).environment).toBe("development");
    expect(loadConfig({ DEV: false }).environment).toBe("production");
    expect(loadConfig({}).environment).toBe("production"); // no env at all
    expect(defaultFlags("development").stressTools).toBe(true);
    expect(defaultFlags("production").stressTools).toBe(false);
    expect(defaultFlags("production").spellcheck).toBe(true);
    expect(defaultFlags("production").syncV2).toBe(true);
  });

  test("the QA tool is dev-only by default and .env overrides both ways", () => {
    expect(loadConfig({ DEV: true }).flags.stressTools).toBe(true);
    expect(loadConfig({ DEV: false }).flags.stressTools).toBe(false);
    const devOff = loadConfig({ DEV: true, VITE_LEON_FLAG_STRESS_TOOLS: "false" });
    expect(devOff.flags.stressTools).toBe(false);
    const prodOn = loadConfig({ DEV: false, VITE_LEON_FLAG_STRESS_TOOLS: "true" });
    expect(prodOn.flags.stressTools).toBe(true);
  });

  test("garbage flag values fall back to the default (the error state)", () => {
    const c = loadConfig({
      DEV: true,
      VITE_LEON_FLAG_SPELLCHECK: "yes-please",
      VITE_LEON_FLAG_SYNC_V2: "",
      VITE_LEON_FLAG_STRESS_TOOLS: "TRUE",
    });
    expect(c.flags.spellcheck).toBe(true);
    expect(c.flags.syncV2).toBe(true);
    expect(c.flags.stressTools).toBe(true); // "TRUE" is not "true" → dev default
  });

  test("SyncV2 config: apiUrl null is the empty state, the snapshot URL is constant", () => {
    const c = loadConfig({ DEV: true });
    expect(c.syncV2.apiUrl).toBe(null);
    expect(c.syncV2.snapshotUrl).toBe(SNAPSHOT_URL);
    expect(SNAPSHOT_URL).toBe("/leon-live.json");
    const withApi = loadConfig({ DEV: true, VITE_LEON_API_URL: "https://api.example.com" });
    expect(withApi.syncV2.apiUrl).toBe("https://api.example.com");
    const blank = loadConfig({ DEV: true, VITE_LEON_API_URL: "" });
    expect(blank.syncV2.apiUrl).toBe(null); // blank string = unset
  });
});