/**
 * FEAT-44 — document permissions. The idea app's PermissionsAPI governs who
 * may view or edit a document through a DocumentAccessRequest / Permission /
 * PermissionsResult triple. Leon is a single-user local vault: the vault
 * snapshot carries no contributor fields, so the principals are local — you,
 * and the collaborators you grant. The request/grant flow is still real: drop
 * your own grant and the document turns read-only, which is the state a
 * DocumentAccessRequest exists for.
 *
 * House modal pattern (ConflictPanel.tsx, ShareSheet.tsx): .modal-scrim +
 * .modal, conditional render, scrim / × / Escape all close it, focus lands on
 * the close button one frame after open so the keyboard path is Tab → role
 * pickers → request → Escape without stealing the pointerdown that opened it.
 *
 * Motion: the panel's 160 ms transform/opacity enter is chrome, copied from
 * the share sheet so every overlay in the app shares one motion language;
 * prefers-reduced-motion kills it (styles.css). Emil: one language, no spring.
 */
import { useEffect, useRef, useState } from "react";
import {
  ME,
  ROLE_LABEL,
  ROLES,
  validatePrincipal,
  type PermissionsResult,
  type RequestState,
  type Role,
} from "./permissions.ts";

interface Props {
  open: boolean;
  result: PermissionsResult;
  docTitle: string;
  onRole(principal: string, role: Role): void;
  onRemove(principal: string): void;
  onAdd(name: string): void;
  onRequest(): void;
  onResolveRequest(id: string, state: RequestState): void;
  onClose(): void;
}

export function PermissionsPanel({
  open,
  result,
  docTitle,
  onRole,
  onRemove,
  onAdd,
  onRequest,
  onResolveRequest,
  onClose,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);
  // A bad name is the panel's own error state — the parent never sees it, so
  // no grant is written and no store round-trip is wasted.
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => closeRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  if (!open) return null;

  const submit = (): void => {
    const bad = validatePrincipal(name);
    if (bad !== null) {
      setError(bad);
      return;
    }
    onAdd(name);
    setName("");
    setError(null);
  };

  return (
    <div
      className="modal-scrim perm-scrim"
      data-testid="perm-scrim"
      // Only a click on the scrim ITSELF closes; a picker's click bubbles up
      // here and closing on it would unmount the panel mid-edit.
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        className="modal perm-panel"
        data-testid="perm-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Document permissions"
      >
        <div className="perm-head">
          <h2>Document permissions</h2>
          <button ref={closeRef} data-testid="perm-close" onClick={onClose} aria-label="Close permissions">
            ✕
          </button>
        </div>
        <p className="perm-doc" data-testid="perm-doc" title={docTitle}>{docTitle}</p>

        {!result.canEdit && (
          <div className="perm-readonly" data-testid="perm-readonly">
            <span>This document is read-only for you.</span>
            {result.pending.length > 0 ? (
              <span className="perm-waiting" data-testid="perm-waiting">Access requested — waiting on an answer.</span>
            ) : (
              <button className="perm-pick" data-testid="perm-request" onClick={onRequest}>
                Request edit access
              </button>
            )}
          </div>
        )}

        <label className="perm-me" htmlFor="perm-role-me">
          <span className="perm-name">You</span>
          <select
            id="perm-role-me"
            className="perm-role"
            data-testid="perm-role-me"
            value={result.role}
            onChange={(e) => onRole(ME, e.currentTarget.value as Role)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>{ROLE_LABEL[r]}</option>
            ))}
          </select>
        </label>

        {result.collaborators.length > 0 ? (
          <div className="perm-list" data-testid="perm-list">
            {result.collaborators.map((c) => (
              <label className="perm-row" data-testid={"perm-row-" + c.principal} key={c.principal} htmlFor={"perm-role-" + c.principal}>
                <span className="perm-name" title={c.principal}>{c.principal}</span>
                <select
                  id={"perm-role-" + c.principal}
                  className="perm-role"
                  data-testid={"perm-role-" + c.principal}
                  value={c.role}
                  onChange={(e) => onRole(c.principal, e.currentTarget.value as Role)}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </select>
                <button
                  className="perm-remove"
                  data-testid={"perm-remove-" + c.principal}
                  onClick={() => onRemove(c.principal)}
                  aria-label={"Remove " + c.principal}
                >
                  Remove
                </button>
              </label>
            ))}
          </div>
        ) : (
          <p className="perm-empty" data-testid="perm-empty">Only you have access.</p>
        )}

        {result.requests.length > 0 && (
          <div className="perm-reqs" data-testid="perm-reqs">
            {result.requests.map((r) => (
              <div className="perm-req" data-testid={"perm-req-" + r.id} key={r.id}>
                <span className="perm-req-text">
                  {r.principal} asked for edit access
                  {r.state !== "pending" && " · " + r.state}
                </span>
                {r.state === "pending" && (
                  <>
                    <button className="perm-pick" data-testid={"perm-grant-" + r.id} onClick={() => onResolveRequest(r.id, "granted")}>
                      Grant
                    </button>
                    <button className="perm-pick" data-testid={"perm-deny-" + r.id} onClick={() => onResolveRequest(r.id, "denied")}>
                      Deny
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="perm-add">
          <input
            className="perm-input"
            data-testid="perm-add-name"
            placeholder="Add a collaborator"
            aria-label="Collaborator name"
            value={name}
            onChange={(e) => { setName(e.currentTarget.value); setError(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit(); } }}
          />
          <button className="perm-pick" data-testid="perm-add" onClick={submit}>
            Add
          </button>
        </div>
        {error !== null && (
          <p className="perm-error" data-testid="perm-error" role="alert">{error}</p>
        )}
      </div>
    </div>
  );
}