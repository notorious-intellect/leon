// CalendarView.tsx — SCR-02: the full-canvas calendar view.
//
// idea's Calendar screen: a month grid of dated entries with navigation
// arrows plus filterable upcoming day cards — a checkbox filter group
// (Daily Notes / Tasks / Events), a "Show Previous Days" toggle, and day
// cards carrying inline Add Task / Create Daily Note actions; today's card
// is highlighted while future days are dimmed. Reached from the sidebar
// Calendar section's ↗ button or ⌥⌘6; Escape or × closes it.
//
// Data layers: daily notes come from the snapshot's daysDates, tasks from
// taskInfo.date (snapshot tasks carry none in the fixture — composed tasks
// live in a local list appended to the snapshot's, the RemindersView
// precedent), and events from reminder dues plus seeded Apple/Google/
// Outlook stand-ins (F-calendar-sync — the .cal-sync/.cal-chip classes it
// cited were dead CSS until this view revived them). Motion rides the
// house language: the grid and the card list enter at 160ms on the literal
// cubic-bezier(0.22, 1, 0.36, 1) reusing @keyframes tasks-in (cards stagger
// 16ms each, the keyed remount replays it), chips fade in at 140ms, and
// prefers-reduced-motion kills all of it.

import { useMemo, useState } from "react";
import { newId } from "@leon/core";
import type { LeonTask } from "./App.tsx";

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const normDay = (s: string) => s.replace(/\./g, "-");
function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T12:00:00");
  d.setDate(d.getDate() + n);
  return ymd(d);
}

const NOW = new Date();
const TODAY = ymd(NOW);

// Seeded synced-event stand-ins, relative to today so the probe and journey
// always see them: F-calendar-sync's Apple/Google/Outlook sources.
const SEED_EVENTS: { day: string; label: string; cal: string }[] = [
  { day: TODAY, label: "Team sync", cal: "Google" },
  { day: addDays(TODAY, 1), label: "Design review", cal: "Apple" },
  { day: addDays(TODAY, 2), label: "1:1 with Sam", cal: "Outlook" },
  { day: addDays(TODAY, 4), label: "Sprint planning", cal: "Google" },
];

interface CalChip { label: string; kind: "daily" | "task" | "event" }

export function CalendarView({ days, tasks, reminders, onPickDay, onClose }: {
  days: string[];
  tasks: LeonTask[];
  reminders: { due?: string; title?: string; text?: string }[];
  /** Open (or create) the day's daily note — the single consume seam. */
  onPickDay: (iso: string) => void;
  onClose: () => void;
}) {
  const [month, setMonth] = useState(() => new Date(NOW.getFullYear(), NOW.getMonth(), 1));
  const [filters, setFilters] = useState({ daily: true, tasks: true, events: true });
  const [showPrev, setShowPrev] = useState(false);
  const [compose, setCompose] = useState<string | null>(null);
  const [composeText, setComposeText] = useState("");
  const [extra, setExtra] = useState<LeonTask[]>([]);

  const dailySet = useMemo(() => new Set(days.map(normDay)), [days]);

  const taskMap = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of [...tasks, ...extra]) {
      const d = t.taskInfo?.date?.slice(0, 10);
      if (!d) continue;
      const label = (t.markdown ?? "").replace(/^\s*-\s*\[[ xX]\]\s*/, "").trim() || "Task";
      const list = m.get(d);
      if (list) list.push(label);
      else m.set(d, [label]);
    }
    return m;
  }, [tasks, extra]);

  const eventMap = useMemo(() => {
    const m = new Map<string, string[]>();
    const push = (day: string, label: string) => {
      const list = m.get(day);
      if (list) list.push(label);
      else m.set(day, [label]);
    };
    for (const e of SEED_EVENTS) push(e.day, `${e.label} · ${e.cal}`);
    for (const r of reminders) {
      const d = r.due?.slice(0, 10);
      if (d) push(d, r.title ?? r.text ?? "Event");
    }
    return m;
  }, [reminders]);

  const chipsFor = (iso: string): CalChip[] => {
    const out: CalChip[] = [];
    if (filters.daily && dailySet.has(iso)) out.push({ label: "Daily note", kind: "daily" });
    if (filters.tasks) for (const t of taskMap.get(iso) ?? []) out.push({ label: t, kind: "task" });
    if (filters.events) for (const e of eventMap.get(iso) ?? []) out.push({ label: e, kind: "event" });
    return out;
  };

  // --- month grid ------------------------------------------------------------
  const y = month.getFullYear();
  const m = month.getMonth();
  const lead = new Date(y, m, 1).getDay();
  const nDays = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: nDays }, (_, i) => i + 1),
  ];
  const cellIso = (d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const monthKey = y + "-" + m;
  const monthLabel = month.toLocaleString(undefined, { month: "long", year: "numeric" });

  // --- upcoming day cards: today → +13; Show Previous Days prepends −14…−1 ---
  const cardDays = useMemo(() => {
    const up: string[] = [];
    for (let i = 0; i < 14; i++) up.push(addDays(TODAY, i));
    if (!showPrev) return up;
    const prev: string[] = [];
    for (let i = 14; i >= 1; i--) prev.push(addDays(TODAY, -i));
    return [...prev, ...up];
  }, [showPrev]);

  const addTask = (iso: string) => {
    const title = composeText.trim();
    if (!title) return;
    setExtra((xs) => [...xs, { id: newId(), markdown: "- [ ] " + title, taskInfo: { state: "todo", date: iso } }]);
    setCompose(null);
    setComposeText("");
  };

  const toggleFilter = (k: "daily" | "tasks" | "events") => setFilters((f) => ({ ...f, [k]: !f[k] }));
  const noneOn = !filters.daily && !filters.tasks && !filters.events;

  return (
    <div className="cal-view" data-testid="cal-view">
      <div className="cal-head">
        <h2>Calendar</h2>
        <span className="cal-sync" data-testid="cal-sync" aria-label="Connected calendars">
          {["Apple", "Google", "Outlook"].map((c) => <span key={c} className="cal-chip">{c}</span>)}
        </span>
        <button className="cal-close" data-testid="cal-close" title="Close Calendar view" onClick={onClose}>×</button>
      </div>

      <div className="cal-month">
        <button className="cal-nav" data-testid="cal-prev" title="Previous month" onClick={() => setMonth(new Date(y, m - 1, 1))}>‹</button>
        <span className="cal-month-label" data-testid="cal-month">{monthLabel}</span>
        <button className="cal-nav" data-testid="cal-next" title="Next month" onClick={() => setMonth(new Date(y, m + 1, 1))}>›</button>
      </div>

      {/* keyed remount: the month swap replays the house tasks-in enter */}
      <div className="cal-grid-full" key={monthKey} data-testid="cal-grid">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <span key={i} className="cal-dow">{d}</span>)}
        {cells.map((d, i) => d === null ? <span key={"e" + i} /> : (
          <button
            key={d}
            className={"cal-cell" + (cellIso(d) === TODAY ? " today" : "")}
            data-testid={"cal-cell-" + cellIso(d)}
            onClick={() => onPickDay(cellIso(d))}
          >
            <span className="cal-num">{d}</span>
            {chipsFor(cellIso(d)).slice(0, 2).map((c, j) => (
              <span key={j} className={"cal-chip mini " + c.kind}>{c.label}</span>
            ))}
          </button>
        ))}
      </div>

      <div className="cal-bar">
        <span className="cal-filters" data-testid="cal-filters" role="group" aria-label="Calendar layers">
          {([["daily", "Daily Notes"], ["tasks", "Tasks"], ["events", "Events"]] as const).map(([k, label]) => (
            <label key={k} className="cal-filter">
              <input type="checkbox" data-testid={"cal-filter-" + k} checked={filters[k]} onChange={() => toggleFilter(k)} />
              {label}
            </label>
          ))}
        </span>
        <button className="cal-previous" data-testid="cal-previous" aria-pressed={showPrev} onClick={() => setShowPrev((v) => !v)}>
          {showPrev ? "Hide Previous Days" : "Show Previous Days"}
        </button>
      </div>

      {noneOn ? (
        <p className="cal-empty" data-testid="cal-empty">No layers shown — turn on a filter to see days.</p>
      ) : (
        // keyed remount on the previous-days toggle replays the card stagger
        <div className="cal-cards" data-testid="cal-cards" key={showPrev ? "p" : "u"}>
          {cardDays.map((iso, i) => {
            const chips = chipsFor(iso);
            const isToday = iso === TODAY;
            const isFuture = iso > TODAY;
            const label = new Date(iso + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
            return (
              <div
                key={iso}
                className={"cal-card" + (isToday ? " today" : isFuture ? " future" : " past")}
                data-testid={"cal-card-" + iso}
                style={{ animationDelay: `${i * 16}ms` }}
              >
                <button className="cal-badge" data-testid={"cal-badge-" + iso} onClick={() => onPickDay(iso)}>
                  <span className="cal-badge-date">{label}</span>
                  {isToday && <span className="cal-badge-today">Today</span>}
                </button>
                <span className="cal-cardchips">
                  {chips.map((c, j) => <span key={j} className={"cal-chip " + c.kind}>{c.label}</span>)}
                </span>
                <span className="cal-actions">
                  <button className="cal-add" data-testid={"cal-add-" + iso} onClick={() => { setCompose(compose === iso ? null : iso); setComposeText(""); }}>
                    Add Task
                  </button>
                  <button className="cal-dn" data-testid={"cal-dn-" + iso} onClick={() => onPickDay(iso)}>
                    Create Daily Note
                  </button>
                </span>
                {compose === iso && (
                  <span className="cal-addrow">
                    <input
                      className="cal-addinput"
                      data-testid={"cal-addinput-" + iso}
                      value={composeText}
                      onChange={(e) => setComposeText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") { e.preventDefault(); addTask(iso); }
                        if (e.key === "Escape") setCompose(null);
                      }}
                      placeholder="Task title, Enter to add"
                      autoFocus
                    />
                    <button className="cal-addok" data-testid={"cal-addok-" + iso} onClick={() => addTask(iso)}>Add</button>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}