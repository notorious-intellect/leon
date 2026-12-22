// windowModel.ts — FEAT-60 window interface base: the window-chrome contract
// over the leon shell. Leon re-implements only the web chrome — the title
// bar is the window's chrome: traffic lights, the live document title, and
// window-level back / forward navigation. Pure derivation, no DOM.

/** The app title shown when the active document has no title (empty state). */
export const WINDOW_TITLE_FALLBACK = "LEON — idea-compatible editor";

/** The window title follows the active document: "<title> — LEON". A
 *  missing or blank title falls back to the app title — the derivation
 *  never throws and never renders an empty title bar. */
export function deriveWindowTitle(title: string | null | undefined): string {
  const t = title?.trim();
  if (!t) return WINDOW_TITLE_FALLBACK;
  return `${t} — LEON`;
}