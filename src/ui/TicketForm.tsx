import { useState } from "react";
import { freezeNotice, hasShipped, isFrozen } from "../domain/releases";
import { isOpen, type ProjectId, type Sprint, type Ticket, ticketLabel } from "../domain/schema";
import { DueField, EstimateField, PriorityField, ProjectPicker, TypeField } from "./fields";

/**
 * The browser editor, in three tiers.
 *
 * CORE is asked for, every time, and includes the four fields that make a ticket
 * ready to schedule; each starts blank. OPTIONAL is one click away and never
 * required. BACKGROUND is set by the app and shown read-only, with no actions:
 * carry-overs are recorded by release close-out, not by hand.
 */

interface Props {
  initial: Omit<Ticket, "id">;
  editingId?: number;
  /** The ticket as stored now. Release and close act at once, so this, not `initial`, says where it is. */
  current?: Ticket;
  /** The controlled list, from the store — it is data now, not a compile-time const. */
  projects: readonly string[];
  sprints?: readonly Sprint[];
  onSave: (draft: Omit<Ticket, "id">, id?: number) => void;
  onAddProject: (name: string) => void;
  onCancel: () => void;
  onDelete?: (id: number) => void;
  onMove?: (id: number, sprint: string | null) => void;
  /** Close as already complete in `release` (null: in none). */
  onComplete?: (id: number, release: string | null) => void;
}

export default function TicketForm({
  initial, editingId, current, projects, sprints = [], onSave, onAddProject, onCancel, onDelete, onMove, onComplete,
}: Props) {
  const [d, setD] = useState<Omit<Ticket, "id">>({
    ...initial,
    projects: [...initial.projects],
    stakeholders: [...initial.stakeholders],
  });
  // Keep raw text while editing so spaces inside names (e.g. "Dana R.") aren't
  // stripped mid-keystroke; split and trim only on submit.
  const [stakeholdersText, setStakeholdersText] = useState(initial.stakeholders.join(", "));
  const [estimateValid, setEstimateValid] = useState(true);
  const set = <K extends keyof Omit<Ticket, "id">>(k: K, v: Omit<Ticket, "id">[K]) =>
    setD((cur) => ({ ...cur, [k]: v }));

  const attachProject = (p: ProjectId) =>
    setD((cur) => (cur.projects.includes(p) ? cur : { ...cur, projects: [...cur.projects, p] }));

  const detachProject = (p: ProjectId) =>
    setD((cur) => ({ ...cur, projects: cur.projects.filter((x) => x !== p) }));

  const submit = () => {
    const draft: Omit<Ticket, "id"> = {
      ...d,
      name: d.name.trim(),
      summary: d.summary.trim(),
      notes: d.notes.trim(),
      stakeholders: stakeholdersText.split(",").map((s) => s.trim()).filter(Boolean),
      externalUrl: d.externalUrl?.trim() || null,
      dueDate: d.dueDate || null,
    };
    if (!draft.name || !estimateValid) return;
    onSave(draft, editingId);
  };

  return (
    <div className="modal" role="dialog" aria-label={editingId ? "Edit ticket" : "New ticket"}>
      <div className="sheet">
        <div className="sheet-head">
          <h2>{editingId ? `Edit ${ticketLabel({ id: editingId, externalUrl: initial.externalUrl })}` : "New ticket"}</h2>
          <button className="dim" onClick={onCancel}>close ✕</button>
        </div>

        {current && <WhereItIs t={current} sprints={sprints} onMove={onMove} onComplete={onComplete} />}

        <div className="form">
          <label className="wide">Name
            <input autoFocus value={d.name} onChange={(e) => set("name", e.target.value)}
                   placeholder="Short title, one line" />
          </label>

          <label className="wide">Summary
            <textarea rows={3} value={d.summary} onChange={(e) => set("summary", e.target.value)}
                      placeholder="What it is, and why it exists" />
          </label>

          <ProjectPicker selected={d.projects} all={projects}
                         onAttach={attachProject} onDetach={detachProject} onAddProject={onAddProject} />

          <label className="wide">External ticket links
            <textarea rows={2} value={d.externalUrl ?? ""} onChange={(e) => set("externalUrl", e.target.value)}
                      placeholder="https://partner.atlassian.net/browse/PX-118 (one per line; the first is this ticket's own, more when they are the same issue)" />
          </label>

          <DueField dueDate={d.dueDate} noHardDate={d.noHardDate}
                    onChange={(v) => setD((cur) => ({ ...cur, ...v }))} />

          <EstimateField live label="Effort (FTE-sprints)" value={d.estimate}
                         onChange={(v) => set("estimate", v)} onValidityChange={setEstimateValid} />

          <PriorityField value={d.priority} onChange={(v) => set("priority", v)} />

          <TypeField value={d.type} onChange={(v) => set("type", v)} />
        </div>

        <details className="tier">
          <summary>Optional fields <span className="dim small">stakeholders, notes — never required</span></summary>
          <div className="form">
            <label>Stakeholders (comma separated)
              <input value={stakeholdersText}
                     onChange={(e) => setStakeholdersText(e.target.value)}
                     placeholder="Dana R., Sam T." />
            </label>

            <label className="wide">Notes
              <textarea rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)}
                        placeholder="Context you will otherwise forget" />
            </label>
          </div>
        </details>

        <details className="tier">
          <summary>Background metadata <span className="dim small">set by the app</span></summary>
          <dl className="meta">
            <dt>State</dt><dd>{current?.state ?? d.state}</dd>
            <dt>Ships in</dt><dd>{(current ? current.sprint : d.sprint) ?? "not scheduled"}</dd>
            <dt>Planned</dt><dd>{(current ? current.planned : d.planned) ?? "—"}</dd>
            <dt>Opened</dt><dd>{d.opened ?? "—"}</dd>
            <dt>Last touched</dt><dd>{(current ? current.lastTouched : d.lastTouched) ?? "—"}</dd>
            <dt>Closed</dt><dd>{(current ? current.closed : d.closed) ?? "—"}</dd>
            <dt>Carried over</dt>
            <dd>{d.carryovers} time{d.carryovers === 1 ? "" : "s"}</dd>
          </dl>
        </details>

        <div className="sheet-foot">
          {editingId && onDelete && (
            <button className="danger" onClick={() => onDelete(editingId)}>Delete ticket</button>
          )}
          <div className="spacer" />
          <button onClick={onCancel}>Cancel</button>
          <button className="pick" onClick={submit} disabled={!d.name.trim() || !estimateValid}>Save ticket</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Where the ticket is, with the moves that act at once rather than on Save: these
 * are decisions, recorded in History and the decision log, not edits to the draft.
 * Only planned work (new or committed) can be moved between releases here; set-aside
 * work comes back through Fill out, and closed work through History. Any open
 * ticket can be closed as already complete, in the release chosen beside it: its
 * own by default, or another, such as one it was finished in while deferred.
 */
function WhereItIs({ t, sprints, onMove, onComplete }: {
  t: Ticket;
  sprints: readonly Sprint[];
  onMove?: (id: number, sprint: string | null) => void;
  /** Close as already complete in `release` (null: in none). */
  onComplete?: (id: number, release: string | null) => void;
}) {
  // Follows "Ships in" until a release to close in is chosen ("" is no release).
  const [picked, setDoneIn] = useState<string | null>(null);
  const doneIn = picked ?? t.sprint ?? "";
  const [notice, setNotice] = useState<string | null>(null);
  const move = (name: string | null) => {
    setNotice(freezeNotice(sprints.find((sp) => sp.name === name)));
    onMove?.(t.id, name);
  };
  if (!isOpen(t)) {
    return (
      <div className="status-row small">
        <span className="chip mini">{t.state === "Done" ? "done" : "won't do"}</span>
        <span className="dim">
          {t.closed ? `closed ${t.closed}` : "closed"}{t.sprint ? ` · in ${t.sprint}` : ""} · revert from History to reopen
        </span>
      </div>
    );
  }
  const plannable = t.state === "New" || t.state === "Committed";
  const tag = (sp: Sprint) => (hasShipped(sp) ? " (shipped)" : isFrozen(sp) ? " (frozen)" : "");
  return (
    <div className="status-row small">
      {plannable && onMove ? (
        <label className="dim">Ships in{" "}
          <select aria-label="Ships in" value={t.sprint ?? ""} onChange={(e) => move(e.target.value || null)}>
            <option value="">not scheduled</option>
            {sprints.map((sp) => <option key={sp.name} value={sp.name}>{sp.name}{tag(sp)}</option>)}
          </select>
        </label>
      ) : (
        <span className="chip mini">{t.state.toLowerCase()}</span>
      )}
      {onComplete && (
        <span className="complete-in">
          <button className="mini" onClick={() => onComplete(t.id, doneIn || null)}>already complete</button>
          <label className="dim">in{" "}
            <select aria-label="Complete in" value={doneIn} onChange={(e) => setDoneIn(e.target.value)}>
              <option value="">no release</option>
              {sprints.map((sp) => <option key={sp.name} value={sp.name}>{sp.name}{tag(sp)}</option>)}
            </select>
          </label>
        </span>
      )}
      <span className="dim">acts at once, and can be reverted from History</span>
      {notice && <span role="status">{notice}</span>}
    </div>
  );
}
