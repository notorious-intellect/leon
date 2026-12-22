// ConnectionsPane.tsx — FEAT-59: the Connections & API-key management pane.
//
// The tenth Settings pane (SettingsView mounts it behind set-nav-connections /
// set-pane-connections). It is self-contained: it owns the key list in React
// state seeded from localStorage at mount (the pane container carries
// key={pane}, so a switch always re-reads storage), persists every mutation
// back through connections.ts, and renders the add/edit form, the masked key
// list, the empty state and the error state. The form reuses the Settings
// .set-* vocabulary; the list, empty and error states carry .conn-* rules.
//
// The secret is never shown in full: the resting list renders maskKey (a dot
// run keeping the last four characters) and the form field is type="password".
// The keyboard path is real — every control is a native input/button, Tab
// reaches them in order, and the add form submits on Enter.

import { useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  addConnection,
  connKindLabel,
  CONN_KINDS,
  loadConnections,
  maskKey,
  revokeConnection,
  saveConnections,
  updateConnection,
  validateConnection,
} from "./connections.ts";
import type { ConnKind, Connection } from "./connections.ts";

export function ConnectionsPane() {
  const [conns, setConns] = useState<Connection[]>(() => loadConnections());
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ConnKind>("mcp");
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  function commit(next: Connection[]) {
    setConns(next);
    saveConnections(next);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const err = validateConnection({ name, key });
    if (err !== null) {
      setError(err);
      return;
    }
    setError(null);
    if (editingId !== null) {
      commit(updateConnection(conns, editingId, { name, kind, key }));
      setEditingId(null);
    } else {
      commit(addConnection(conns, { name, kind, key }));
    }
    setName("");
    setKey("");
    setKind("mcp");
  }

  function startEdit(c: Connection) {
    setEditingId(c.id);
    setName(c.name);
    setKind(c.kind);
    setKey(c.key);
    setError(null);
    requestAnimationFrame(() => nameRef.current?.focus());
  }

  function cancelEdit() {
    setEditingId(null);
    setName("");
    setKey("");
    setKind("mcp");
    setError(null);
  }

  function revoke(c: Connection) {
    commit(revokeConnection(conns, c.id));
    if (editingId === c.id) cancelEdit();
  }

  return (
    <>
      <div className="set-ghead">Connections &amp; API Keys</div>
      <form onSubmit={submit}>
        <div className="set-row">
          <span className="set-rowlabel">Name</span>
          <span className="set-rowctl">
            <input
              ref={nameRef}
              className="set-input"
              data-testid="conn-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label="Connection name"
              placeholder="Production MCP"
            />
          </span>
        </div>
        <div className="set-row">
          <span className="set-rowlabel">Type</span>
          <span className="set-rowctl">
            <select
              className="set-select"
              data-testid="conn-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as ConnKind)}
              aria-label="Connection type"
            >
              {CONN_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </span>
        </div>
        <div className="set-row">
          <span className="set-rowlabel">API key</span>
          <span className="set-rowctl">
            <input
              className="set-input"
              data-testid="conn-key"
              type="password"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              aria-label="API key"
              placeholder="sk-…"
            />
          </span>
        </div>
        <div className="conn-actions">
          <button className="set-btn" type="submit" data-testid="conn-add">
            {editingId !== null ? "Save" : "Add connection"}
          </button>
          {editingId !== null && (
            <button className="set-btn" type="button" data-testid="conn-cancel" onClick={cancelEdit}>
              Cancel
            </button>
          )}
        </div>
      </form>
      {error !== null && (
        <p className="conn-error" data-testid="conn-error" role="alert">
          {error}
        </p>
      )}
      <div className="set-ghead">Saved keys</div>
      {conns.length === 0 ? (
        <div className="conn-empty" data-testid="conn-empty">
          No connections yet. Add an MCP server, REST API or assistant key above.
        </div>
      ) : (
        <ul className="conn-list">
          {conns.map((c) => (
            <li key={c.id} className="conn-row" data-testid={"conn-row-" + c.id}>
              <span className="conn-rowname">
                <span className="conn-rowtitle">{c.name}</span>
                <span className="conn-rowkind">{connKindLabel(c.kind)}</span>
              </span>
              <span className="conn-rowkey" data-testid={"conn-mask-" + c.id}>
                {maskKey(c.key)}
              </span>
              <span className="conn-rowbtns">
                <button className="set-btn" type="button" data-testid={"conn-edit-" + c.id} onClick={() => startEdit(c)}>
                  Edit
                </button>
                <button className="set-btn" type="button" data-testid={"conn-revoke-" + c.id} onClick={() => revoke(c)}>
                  Revoke
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}