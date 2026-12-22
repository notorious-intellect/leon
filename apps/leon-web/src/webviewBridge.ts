// webviewBridge.ts — FEAT-61 web-view bridge: the native shell ↔ JS runtime
// contract, tracked in one module instead of scattered inline json! literals.
//
// Shell → web (listen):  leon://open, leon://save, leon://menu
// Web → shell (emit):    leon://docs, leon://tab   (Window ▸ Documents ✓ rows)
// Command:               save_markdown
//
// The router ALSO rides a window CustomEvent (App.tsx) so probes and the
// journey can drive the menu bar without the Tauri shell — that half is
// ungated; everything here is inert in a plain browser.

/** The five bridge events. The strings are the contract: Rust emits/listens
 *  on exactly these literals (main.rs), the web side subscribes to these. */
export const BRIDGE_EVENTS = {
  open: "leon://open",
  save: "leon://save",
  menu: "leon://menu",
  docs: "leon://docs",
  tab: "leon://tab",
} as const;

/** The one command the webview can call into the shell. */
export const SAVE_COMMAND = "save_markdown";

/** The contract as data — rides the __leonBridge window hook so the probe
 *  and the journey can pin it without the native shell. */
export const BRIDGE_CONTRACT = Object.freeze({
  events: Object.values(BRIDGE_EVENTS),
  command: SAVE_COMMAND,
});

export interface OpenPayload { path: string; content: string }
export interface SavePayload { mode: string }
export interface MenuPayload { id: string }
export interface DocRow { id: string; title: string }
export interface TabPayload { id: string }

/** True inside the Tauri webview (the shell seeds __TAURI_INTERNALS__).
 *  typeof-guarded so the module is safe outside a browser (bun tests). */
export function isTauriShell(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export interface BridgeHandlers {
  onOpen(p: OpenPayload): void;
  onSave(p: SavePayload): void;
  onMenu(p: MenuPayload): void;
}

/** Wire the three shell → web listeners. Returns the unsubscribe. Caller
 *  gates on isTauriShell() — @tauri-apps/api needs the internals object. */
export async function attachBridge(h: BridgeHandlers): Promise<() => void> {
  const { listen } = await import("@tauri-apps/api/event");
  const u1 = await listen<OpenPayload>(BRIDGE_EVENTS.open, (e) => h.onOpen(e.payload));
  const u2 = await listen<SavePayload>(BRIDGE_EVENTS.save, (e) => h.onSave(e.payload));
  const u3 = await listen<MenuPayload>(BRIDGE_EVENTS.menu, (e) => h.onMenu(e.payload));
  return () => { u1(); u2(); u3(); };
}

/** The web app reports its tab list so the shell can rebuild the
 *  Window ▸ Documents ✓ rows. */
export async function emitTabList(rows: DocRow[]): Promise<void> {
  const { emit } = await import("@tauri-apps/api/event");
  await emit(BRIDGE_EVENTS.docs, rows);
}

/** A focus move re-checks the ✓ row in the shell's Documents menu. */
export async function emitFocusedTab(id: string): Promise<void> {
  const { emit } = await import("@tauri-apps/api/event");
  await emit(BRIDGE_EVENTS.tab, { id } satisfies TabPayload);
}

/** Save the serialized document through the shell's one command. */
export async function saveDocument(content: string): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke(SAVE_COMMAND, { content });
}