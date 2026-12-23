---
name: LEON
description: The Composed Page — a fireside reading room for your vault. Dark-first Ember Night; idea's spirit, a new soul.
colors:
  primary: "#e8a33d"
  primary-deep: "#b45309"
  paper: "#1c1611"
  paper-light: "#f7f2e9"
  side: "#14100c"
  side-light: "#ece4d6"
  lift: "#2a2118"
  lift-light: "#ffffff"
  ink: "#f0e7d8"
  ink-light: "#2a2118"
  line: "#38291b"
  line-light: "#d8c9b2"
  meta: "#b29a78"
  meta-light: "#8d7a60"
  callout: "rgba(232, 163, 61, .16)"
  callout-light: "rgba(180, 83, 9, .12)"
typography:
  display:
    fontFamily: "Fraunces, Georgia, serif"
    fontSize: "32px"
    fontWeight: 700
    lineHeight: 1.15
  body:
    fontFamily: "Source Serif 4, Georgia, serif"
  label:
    fontFamily: "IBM Plex Mono, ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "11px"
    letterSpacing: ".08em"
  theme:
    # idea's per-document theme fonts, applied through the Style inspector —
    # vendored graphics, never restyled (The Multiply Rule).
    fontFamily: "System, System-Rounded, System-Serif, System-Mono"
  math:
    fontFamily: "STIX Two Math, Cambria Math, Georgia, serif"
spacing:
  row: "7px 9px"
  bar: "10px 12px"
  header: "14px 16px"
  gap: "8px"
components:
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    padding: "4px 10px"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.side}"
    width: "100%"
  nav-row:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    padding: "7px 9px"
  nav-row-active:
    backgroundColor: "{colors.lift}"
    textColor: "{colors.ink}"
  edit-bar:
    position: "fixed, bottom 18px, canvas-centred"
    backgroundColor: "{colors.side}"
    borderColor: "1px {colors.line}"
  gallery-card:
    borderColor: "1px {colors.line}"
    accentRim: "3px surface-contrasting styling token"
    radius: "0"
  outline-nav:
    backgroundColor: "transparent"
    indent: "9px + 14px per level"
    tickColor: "{colors.meta}"
    radius: "0"
  attachments-nav:
    backgroundColor: "transparent"
    glyphColor: "{colors.meta}"
    groupLabelColor: "{colors.meta}"
    radius: "0"
  insert-tab:
    groupLabelColor: "{colors.meta}"
    groupLabelSize: "11px"
    itemHoverBorder: "1px {colors.line}"
    radius: "0"
  sidebar-section:
    labelColor: "{colors.meta}"
    collapseDuration: "180ms"
    collapseCurve: "var(--ease)"
    radius: "0"
---

# Design System: LEON

## Overview
**Creative North Star: "The Composed Page"**

A fireside reading room: espresso grounds, candle-bone type, amber signal. Your
document is set like a printed page — locked measure, pressed type, one rationed
ink. The app is a galley: rails, hairlines, letterspaced mono section caps, and
rows that press in under the finger. Nothing glows; everything is ruled.

LEON is a new app in the idea tradition — its spirit, a new soul. The
3-pane structure and its journeys survive, the vendored idea graphics (covers,
washi tape, block icons, backdrop photographs) survive, light + dark duality
survives, and the performance budgets survive (1000 blocks < 250ms). The chrome
is unmistakably LEON: an Impeccable direction roll produced four bold worlds
(Phosphor, Marker Noir, Aurora, Ember Night); the user chose Ember Night and
ordered the mock's glow removed — "looks like ai slop." The de-glow is the
system's founding act: depth is hairlines and press shadows only.

Anti-references: AI slop (gradient text, glow, purple), loud + ugly, over-
complicated. The bone-and-terracotta direction read as "too Claude" and was
replaced by researched cool-warm duality; density is carried by tracking and
case, never by shrinking type below the floor.

**Key Characteristics:**
- Dark-first token layer: `:root` is the dark default; `:root.light` flips every token to cream. Appearance toggles from Settings ▸ Appearance.
- No glow, ever: depth is 1px hairlines, stacked press shadows, and tonal layering.
- Zero border-radius anywhere; form language is printed marks (squares, ticks, ink-stamp chips).
- One signal hue: amber. Everything else is espresso and bone.
- The 11px legibility floor governs every interactive and content-bearing string.
- The sheet's measure is a user setting (66–86ch, persisted as `leon.measure`), honored by every document and capped so the canvas gutter always survives.
- idea backdrop photographs are blends, not fights: `background-blend-mode: multiply` lets the sheet's ink win.
- The caret-holding block wears a rationed amber wash via its own `.editing` class — the signal follows the focus, and the row's class never relies on `:has()` (its invalidation lags React commits).

## Colors
A two-temperature palette: espresso grounds beneath candle-bone type, with one
amber signal rationed to meaning. Light mode is warm cream paper with deep
amber — the same doctrine, hotter light.

### Primary
- **Ember Amber** (#e8a33d): the only signal hue — active nav rails, checkbox fills and ticks, the calendar's today chip, focus borders, hover borders on ghost buttons, primary buttons. In light mode it deepens to **Deep Amber** (#b45309) for contrast on cream.
- **Callout Wash** (rgba(232, 163, 61, .16) dark / rgba(180, 83, 9, .12) light): the amber tint behind callout plates — a wash, never a fill.

### Neutral
- **Espresso Paper** (#1c1611): the document canvas. **Side Espresso** (#14100c): the sidebar, the darkest ground. **Lift** (#2a2118): hover and active rows — the only "elevation" a row gets.
- **Candle-Bone Ink** (#f0e7d8): all type. **Hairline** (#38291b): every 1px rule and border.
- **Meta** (#b29a78): secondary labels, counters, placeholders, section caps. Darkened to #8d7a60 in light mode.
- Light grounds: **Cream Paper** (#f7f2e9) canvas, **Warm Side** (#ece4d6) sidebar, pure **Lift-White** (#fff) hover rows, **Ink-Espresso** (#2a2118) type, **Sand Hairline** (#d8c9b2) rules.

### Named Rules
**The One Ink Rule.** Amber means signal and nothing else — if a surface uses amber decoratively, it is wrong. Secondary information is Meta; structure is Hairline; ground is Paper.

**The Multiply Rule.** idea backdrops are photographs. A styled sheet blends its own scheme colour into the photo (`background-blend-mode: multiply` on `#editor.styled`) so the document's ink always wins; the backdrop is never restyled to match.

**The Focus Wash Rule.** The focused block wears a 7% amber wash and nothing else — the edit bar, not the block, carries the actions. The wash rides the row's own `.editing` class: `:has()` invalidation lags React commits, so a `:has(.edit)` ancestor rule paints stale. idea answers the periwinkle with Ember's materials; the signal is meaning, not hue.

## Typography

## Type scale

| Step | Size |
| --- | --- |
| Label | 11px |
| Small | 12px |
| UI | 12.5px |
| UI | 13px |
| UI | 13.5px |
| Small | 14px |
| Body | 16px |
| Display | 32px |

**Display / Body / Label-Mono Fonts:** Fraunces (display), Source Serif 4 (body), IBM Plex Mono (app + labels). Fraunces is a warm optical serif — pressed, letterpress-set, never shiny. Plex Mono carries the galley's apparatus: letterspaced uppercase caps, tabular-nums counters. Source Serif 4 sets the reading column.

### Hierarchy
- **Display** (Fraunces, 32px, 700, line-height 1.15, `text-shadow: var(--press)`): document titles and the brand mark. Pressed, not elevated.
- **Small** (Source Serif 4, 12px, 400): meta rows, chips.
- **Small** (Source Serif 4, 14px, 400): secondary text.
- **Body** (Source Serif 4, 16px, 400): document prose, the reading column.
- **Body** (Source Serif 4): the document prose, set inside the measure.
- **Label** (IBM Plex Mono, 11px, letter-spacing .08em–.14em, uppercase): section caps (vault, collections, panels), counters, chips, find-bar labels.
- **UI text** (Source Serif 4 / inherit, 12.5–13.5px): nav rows, buttons, inputs.
Allowed font-size steps (the type ramp): font-size: 11px; font-size: 12px; font-size: 12.5px; font-size: 13px; font-size: 13.5px; font-size: 14px; font-size: 16px; font-size: 32px.

| Step | Size | Use |
| --- | --- | --- |
| Label | 11px | Mono caps, counters |
| Small | 12px | Meta, chips |
| UI | 12.5px | Nav rows, buttons |
| UI | 13px | Nav rows, buttons |
| UI | 13.5px | Nav rows, buttons |
| Small | 14px | Secondary text |
| Body | 16px | Document prose |
| Display | 32px | Document titles |

### Named Rules
**The 11px Floor Rule.** Nothing interactive or content-bearing renders below 11px — the floor holds even in footers and dense panels. Density comes from tracking and case, not from shrinking type. (Sup/sub, sr-only and code contexts exempt.)

```css
/* Type ramp: every font-size literal in the stylesheet is one of these steps. */
:root {
  --text-label: 11px;
  --text-small: 12px;
  --text-ui: 12.5px;
  --text-ui: 13px;
  --text-ui: 13.5px;
  --text-small: 14px;
  --text-body: 16px;
  --text-display: 32px;
}
```

**Type ramp:** 11px / 12px / 12.5px / 13px / 13.5px / 14px / 16px / 32px

## Layout
Three panes on one grid: sidebar **244px** (feature gate P6: 232–288px, sticky,
full-height; user-draggable 200–420px via its pane splitter, double-click
resets) · fluid canvas · inspector **260px**. The canvas is full-bleed
Espresso Paper ruled with a 26px tick grid at 4% amber — graph paper for a
fireside.

The Composed Page: the sheet's column is `min(max(600px, calc(var(--measure) * 1ch + 48px)), calc(100% - 64px))` —
the measure dial (66–86ch) drives width, the cap guarantees the 40px canvas
gutter (P8) at any setting, and the column stays inside the 600–860px centred
band (P7). The margin apparatus (rails, detents) is an overlay, never a column.

The sidebar is header / scrolling nav / **pinned opaque tools bar**: the nav
region scrolls (`flex: 1; min-height: 0`) and the footer bar sits on a lifted
`color-mix(in srgb, var(--side) 90%, var(--ink))` ground with a 22% ink seam —
the list ends at the bar, it never hides behind it. Its buttons stack
full-width in one uniform column; a footer is a stack, never a wrapping row.

Spacing rhythm: nav rows 7px 9px · bars and panel rows 10px 12px · sidebar
header 14px 16px · control gaps 8px. Below 760px the grid collapses to one
column: the inspector hides, the sidebar un-sticks and stacks above the canvas.

## Elevation & Depth
No shadows that blur. Depth is **hairlines, stacked press shadows, and tonal
layering** (Side < Paper < Lift).

**Shadow Vocabulary:**
- `--press: 0 1px 0 rgba(0, 0, 0, .5)` — letterpress under Display type (light mode: 1px white .7).
- Row stack `0 1px 0 var(--line), 0 2px 0 var(--rowsh)` — an active nav row pressed *into* the sidebar; `--rowsh` is rgba(0,0,0,.35) dark / rgba(42,33,24,.06) light.
- Footer seam `border-top: 1px solid color-mix(in srgb, var(--ink) 22%, var(--side))` — the only "bar" elevation in the system.

### Named Rules
**The No-Glow Rule.** No blur shadows, no light halos, no `0 0 Npx` anything. If a surface does not read as pressed, ruled, or lifted-by-tone, it does not read at all. The direction mock's `box-shadow: 0 0 10px var(--glow)` was removed at build time — it was the AI-slop tell.

## Shapes
- **Zero border-radius, everywhere** — buttons, inputs, cards, chips, popovers, swatches.
- 1px Hairline borders are the default containment; nothing floats on a shadow.
- The 2px accent left rail marks an active nav row; the accent top rail marks an active tab. Both are printed marks, not decorations.
- Form language is print-shop: square checkboxes with printed ticks, ink-stamp status chips, hairline-ruled calendars, edge-hairlined swatches.

## Components
**Buttons (ghost).** Hairline-bordered, transparent-ground squares. Hover turns the border Ember Amber; the fill stays out. `4px 10px` padding, 13px text.
**Button (primary).** Amber ground, espresso text, semibold, full width — reserved for the one confirm in a popover (Publish ▸ Done).
**Nav rows.** Baseline-aligned text rows with a leading document glyph; hover lifts to Lift; active adds the 2px amber left rail, the Lift ground, semibold, and the pressed row stack.
**Tab strip.** A continuous Side-coloured band; the active tab is Paper-ground with an amber top rail and semibold label; every tab carries a ✕ close.
**Inputs / search.** Square, hairline, Paper-ground; focus turns the border amber. Placeholders sit at Meta (search) or 62% ink mix (all other inputs).
**Find bar.** A floating Lift panel above the canvas: Find / match-count (tabular-nums, bold) / Replace / Replace all / ✕, with an 8px control gap.
**Calendar (mini).** A 7-column `minmax(0, 1fr)` grid contained by the 244px rail — days shrink, they never overflow; today is an amber chip.
**Callout.** 2px amber left rail over the Callout Wash, set narrow (~58ch) — a margin note, not a banner.
**Checkbox.** Square hairline box; checked fills amber with an espresso tick (`--chk` ground-matched).
**Style swatches.** Square hairline-edged chips — the edge hairline is what makes solid swatches visible on dark grounds. Toggle rows use `accent-color: var(--accent)`.
**Popovers (Publish, Assistant).** Absolute Lift-ground panels with hairline borders, h3 mono caps, full-width primary confirm.
**Tools footer bar.** Pinned, opaque, lifted ground with the ink seam — the sidebar's fixed chrome layer; buttons stack full-width in one uniform column.
**Pane splitters.** A 6px hit zone at each pane boundary. At rest a 26px ink tick (30% ink) is pinned to the viewport centre — `position: sticky` at `50vh`, so it survives the app's scroll model — and warms to accent 60% on hover/drag. Widths clamp 200–420px; double-click resets.
**Galley margin.** A 64px annotation rail inside the editor, left of the column: block-count (`ann-count`) and word-count chips, 11px mono, no-wrap, `pointer-events: none`. Hidden in Present mode — the margin is apparatus, not content.
**Edit bar.** A floating Lift-panel bar, canvas-centred (`fixed`, centred through `--side-w`, 18px off the bottom): text blocks get Aa/H1–H3/B/I/list; page blocks get a Page|Card toggle plus Move; every other block type gets Move ↑/↓. Any block click raises it — the trigger is ungated by type — and after a Move the bar follows the moved block. Entrance is the system's one easing (0.15s).
**Gallery card.** A collection card: hairline frame plus a 3px surface-aware accent rim — the styling side that contrasts the surface (paper token on dark, ink token on light; hashed six-hue fallback for unstyled docs). Zero radius, typography preview, select on click, open on double-click; selection is a 2px amber outline at offset −2px.

**Outline navigation.** The sidebar's Outline section lists the open document's headings, tasks and subpages — idea parks the same list in the sidebar under a four-tab switcher. Rows are the nav-row template: hover lift, and the focused block's row wears `.on` (lift + inset amber edge), so list and editor never disagree about what is focused. Indentation is 9px + 14px per level (heading level plus `indentationLevel`); task rows wear a `--meta` checkbox glyph; labels are plain-text (inline markdown stripped) and ellipsis-truncated. A click scrolls the editor to the block and carries the edit state with it.

**Collection search.** The collection header carries a filter field that reuses the sidebar's `.search` idiom at 150px — idea's Drive header keeps a search control in the same position. Filtering is by title across table, gallery and kanban alike, and the no-match state names the query in Meta ink instead of an empty grid. The only new surface is the width override; the field inherits the search field's typography and hairline.

**Attachments navigation.** The sidebar's Attachments section indexes the open document's attachment-family blocks — images, files and videos under MEDIA, smart links and embeds under LINKS — mirroring the index idea keeps behind the sidebar switcher's paperclip tab. Rows are the nav-row template and jump to their block, so the index and the editor never disagree about what is focused; group labels are 11px Meta uppercase and labels truncate. The only new surfaces are the glyph, the group labels and the empty state.

**Insert tab.** The right panel's Insert tab is the palette: nine groups — SUGGESTED, RICH BLOCKS, COLLECTIONS, NESTED CONTENT, COMPONENTS, SEPARATORS, MEDIA, LISTS, TEXT STYLES — under a search field, every item keyed `insert-<key>`. idea's four groups survive; LEON adds COMPONENTS for the exclusive types (each wearing a ✦ badge) and keeps Gallery/Kanban in the sidebar, so the COLLECTIONS group carries a note instead of duplicates. Group labels are the `.info-sep` idiom — 11px Meta uppercase — and items are nav-row buttons. The same items ride the slash menu, which `\` or `/` opens anywhere in the document; an insert always lands after the focused block, because the palette is an insertion surface, not a list of destinations.

**Sidebar sections.** Each sidebar section collapses. The header keeps the nav-row idiom plus a chevron that rotates −90° when shut, and the body collapses through `grid-template-rows` 1fr→0fr over 180ms on the system curve — the row never jumps and the state persists per section (`leon.sec.<id>`). Collapse is the rail's one piece of motion; hover stays a nav-row lift and nothing else in the sidebar animates.

## Do's and Don'ts

### Do:
- **Do** keep dark the default surface; flip light only through the `:root.light` token block — never per-component.
- **Do** ration amber to signal (The One Ink Rule); structure is hairline, secondary is Meta.
- **Do** hold the 11px floor on every interactive and content-bearing string; earn density with tracking and case.
- **Do** drive the sheet's width from `--measure` through the capped formula, so P7's band and P8's gutter survive every dial setting.
- **Do** keep the vendored idea graphics and the feature gates — the divergence is chrome, not catalogue.
- **Do** blend idea photograph backdrops (`multiply`), never restyle them.
- **Do** let the focused block wear its wash via the row's own class — `:has()` invalidation lags React commits.
- **Do** rim gallery cards with the styling side that contrasts the surface — dark reads paper, light reads ink.
- **Do** keep outline labels plain-text and indent by level — nesting is the signal; no second hue.

### Don't:
- **Don't** add glow, blur shadows, or halos — depth is hairlines and press (The No-Glow Rule).
- **Don't** use gradient text; idea's highlight hues render as solids.
- **Don't** round a corner. Zero radius is the form language.
- **Don't** let the sheet eat the canvas — the column cap is invariant, whatever the measure says.
- **Don't** put the margin apparatus in the column flow; rails and detents are overlays.
- **Don't** signal with a second hue, or with weight alone where a rail will do.
- **Don't** gate the edit bar by block type — every block click raises it; Move covers the non-text types.
