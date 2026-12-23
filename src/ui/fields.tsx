import { useEffect, useRef, useState } from "react";
import { CATEGORIES, type Category, isEstimate, matchProjects, PRIORITIES, type Priority, type ProjectId } from "../domain/schema";

/**
 * The four fields that decide whether a ticket is ready to schedule, as controls
 * shared by the ticket editor and the Fill out card. Each starts blank: an unset
 * field shows as unset, never as a default someone might mistake for a choice.
 */

export function PriorityField({ value, onChange, label = "Priority" }: {
  value: Priority | null; onChange: (v: Priority | null) => void; label?: string;
}) {
  return (
    <label>{label}
      <select value={value ?? ""} onChange={(e) => onChange((e.target.value || null) as Priority | null)}>
        <option value="">— not chosen —</option>
        {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
    </label>
  );
}

export function TypeField({ value, onChange, label = "Type" }: {
  value: Category | null; onChange: (v: Category | null) => void; label?: string;
}) {
  return (
    <label>{label}
      <select value={value ?? ""} onChange={(e) => onChange((e.target.value || null) as Category | null)}>
        <option value="">— not known yet —</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </label>
  );
}

/**
 * Effort in FTE-sprints (0.5, 1, 2.5), or blank. `live` writes on every valid keystroke (the
 * editor, which saves as a whole); otherwise it writes on Enter or on leaving the
 * field, so the Fill out card records one change rather than one per keystroke.
 */
export function EstimateField({ value, onChange, onValidityChange, live = false, label = "Estimate (FTE-sprints)" }: {
  value: number | null;
  onChange: (v: number | null) => void;
  onValidityChange?: (valid: boolean) => void;
  live?: boolean;
  label?: string;
}) {
  const [text, setText] = useState(value === null ? "" : String(value));
  const parse = (t: string): number | null | undefined => {
    if (t.trim() === "") return null;
    const n = Number(t);
    return isEstimate(n) ? n : undefined;              // undefined: not a valid estimate
  };
  const commit = () => {
    const n = parse(text);
    if (n === undefined) { setText(value === null ? "" : String(value)); onValidityChange?.(true); return; }
    if (n !== value) onChange(n);
  };
  const bad = parse(text) === undefined;
  return (
    <label>{label}
      <input type="number" min={0} step="any" inputMode="decimal" value={text} placeholder="—"
             title="One person for one sprint is 1. Half a sprint is 0.5; two people for a sprint is 2."
             aria-invalid={bad || undefined}
             onChange={(e) => {
               setText(e.target.value);
               const n = parse(e.target.value);
               onValidityChange?.(n !== undefined);
               if (live && n !== undefined) onChange(n);
             }}
             onBlur={live ? undefined : commit}
             onKeyDown={(e) => { if (!live && e.key === "Enter") { e.preventDefault(); commit(); } }} />
      {bad && <span className="small tag Decline">FTE-sprints, more than 0 (e.g. 0.5 or 2)</span>}
    </label>
  );
}

/**
 * A due date, or an explicit "no hard date". Neither is the same as not answered,
 * which is what an empty date with the box unticked means.
 */
export function DueField({ dueDate, noHardDate, onChange }: {
  dueDate: string | null; noHardDate: boolean;
  onChange: (v: { dueDate: string | null; noHardDate: boolean }) => void;
}) {
  return (
    <div className="due-field">
      <label>Due date
        <input type="date" value={dueDate ?? ""} disabled={noHardDate}
               onChange={(e) => onChange({ dueDate: e.target.value || null, noHardDate: false })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={noHardDate}
               onChange={(e) => onChange({ dueDate: e.target.checked ? null : dueDate, noHardDate: e.target.checked })} />
        no hard date
      </label>
    </div>
  );
}

/**
 * Attach projects from the controlled list: chips for what is attached, a typed
 * filter over the rest, and an explicit action to add a name the list lacks.
 *
 * The input FILTERS the list rather than inventing entries. The suggestions are
 * capped and scroll, and they are the only place suggestions render: chips are for
 * what is already attached. Shared by the editor and the Fill out card, so both
 * choose projects the same way.
 */
export function ProjectPicker({ selected, all, onAttach, onDetach, onAddProject }: {
  selected: readonly ProjectId[];
  all: readonly string[];
  onAttach: (p: ProjectId) => void;
  onDetach: (p: ProjectId) => void;
  onAddProject: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);          // -1: nothing picked yet
  const comboRef = useRef<HTMLDivElement>(null);

  const { shown, total, available } = matchProjects(query, selected, all);
  const capped = total > shown.length;
  const at = Math.min(highlight, shown.length - 1);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const attach = (p: ProjectId) => {
    if (!selected.includes(p)) onAttach(p);
    setQuery("");
    setHighlight(-1);
    setOpen(false);
  };

  /** Add to the controlled list and attach it here in one move. */
  const create = () => {
    const name = query.trim();
    if (!name) return;
    onAddProject(name);
    attach(name);
  };

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHighlight(Math.min(at + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight(Math.max(at - 1, 0)); }
    else if (e.key === "Enter") { if (open && shown[at]) { e.preventDefault(); attach(shown[at]); } }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); setOpen(false); } else setQuery(""); }
  };

  return (
    <div className="wide">
      <div className="flabel">Relevant projects</div>
      {selected.length > 0 && (
        <div className="chips">
          {selected.map((p) => (
            <button key={p} type="button" className="chip on" title="click to remove"
                    onClick={() => onDetach(p)}>{p} ✕</button>
          ))}
        </div>
      )}

      <div className="combo" ref={comboRef}>
        <input className="proj-filter" value={query}
               role="combobox" aria-label="Relevant projects"
               aria-expanded={open} aria-controls="project-options"
               aria-autocomplete="list" autoComplete="off"
               onChange={(e) => { setQuery(e.target.value); setOpen(true); setHighlight(-1); }}
               onFocus={() => setOpen(true)}
               onKeyDown={keys}
               placeholder={selected.length ? "Search projects to add…" : "Search projects…"} />

        {open && (
          <ul className="combo-list" id="project-options" role="listbox">
            {shown.map((p, i) => (
              <li key={p} role="option" aria-selected={i === at}
                  className={i === at ? "on" : undefined}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => attach(p)}>
                {p}
              </li>
            ))}
            {shown.length === 0 && <li className="dim">no match</li>}
          </ul>
        )}
      </div>

      {total === 0 ? (
        <div className="small dim">
          {query.trim() ? (
            <>
              No project matches “{query.trim()}”.{" "}
              <button type="button" className="mini" onClick={create}>
                add “{query.trim()}” to the list
              </button>
            </>
          ) : "Every project already attached"}
        </div>
      ) : (
        <div className="small dim">
          {capped
            ? `showing ${shown.length} of ${total} matches — keep typing to narrow`
            : `${total} project${total === 1 ? "" : "s"}${query.trim() ? "" : ` of ${available} available`}`}
        </div>
      )}
    </div>
  );
}

/**
 * Free text that writes once, when the field is left, rather than on every
 * keystroke: the Fill out card records each write in History.
 */
export function SummaryField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  return (
    <label className="wide">Summary
      <textarea rows={2} value={text} placeholder="What it is, and why it exists"
                onChange={(e) => setText(e.target.value)}
                onBlur={() => { if (text.trim() !== value) onChange(text.trim()); }} />
    </label>
  );
}
