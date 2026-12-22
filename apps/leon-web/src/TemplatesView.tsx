// SCR-19 — templates gallery: a full-canvas view replacing the doc canvas.
// Cards carry a title, a derived preview (section headings joined, else the
// first body line) and a category tag; the filter narrows the grid and a
// no-match query shows the empty state. Consuming a card creates the
// document through App's createFromTemplate; "New template" hands off to
// Settings ▸ Templates, whose pane already defaults to templates.
//
// Motion (the catalog's motion gap → feature): cards stagger in on the
// house tasks-in curve (160 ms, literal cubic-bezier, 24 ms per card — a
// small group only); hover lifts and :active presses ride the same literal
// curve; filtering remounts the grid (key={q}) so the stagger replays on
// every filter change. Reduced motion kills the animation and transitions.
import { useState } from "react";
import { BrandMark } from "./BrandMark.tsx";

const TEMPLATES: { name: string; title: string; category: string; markdown: string }[] = [
  {
    name: "Gratitude Journal",
    title: "Gratitude Journal",
    category: "Personal",
    markdown: "# Gratitude\n\n- Today I am grateful for\n",
  },
  {
    name: "Weekly Review",
    title: "Weekly Review",
    category: "Planning",
    markdown: "# Weekly Review\n\n## Wins\n\n- \n\n## Open loops\n\n- [ ] \n\n## Next week\n\n- \n",
  },
  {
    name: "Meeting Notes",
    title: "Meeting Notes",
    category: "Meetings",
    markdown: "# Meeting Notes\n\n**Attendees:** \n\n## Decisions\n\n- \n\n## Actions\n\n- [ ] \n",
  },
];

/** Preview copy: section headings joined, else the first body line, else a
 *  neutral starter phrase — a skeleton template previews as its outline. */
function previewOf(md: string): string {
  const heads = md.match(/^#{2,6}\s+(.+)$/gm)?.map((h) => h.replace(/^#{2,6}\s+/, "")) ?? [];
  if (heads.length > 0) return heads.join(" · ");
  const line = md
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"))
    .at(0) ?? "";
  return line.replace(/\*\*/g, "").slice(0, 90) || "Start from a blank structure.";
}

export function TemplatesView({ onCreate, onManage, onClose }: {
  onCreate: (title: string, markdown: string) => void;
  onManage: () => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const shown = needle === ""
    ? TEMPLATES
    : TEMPLATES.filter((t) => (t.title + " " + t.category + " " + t.markdown).toLowerCase().includes(needle));

  return (
    <section className="tpl-view" data-testid="tpl-view">
      <header className="tpl-head">
        <h2>Templates</h2>
        <span className="tpl-sub">Start a document from a recurring structure.</span>
        <button className="tpl-close" data-testid="tpl-close" title="Close templates" onClick={onClose}>✕</button>
      </header>
      <input
        className="tpl-filter"
        data-testid="tpl-filter"
        type="text"
        placeholder="Filter templates…"
        aria-label="Filter templates"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {shown.length === 0 ? (
        <p className="tpl-empty" data-testid="tpl-empty">
          {/* CMP-20 — the empty state carries the mark. .tpl-empty is already
              a centred flex row with a gap, so it aligns with no new rules. */}
          <BrandMark size={16} />
          No templates match “{q.trim()}”.
          <button className="tpl-clear" data-testid="tpl-clear" onClick={() => setQ("")}>Clear filter</button>
        </p>
      ) : (
        // key={q} remounts the grid on every filter change so the card
        // stagger replays — the filter-change motion the audit called a gap.
        <div className="tpl-grid" key={q} data-testid="tpl-grid">
          {shown.map((t, i) => (
            <button
              key={t.name}
              className="tpl-card"
              data-testid={"tpl-card-" + t.name.replace(/\s/g, "-")}
              style={{ animationDelay: `${i * 24}ms` }}
              onClick={() => onCreate(t.title, t.markdown)}
            >
              <span className="tpl-title">{t.title}</span>
              <span className="tpl-tag" data-testid={"tpl-tag-" + t.name.replace(/\s/g, "-")}>{t.category}</span>
              <span className="tpl-preview" data-testid={"tpl-preview-" + t.name.replace(/\s/g, "-")}>{previewOf(t.markdown)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="tpl-foot">
        <span>Custom templates live in Settings ▸ Templates.</span>
        <button className="tpl-new" data-testid="tpl-new" onClick={onManage}>New template</button>
      </div>
    </section>
  );
}