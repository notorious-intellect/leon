// config.ts — FEAT-63 the config service: the app's typed build-time config.
//
// The idea app gates features per environment through a config service; the
// leon side of that is the .env file (apps/leon-web/.env — Vite reads it at
// build time). This module is the flag service: the environment model, the
// feature flags with per-environment defaults, and the SyncV2 (idea-space
// sync) config. Pure and injectable — tests pass fake env objects, the app
// passes import.meta.env. A missing .env falls back to the defaults (the
// empty state); a garbage value falls back too (the error state) — the
// config service never crashes the app.

export type LeonEnvironment = "development" | "production";

export interface LeonFlags {
  /** QA tooling: the 1 000-block stress button. Development-only by default. */
  stressTools: boolean;
  /** Master gate for spellcheck; the user's On/Off toggle sits underneath. */
  spellcheck: boolean;
  /** Master gate for the idea-space sync layer (the snapshot fetch). */
  syncV2: boolean;
}

export interface SyncV2Config {
  /** REST base for the live space — null when the app ships snapshot-only
   *  (the empty state: the committed snapshot is the whole sync surface). */
  apiUrl: string | null;
  /** The committed snapshot the app renders from. */
  snapshotUrl: string;
}

export interface LeonConfig {
  environment: LeonEnvironment;
  flags: LeonFlags;
  syncV2: SyncV2Config;
}

/** The env surface this module reads — a subset of ImportMetaEnv, typed so
 *  tests pass plain objects and no `any` leaks across the boundary. The
 *  index signature keeps it assignable from both vite's and bun's env types
 *  (root vs web programs type import.meta.env differently). */
export interface ConfigEnv {
  readonly [key: string]: string | boolean | undefined;
  readonly DEV?: boolean;
  readonly MODE?: string;
  readonly VITE_LEON_API_URL?: string;
  readonly VITE_LEON_FLAG_STRESS_TOOLS?: string;
  readonly VITE_LEON_FLAG_SPELLCHECK?: string;
  readonly VITE_LEON_FLAG_SYNC_V2?: string;
}

/** The committed snapshot — the sync surface the app renders from. */
export const SNAPSHOT_URL = "/leon-live.json";

/** Per-environment defaults — the environment model doing real work: the
 *  stress tool is a development surface and drops out of production builds
 *  unless .env opts back in. */
export function defaultFlags(environment: LeonEnvironment): LeonFlags {
  return environment === "development"
    ? { stressTools: true, spellcheck: true, syncV2: true }
    : { stressTools: false, spellcheck: true, syncV2: true };
}

/** "true"/"false" override the default; anything else (including undefined
 *  and the empty string) falls back — the error state is a silent fallback,
 *  never a crash. */
function flag(raw: string | undefined, fallback: boolean): boolean {
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

export function loadConfig(env: ConfigEnv = {}): LeonConfig {
  const environment: LeonEnvironment = env.DEV === true ? "development" : "production";
  const defaults = defaultFlags(environment);
  const apiUrl =
    typeof env.VITE_LEON_API_URL === "string" && env.VITE_LEON_API_URL.length > 0
      ? env.VITE_LEON_API_URL
      : null;
  return {
    environment,
    flags: {
      stressTools: flag(env.VITE_LEON_FLAG_STRESS_TOOLS, defaults.stressTools),
      spellcheck: flag(env.VITE_LEON_FLAG_SPELLCHECK, defaults.spellcheck),
      syncV2: flag(env.VITE_LEON_FLAG_SYNC_V2, defaults.syncV2),
    },
    syncV2: { apiUrl, snapshotUrl: SNAPSHOT_URL },
  };
}

/** The app's config — read once at module load from Vite's build-time env. */
export const config: LeonConfig = loadConfig(import.meta.env as ConfigEnv);