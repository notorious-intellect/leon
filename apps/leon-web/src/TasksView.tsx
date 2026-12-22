// TasksView.tsx — SCR-18: the full-canvas Tasks view. idea's Tasks screen:
// segments (Inbox · Today · Upcoming · All) plus a Logbook of completed
// tasks, rows grouped under their source document with a per-group ⋯ menu,
// a search field, a grouped/flat view-mode toggle and per-view sort options
// (snapshot order · title · source doc). Reached from the sidebar Tasks
// section's ⤢ button or ⌥⌘4; Escape or × closes it.
//
// The snapshot is read-only ground truth, so completing a task flips a
// local override map — the Logbook and every segment read the same map.
// Motion rides the house language: list enter/exit at 160 ms on the literal
// cubic-bezier(0.22, 1, 0.36, 1) (transform/opacity only), popovers reuse
// @keyframes wb-ctx-in, and prefers-reduced-motion kills both.

import { useMemo, useState } from "react";
import type { LeonTask } from "./App.tsx";

type Seg = "inbox" | "today" | "upcoming" | "all" | "logbook";
type Sort = "manual" | "title" | "source";

const SEGS: { id: Seg; label: string }[] = [
  { id: "inbox", label: "Inbox" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "all", label: "All" },
  { id: "logbook", label: "Logbook" },
];

const SORT_LABELS: Record<Sort, string> = {
  manual: "Snapshot order",
  title: "Title (A–Z)",
  source: "Source document",
};

const EMPTY: Record<Seg, string> = {
  inbox: "No tasks in your inbox — add one with “x” in any doc.",
  today: "Nothing due today.",
  upcoming: "Nothing upcoming.",
  all: "No tasks yet.",
  logbook: "No completed tasks yet.",
};

// Local calendar day — task dates ride the snapshot's taskInfo.date (may be
// absent; undated open tasks live in the Inbox).
function todayISO(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// "- [ ] **Label**" / "> - [x] Label" -> "Label": the wire markdown is a task
// list item, the view shows the task text, not the checkbox syntax.
export function taskLabel(md: string): string {
  return md
    .replace(/^[>\s]*-?\s*\[[ xX]\]\s*/, "")
    .replace(/\*\*/g, "")
    .trim();
}

export function TasksView({ tasks, onOpenDoc, onClose }: {
  tasks: LeonTask[];
  onOpenDoc: (docId: string) => void;
  onClose: () => void;
}) {
  const [seg, setSeg] = useState<Seg>("inbox");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("manual");
  const [grouped, setGrouped] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [gmenu, setGmenu] = useState<string | null>(null); // open group ⋯ key
  // Completion overrides: the snapshot never mutates, so checked rows flip
  // here and every segment (Logbook included) reads the same map.
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({});

  const isDone = (t: LeonTask) => doneMap[t.id] ?? t.taskInfo?.state === "done";
  const hasDate = (t: LeonTask) => typeof t.taskInfo?.date === "string" && t.taskInfo.date !== "";

  const today = todayISO();
  const shown = useMemo(() => {
    let list = tasks.filter((t) => {
      const done = isDone(t);
      if (seg === "logbook") return done;
      if (seg === "all") return true;
      if (done) return false;
      if (seg === "inbox") return !hasDate(t);
      if (seg === "today") return hasDate(t) && t.taskInfo?.date === today;
      return hasDate(t) && (t.taskInfo?.date ?? "") > today; // upcoming
    });
    const needle = q.trim().toLowerCase();
    if (needle !== "") list = list.filter((t) => taskLabel(t.markdown).toLowerCase().includes(needle));
    if (sort === "title") list = [...list].sort((a, b) => taskLabel(a.markdown).localeCompare(taskLabel(b.markdown)));
    if (sort === "source") list = [...list].sort((a, b) => (a.location?.title ?? "").localeCompare(b.location?.title ?? ""));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, seg, q, sort, doneMap, today]);

  // Groups key on the source document; a task without one lands in an
  // "Unassigned" group so nothing silently disappears from the list.
  const groups = useMemo(() => {
    const byDoc = new Map<string, LeonTask[]>();
    for (const t of shown) {
      const key = t.location?.documentId ?? "";
      const arr = byDoc.get(key);
      if (arr) arr.push(t); else byDoc.set(key, [t]);
    }
    return [...byDoc.entries()];
  }, [shown]);

  const docTitle = (key: string) =>
    shown.find((x) => (x.location?.documentId ?? "") === key)?.location?.title ?? "Unassigned";

  // One row: checkbox (completes), label button (opens the source doc),
  // due badge when dated, reference tag with the source doc's glyph + name.
  const row = (t: LeonTask) => {
    const done = isDone(t);
    const key = t.location?.documentId ?? "";
    return (
      <div className={"tasks-row" + (done ? " done" : "")} data-testid={"tasks-row-" + t.id} key={t.id}>
        <input
          type="checkbox"
          data-testid={"tasks-check-" + t.id}
          checked={done}
          aria-label={done ? "Mark not done" : "Mark done"}
          onChange={() => setDoneMap((m) => ({ ...m, [t.id]: !done }))}
        />
        <button
          className="tasks-label"
          data-testid={"tasks-label-" + t.id}
          onClick={() => { if (key !== "") onOpenDoc(key); }}
        >
          {taskLabel(t.markdown)}
        </button>
        {hasDate(t) && <span className="task-due">{t.taskInfo?.date}</span>}
        {t.location?.title ? (
          <span className="task-ref" data-testid={"tasks-ref-" + t.id}>{t.location.title}</span>
        ) : null}
      </div>
    );
  };

  // Remounting the list on segment/query/sort/mode change replays the enter
  // animation — one motion language, transform/opacity only.
  const listKey = seg + "|" + q + "|" + sort + "|" + String(grouped);

  return (
    <div className="tasks-view" data-testid="tasks-view">
      <div className="tasks-head">
        <strong>Tasks</strong>
        <div className="tasks-seg" role="tablist" aria-label="Task segments">
          {SEGS.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={seg === s.id}
              className={seg === s.id ? "on" : ""}
              data-testid={"tasks-seg-" + s.id}
              onClick={() => setSeg(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <input
          className="search"
          data-testid="tasks-search"
          placeholder="Search tasks…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          aria-label="Search tasks"
        />
        <button
          className="tasks-gmode"
          data-testid="tasks-gmode"
          aria-pressed={grouped}
          title="Toggle grouping by source document"
          onClick={() => setGrouped((g) => !g)}
        >
          {grouped ? "Grouped" : "Flat"}
        </button>
        <div className="tasks-more-wrap">
          <button
            data-testid="tasks-more"
            aria-expanded={moreOpen}
            title="View options"
            onClick={() => { setMoreOpen((o) => !o); setGmenu(null); }}
          >
            ⋯
          </button>
          {moreOpen && (
            <>
              <div className="tasks-pop-scrim" data-testid="tasks-pop-scrim" onPointerDown={() => setMoreOpen(false)} />
              <div className="tasks-more-pop" data-testid="tasks-more-pop" role="menu">
                {(Object.keys(SORT_LABELS) as Sort[]).map((k) => (
                  <button
                    key={k}
                    role="menuitemradio"
                    aria-checked={sort === k}
                    data-testid={"tasks-sort-" + k}
                    className={sort === k ? "on" : ""}
                    onClick={() => setSort(k)}
                  >
                    {SORT_LABELS[k]}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <button data-testid="tasks-close" title="Close Tasks view" onClick={onClose}>×</button>
      </div>

      {shown.length === 0 && (
        <p className="tasks-empty" data-testid="tasks-empty">
          {q.trim() !== "" ? `No tasks match “${q.trim()}”.` : EMPTY[seg]}
        </p>
      )}

      {shown.length > 0 && !grouped && (
        <div className="tasks-list" data-testid="tasks-list" key={listKey}>
          {shown.map(row)}
        </div>
      )}

      {shown.length > 0 && grouped && (
        <div className="tasks-list" data-testid="tasks-list" key={listKey}>
          {groups.map(([key, list]) => (
            <div className="tasks-group" key={key}>
              <div className="tasks-ghead">
                <button
                  className="tasks-gtitle"
                  data-testid={"tasks-gtitle-" + key}
                  onClick={() => { if (key !== "") onOpenDoc(key); }}
                >
                  {docTitle(key)}
                </button>
                <span className="tasks-gcount">{list.length}</span>
                <div className="tasks-gmenu-wrap">
                  <button
                    data-testid={"tasks-gmore-" + key}
                    aria-expanded={gmenu === key}
                    title="Group options"
                    onClick={() => setGmenu(gmenu === key ? null : key)}
                  >
                    ⋯
                  </button>
                  {gmenu === key && (
                    <>
                      <div className="tasks-pop-scrim" data-testid="tasks-pop-scrim" onPointerDown={() => setGmenu(null)} />
                      <div className="tasks-gmenu-pop" data-testid="tasks-gmenu-pop" role="menu">
                        <button
                          role="menuitem"
                          data-testid={"tasks-gopen-" + key}
                          onClick={() => { setGmenu(null); if (key !== "") onOpenDoc(key); }}
                        >
                          Open “{docTitle(key)}”
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
              {list.map(row)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
