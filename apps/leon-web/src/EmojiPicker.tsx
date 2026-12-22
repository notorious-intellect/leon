import { useState, type CSSProperties } from "react";
import { EMOJI, searchEmoji } from "./emoji-data.ts";

// CMP-63 — the two emoji popover surfaces. Both are rendered through a
// portal into document.body (fixed positioning, no transform-ancestor
// surprises) and both swap a `:query` token for the picked emoji via the
// editor's own insert path — neither knows about blocks.

export interface PopAnchor {
  left: number;
  top: number;
  below: boolean;
}

const popStyle = (a: PopAnchor): CSSProperties => ({
  left: a.left,
  top: a.top,
  ...(a.below ? {} : { transform: "translateY(-100%)" }),
});

/** `:code:` autocomplete dropdown: shown while the editor holds a real
 *  `:query` token. Click swaps the token for the emoji; the browse footer
 *  opens the full grid. Instant swap — the catalog's motion field says no
 *  spring, no matched geometry. */
export function EmojiSuggest({
  query,
  anchor,
  onPick,
  onBrowse,
}: {
  query: string;
  anchor: PopAnchor;
  onPick: (char: string) => void;
  onBrowse: () => void;
}) {
  const matches = searchEmoji(query, 6);
  return (
    <div
      className="emoji-pop emoji-suggest"
      data-testid="emoji-suggest"
      style={popStyle(anchor)}
      role="listbox"
      aria-label="Emoji suggestions"
    >
      {matches.map((m) => (
        <button
          key={m.code}
          type="button"
          data-testid={"emoji-sug-" + m.code}
          title={":" + m.code + ":"}
          onClick={() => onPick(m.char)}
        >
          <span className="emoji-char">{m.char}</span>
          <span className="emoji-code">:{m.code}:</span>
        </button>
      ))}
      {matches.length === 0 && (
        <p className="emoji-empty" data-testid="emoji-empty">
          no emoji match “:{query}:”
        </p>
      )}
      <button
        type="button"
        className="emoji-browse"
        data-testid="emoji-browse"
        onClick={onBrowse}
      >
        <span className="emoji-char">🔍</span>
        <span>browse all…</span>
      </button>
    </div>
  );
}

/** Browse grid: the 8-column emoji popover with name search. Picking (or
 *  Escape) closes it; the search input autofocuses so the keyboard path
 *  works without touching the editor. */
export function EmojiGrid({
  anchor,
  onPick,
  onClose,
}: {
  anchor: PopAnchor;
  onPick: (char: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const matches = needle ? searchEmoji(needle, EMOJI.length) : EMOJI;
  return (
    <div
      className="emoji-pop emoji-grid-pop"
      data-testid="emoji-picker"
      style={popStyle(anchor)}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <input
        className="emoji-search"
        data-testid="emoji-search"
        placeholder="Search emoji…"
        value={q}
        autoFocus
        onChange={(e) => setQ(e.target.value)}
      />
      {matches.length === 0 ? (
        <p className="emoji-empty" data-testid="emoji-grid-empty">
          no emoji match “{q.trim()}”
        </p>
      ) : (
        <div className="emoji-grid" data-testid="emoji-grid">
          {matches.map((m) => (
            <button
              key={m.code}
              type="button"
              className="emoji-cell"
              data-testid={"emoji-" + m.code}
              title={":" + m.code + ":"}
              onClick={() => onPick(m.char)}
            >
              {m.char}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}