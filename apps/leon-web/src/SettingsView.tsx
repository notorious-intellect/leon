// SettingsView.tsx — SCR-13: the full-canvas Settings screen.
// idea's Settings window is a two-column surface: a left nav grouped under
// Space Settings / General Settings beneath the space avatar + Free badge
// and a Plus promo card, and a right content pane of grouped preference
// rows. Nine panes: Templates, Published Content, Stats, On-device Folders,
// Tags, Space Settings | Appearance & Sound, Language & Spelling, Advanced.
//
// Reached from the sidebar Settings button or ⌘,; Escape or × closes. The
// modal-era controls keep their testids (appearance-system|light|dark,
// spellcheck-on|off, spell-lang, measure-input, .meas-val, settings-close)
// so the journey's spell-check / dark-override / measure steps survive.
//
// The snapshot is read-only ground truth: Stats computes Documents / Blocks
// / Words / Characters / Reading Time from leon-live.json, Storage from the
// serialised doc payload; preference toggles without a global pipeline are
// local state, honestly labelled. Motion rides the house language: view +
// pane enter at 160/140 ms on the literal cubic-bezier(0.22, 1, 0.36, 1)
// (transform/opacity only), prefers-reduced-motion kills both.

import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ConnectionsPane } from "./ConnectionsPane.tsx";

const PANES: { id: string; label: string; group: "Space Settings" | "General Settings" }[] = [
  { id: "templates", label: "Templates", group: "Space Settings" },
  { id: "published", label: "Published Content", group: "Space Settings" },
  { id: "stats", label: "Stats", group: "Space Settings" },
  { id: "folders", label: "On-device Folders", group: "Space Settings" },
  { id: "tags", label: "Tags", group: "Space Settings" },
  { id: "space", label: "Space Settings", group: "Space Settings" },
  { id: "appearance", label: "Appearance & Sound", group: "General Settings" },
  { id: "language", label: "Language & Spelling", group: "General Settings" },
  { id: "advanced", label: "Advanced", group: "General Settings" },
  { id: "connections", label: "Connections", group: "General Settings" },
];

const ACCENTS = ["#e06c5a", "#e0a45a", "#8fbf5a", "#5abf8f", "#5a8fe0", "#9a5ae0"];

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <span className="set-rowlabel">{label}</span>
      <span className="set-rowctl">{children}</span>
    </div>
  );
}

function Toggle({ on, set, testid, label }: { on: boolean; set: (v: boolean) => void; testid: string; label: string }) {
  return (
    <button
      className={"set-toggle" + (on ? " on" : "")}
      data-testid={testid}
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => set(!on)}
    />
  );
}

export function textOf(b: unknown): string {
  if (typeof b === "string") return b;
  if (Array.isArray(b)) return b.map(textOf).join(" ");
  if (b && typeof b === "object") {
    const o = b as Record<string, unknown>;
    const own = typeof o["markdown"] === "string" ? o["markdown"] : typeof o["text"] === "string" ? o["text"] : "";
    return own + " " + (Array.isArray(o["content"]) ? o["content"].map(textOf).join(" ") : "");
  }
  return "";
}

export function SettingsView({ darkMode, setDarkMode, measure, setMeasure, spellcheck, setSpellcheck, spellLang, setSpellLang, docs, tabBar, setTabBar, onNewTemplate, onClose, spellcheckEnabled = true }: {
  darkMode: boolean | null;
  setDarkMode: (v: boolean | null) => void;
  measure: number;
  setMeasure: (v: number) => void;
  spellcheck: boolean;
  spellcheckEnabled?: boolean;
  setSpellcheck: (v: boolean) => void;
  spellLang: string;
  setSpellLang: (v: string) => void;
  docs: { id: string; title: string; blocks: unknown[]; plainTextContent?: string; blockCount?: number }[];
  tabBar: boolean;
  setTabBar: (v: boolean) => void;
  onNewTemplate: () => void;
  onClose: () => void;
}) {
  const [pane, setPane] = useState("templates");
  const [accent, setAccent] = useState(4);
  const [sound, setSound] = useState(true);
  const [haptics, setHaptics] = useState(true);
  const [applyDocStyle, setApplyDocStyle] = useState(false);
  const [reduceAnims, setReduceAnims] = useState(false);
  const [uiLang, setUiLang] = useState("en");
  const [useTags, setUseTags] = useState(true);
  const [strikeCompleted, setStrikeCompleted] = useState(true);
  const [dateLinks, setDateLinks] = useState(true);
  const [customSidebar, setCustomSidebar] = useState(false);
  const [startWeek, setStartWeek] = useState("sun");
  const [startOfDay, setStartOfDay] = useState("09:00");
  const [spaceName, setSpaceName] = useState("Notorious Intellect");

  // Stats — computed honestly from the snapshot: document count, child
  // blocks across every doc, words/characters over the markdown+text of
  // every block, reading time at 200 wpm, storage from the serialised
  // doc payload against a 1 GB ceiling.
  const stats = useMemo(() => {
    let blocks = 0;
    let words = 0;
    let chars = 0;
    for (const d of docs) {
      blocks += d.blockCount ?? d.blocks?.length ?? 0;
      const t = (d.plainTextContent ?? "").trim() || textOf(d.blocks).trim();
      if (t) { words += t.split(/\s+/).length; chars += t.length; }
    }
    const bytes = JSON.stringify(docs).length;
    const secs = Math.round((words / 200) * 60);
    return {
      blocks,
      words,
      chars,
      storage: `${(bytes / 1048576).toFixed(1)} MB / 1 GB`,
      reading: `${Math.floor(secs / 60)}m ${String(secs % 60).padStart(2, "0")}s`,
    };
  }, [docs]);

  const groups = ["Space Settings", "General Settings"] as const;

  return (
    <div className="set-view" data-testid="set-view">
      <aside className="set-nav">
        <div className="set-space">
          <span className="set-avatar" data-testid="set-avatar" aria-hidden>👤</span>
          <div className="set-spaceid">
            <strong>{spaceName}</strong>
            <span className="set-badge" data-testid="set-badge">Free</span>
          </div>
          <button className="set-promo" data-testid="set-promo" title="Upgrade to Plus">Plus</button>
        </div>
        {groups.map((g) => (
          <div className="set-gsection" key={g}>
            <div className="set-ghead">{g}</div>
            {PANES.filter((p) => p.group === g).map((p) => (
              <button
                key={p.id}
                className={"set-navitem" + (pane === p.id ? " on" : "")}
                data-testid={"set-nav-" + p.id}
                aria-current={pane === p.id}
                onClick={() => setPane(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
        ))}
        <button className="set-close" data-testid="settings-close" title="Close (Escape)" onClick={onClose}>×</button>
      </aside>

      <div className="set-pane" data-testid={"set-pane-" + pane} key={pane}>
        {pane === "templates" && (
          <>
            <Row label="Daily Note Template">
              <span className="set-value">None</span>
              <button className="set-pencil" data-testid="set-dailytemplate" title="Change daily note template">✎</button>
            </Row>
            <div className="set-actions">
              <button className="set-btn" data-testid="set-new-template" onClick={onNewTemplate}>New Template</button>
            </div>
            <div className="set-empty" data-testid="set-templates-empty">
              Your custom templates will be saved here. <a href="#learn-more" onClick={(e) => e.preventDefault()}>Learn more</a>
            </div>
          </>
        )}

        {pane === "published" && (
          <>
            <Row label="Analytics">
              <button className="set-btn" data-testid="set-analytics">View Analytics</button>
            </Row>
            <div className="set-empty" data-testid="set-published-empty">Nothing published yet.</div>
          </>
        )}

        {pane === "stats" && (
          <>
            <Row label="Storage Limit"><span className="set-value" data-testid="set-stat-storage">{stats.storage}</span></Row>
            <Row label="Documents"><span className="set-value" data-testid="set-stat-docs">{docs.length}</span></Row>
            <Row label="Blocks"><span className="set-value" data-testid="set-stat-blocks">{stats.blocks}</span></Row>
            <Row label="Words"><span className="set-value" data-testid="set-stat-words">{stats.words.toLocaleString("en-US")}</span></Row>
            <Row label="Characters"><span className="set-value" data-testid="set-stat-chars">{stats.chars.toLocaleString("en-US")}</span></Row>
            <Row label="Reading Time"><span className="set-value" data-testid="set-stat-reading">{stats.reading}</span></Row>
          </>
        )}

        {pane === "folders" && (
          <>
            <Row label="On-device folder"><span className="set-value">📁 /Users/tim/Repos · 2.2 MB</span></Row>
            <div className="set-actions">
              <button className="set-btn" data-testid="set-folder-add" title="Add an on-device folder">＋ Add folder</button>
            </div>
          </>
        )}

        {pane === "tags" && (
          <>
            <Row label="Use Tags"><Toggle on={useTags} set={setUseTags} testid="set-usetags" label="Use Tags" /></Row>
            <div className="set-ignorehead">Ignore List</div>
            <Row label="Ignore"><span className="set-value">Hex Color Value</span></Row>
            <Row label="Ignore"><span className="set-value">Numbers</span></Row>
            <div className="set-actions">
              <button className="set-btn" data-testid="set-rule-add">Add Custom Rule</button>
            </div>
          </>
        )}

        {pane === "space" && (
          <>
            <Row label="Space avatar">
              <span className="set-avatar set-avatar-big" aria-hidden>👤</span>
              <button className="set-pencil" data-testid="set-avatar-cam" title="Change avatar">📷</button>
            </Row>
            <Row label="Space Name">
              <input
                className="set-input"
                data-testid="set-space-name"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                aria-label="Space name"
              />
              <button className="set-pencil" data-testid="set-space-pencil" title="Rename space">✎</button>
            </Row>
          </>
        )}

        {pane === "appearance" && (
          <>
            <div className="set-ghead">Theme</div>
            <Row label="Appearance">
              <span className="set-seg">
                <button data-testid="appearance-system" className={darkMode === null ? "on" : ""} onClick={() => setDarkMode(null)}>System</button>
                <button data-testid="appearance-light" className={darkMode === false ? "on" : ""} onClick={() => setDarkMode(false)}>Light</button>
                <button data-testid="appearance-dark" className={darkMode === true ? "on" : ""} onClick={() => setDarkMode(true)}>Dark</button>
              </span>
            </Row>
            <Row label="Interface Accent Color">
              <span className="set-swatches">
                {ACCENTS.map((c, i) => (
                  <button
                    key={c}
                    className={"set-swatch" + (accent === i ? " on" : "")}
                    data-testid={"set-accent-" + i}
                    style={{ background: c }}
                    aria-label={"Accent " + c}
                    onClick={() => setAccent(i)}
                  />
                ))}
              </span>
            </Row>
            <Row label="Enable Sound"><Toggle on={sound} set={setSound} testid="set-sound" label="Enable Sound" /></Row>
            <Row label="Enable Haptics"><Toggle on={haptics} set={setHaptics} testid="set-haptics" label="Enable Haptics" /></Row>
            <Row label="Apply Document Style to the App"><Toggle on={applyDocStyle} set={setApplyDocStyle} testid="set-applystyle" label="Apply Document Style to the App" /></Row>
            <Row label="Reduce Animations"><Toggle on={reduceAnims} set={setReduceAnims} testid="set-reduceanim" label="Reduce Animations" /></Row>
            <Row label="Show Tab Bar"><Toggle on={tabBar} set={setTabBar} testid="set-tabbar" label="Show Tab Bar" /></Row>
            <div className="set-ghead">Measure</div>
            <Row label="Column width">
              <span className="set-row meas">
                <input
                  data-testid="measure-input"
                  type="range"
                  min={66}
                  max={86}
                  step={1}
                  value={measure}
                  onChange={(e) => setMeasure(Number(e.target.value))}
                  aria-label="Column width"
                />
                <span className="meas-val">{measure} ch</span>
              </span>
            </Row>
          </>
        )}

        {pane === "language" && (
          <>
            <Row label="Language">
              <select className="set-select" data-testid="set-uilang" value={uiLang} onChange={(e) => setUiLang(e.target.value)} aria-label="Interface language">
                <option value="en">English</option>
                <option value="de">Deutsch</option>
                <option value="fr">Français</option>
                <option value="es">Español</option>
                <option value="it">Italiano</option>
                <option value="pt">Português</option>
              </select>
            </Row>
            {spellcheckEnabled && (<>
            <div className="set-ghead">Spelling</div>
            <Row label="Spelling">
              <span className="set-seg">
                <button data-testid="spellcheck-on" className={spellcheck ? "on" : ""} onClick={() => setSpellcheck(true)}>On</button>
                <button data-testid="spellcheck-off" className={spellcheck ? "" : "on"} onClick={() => setSpellcheck(false)}>Off</button>
              </span>
            </Row>
            </>)}
            <Row label="Spell check language">
              <select className="set-select" data-testid="spell-lang" value={spellLang} onChange={(e) => setSpellLang(e.target.value)} aria-label="Spell check language">
                <option value="en">English</option>
                <option value="de">Deutsch</option>
                <option value="fr">Français</option>
                <option value="es">Español</option>
                <option value="it">Italiano</option>
                <option value="pt">Português</option>
              </select>
            </Row>
          </>
        )}

        {pane === "advanced" && (
          <>
            <Row label="Completed Tasks in Docs"><span className="set-value">Strikethrough</span><Toggle on={strikeCompleted} set={setStrikeCompleted} testid="set-strike" label="Completed Tasks in Docs" /></Row>
            <Row label="Date Links"><span className="set-value">Badge</span><Toggle on={dateLinks} set={setDateLinks} testid="set-datelinks" label="Date Links" /></Row>
            <Row label="Customize Left Sidebar"><Toggle on={customSidebar} set={setCustomSidebar} testid="set-sidebar" label="Customize Left Sidebar" /></Row>
            <Row label="Start Week On">
              <select className="set-select" data-testid="set-startweek" value={startWeek} onChange={(e) => setStartWeek(e.target.value)} aria-label="Start week on">
                <option value="sun">Sunday</option>
                <option value="mon">Monday</option>
              </select>
            </Row>
            <Row label="Default Start of Day Time">
              <input className="set-input" data-testid="set-startday" type="time" value={startOfDay} onChange={(e) => setStartOfDay(e.target.value)} aria-label="Default start of day time" />
            </Row>
            <Row label="Quick Entry"><span className="set-kbd"><kbd>^</kbd> <kbd>Space</kbd></span></Row>
            <div className="set-ghead">Editing</div>
            <div className="set-empty">Editing preferences follow the space defaults.</div>
          </>
        )}

        {pane === "connections" && <ConnectionsPane />}
      </div>
    </div>
  );
}
