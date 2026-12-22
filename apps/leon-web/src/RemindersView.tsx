// RemindersView.tsx — SCR-11: the full-canvas Reminders list.
// idea's Reminders screen: rows with clock glyphs + time badges grouped
// under date-group headers, an inline composer (creation and scheduling
// happen inline, not in a modal), and source-doc references for reminders
// tied to a doc. Reached from the sidebar Reminders section's ⤢ button or
// ⌥⌘5; Escape or × closes it.
//
// The snapshot is read-only ground truth: composed reminders live in a
// local list appended to the snapshot's, so the empty state stays honest
// while the row/group/time-badge paths remain exercisable. Motion rides
// the house language: list enter at 160 ms on the literal
// cubic-bezier(0.22, 1, 0.36, 1) (transform/opacity only, reusing
// @keyframes tasks-in from SCR-18), and prefers-reduced-motion kills it.

import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { newId } from "@leon/core";
import type { LeonReminder } from "./App.tsx";

function dayKey(iso: string | undefined): string {
  return (iso ?? "").slice(0, 10);
}

function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dateLabel(day: string): string {
  if (!day) return "Someday";
  const now = new Date();
  if (day === ymd(now)) return "Today";
  if (day === ymd(new Date(now.getTime() + 86400000))) return "Tomorrow";
  return new Date(day + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function RemindersView({ reminders, onOpenDoc, onClose }: {
  reminders: LeonReminder[];
  onOpenDoc: (docId: string) => void;
  onClose: () => void;
}) {
  const [extra, setExtra] = useState<LeonReminder[]>([]);
  const [text, setText] = useState("");
  const [time, setTime] = useState("");

  const all = useMemo(() => [...reminders, ...extra], [reminders, extra]);

  // Groups keyed by due date ("" = someday), earliest first, someday last.
  const groups = useMemo(() => {
    const map = new Map<string, LeonReminder[]>();
    for (const r of all) {
      const k = dayKey(r.due);
      const list = map.get(k) ?? [];
      list.push(r);
      map.set(k, list);
    }
    return [...map.entries()].sort(([a], [b]) => (a || "9999-99-99").localeCompare(b || "9999-99-99"));
  }, [all]);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = text.trim();
    if (!title) return;
    const day = ymd(new Date());
    setExtra((xs) => [...xs, { id: newId(), title, due: time ? `${day}T${time}` : day }]);
    setText("");
    setTime("");
  };

  return (
    <div className="rem-view" data-testid="rem-view">
      <div className="rem-head">
        <strong>Reminders</strong>
        <button className="rem-close" data-testid="rem-close" title="Close (Escape)" onClick={onClose}>×</button>
      </div>

      <form className="rem-compose" data-testid="rem-compose" onSubmit={add}>
        <input
          className="rem-compose-text"
          data-testid="rem-compose-text"
          placeholder="New reminder…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="New reminder"
        />
        <input
          className="rem-compose-time"
          data-testid="rem-compose-time"
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          aria-label="Time (optional)"
        />
        <button className="rem-compose-add" data-testid="rem-compose-add" type="submit">Add</button>
      </form>

      {groups.length === 0 ? (
        <div className="rem-empty" data-testid="rem-empty">No reminders yet — add one above.</div>
      ) : (
        <div className="rem-list" data-testid="rem-list">
          {groups.map(([day, list]) => (
            <div className="rem-group" key={day || "someday"}>
              <div className="rem-ghead" data-testid={"rem-group-" + (day || "someday")}>
                <span className="rem-gtitle">{dateLabel(day)}</span>
                <span className="rem-gcount">{list.length}</span>
              </div>
              {list.map((r) => {
                const label = r.title ?? r.text ?? r.id;
                const hhmm = (r.due ?? "").slice(11, 16);
                const docId = r.location?.documentId;
                const inner = (
                  <>
                    <span className="rem-clock" aria-hidden>⏰</span>
                    {hhmm ? <span className="rem-time" data-testid={"rem-time-" + r.id}>{hhmm}</span> : null}
                    <span className="rem-label">{label}</span>
                    {r.location?.title ? <span className="task-ref" data-testid={"rem-ref-" + r.id}>{r.location.title}</span> : null}
                  </>
                );
                return docId ? (
                  <button
                    key={r.id}
                    className="rem-row"
                    data-testid={"rem-row-" + r.id}
                    onClick={() => onOpenDoc(docId)}
                  >
                    {inner}
                  </button>
                ) : (
                  <div key={r.id} className="rem-row" data-testid={"rem-row-" + r.id}>
                    {inner}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
