/**
 * CMP-20 — the brand mark: leon's identity glyph.
 *
 * Rendered inline rather than as <img src="/logo.svg"> so it takes the theme
 * tokens (--lift / --accent / currentColor) instead of logo.svg's fixed hex,
 * which is why the file stays the desktop-icon and demo-doc asset while this
 * is the chrome glyph. The geometry mirrors public/logo.svg exactly — a
 * 64-unit box, a rounded plate, an accent ring and a face — so the two agree.
 *
 * It is decorative everywhere it sits (the wordmark beside it carries the
 * name), so it is aria-hidden and never focusable; the keyboard path belongs
 * to its hosts — the workspace-menu trigger and the templates filter.
 *
 * Motion: none of its own. The catalogue ranks this entry n/a — motion lives
 * in the UI hosts (row hover, popover reveal) and the mark rides those.
 */
type Props = {
  /** Rendered edge length in px. The glyph scales with the chrome it sits in. */
  size?: number;
};

export function BrandMark({ size = 18 }: Props) {
  return (
    <svg
      className="brand-mark"
      data-testid="brand-mark"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="14" fill="var(--lift)" />
      <circle cx="32" cy="32" r="17" fill="none" stroke="var(--accent)" strokeWidth="3" />
      <circle cx="26" cy="29" r="2.6" fill="currentColor" />
      <circle cx="38" cy="29" r="2.6" fill="currentColor" />
      <path
        d="M25 38 q7 6 14 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}