import { useEffect, useRef, useState } from "react";

/**
 * A compact filter: one button showing the current choice, opening a short list.
 * `multiple` lists checkboxes, otherwise radio buttons with an "all" choice. A long
 * list gets a search box, since the project list can run to hundreds. Closes on
 * Escape or a click outside, and is not a modal, so Plan's keys still work.
 */
export interface FilterOption {
  value: string;
  label: string;
  count: number;
}

export default function FilterMenu({ name, allLabel, options, selected, multiple = false, onChange }: {
  /** "Type", "Project": names the button and the list. */
  name: string;
  /** What no choice means: "all types". */
  allLabel: string;
  options: FilterOption[];
  selected: readonly string[];
  multiple?: boolean;
  onChange: (values: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  const summary = selected.length === 0 ? allLabel
    : selected.length === 1 ? labelOf(selected[0])
    : `${labelOf(selected[0])} +${selected.length - 1}`;
  const needle = q.trim().toLowerCase();
  const shown = needle ? options.filter((o) => o.label.toLowerCase().includes(needle)) : options;
  const toggle = (v: string) =>
    onChange(multiple ? (selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]) : [v]);
  const pickOne = (v: string) => { toggle(v); if (!multiple) setOpen(false); };

  return (
    <div className="filter-menu" ref={box}
         onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <button type="button" className={"filter-btn" + (selected.length ? " on" : "")}
              aria-label={`${name} filter: ${summary}`}
              aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="dim">{name}</span> {summary} <span className="caret" aria-hidden>▾</span>
      </button>
      {open && (
        <div className="filter-pop" role="group" aria-label={`Filter by ${name.toLowerCase()}`}>
          {options.length > 8 && (
            <input className="filter-search" autoFocus placeholder={`find a ${name.toLowerCase()}…`}
                   value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          <div className="filter-list">
            {!multiple && (
              <label className="filter-opt">
                <input type="radio" name={`f-${name}`} checked={selected.length === 0}
                       onChange={() => { onChange([]); setOpen(false); }} />
                <span>{allLabel}</span>
              </label>
            )}
            {shown.map((o) => (
              <label className="filter-opt" key={o.value || "__none__"}>
                <input type={multiple ? "checkbox" : "radio"} name={`f-${name}`}
                       checked={selected.includes(o.value)} onChange={() => pickOne(o.value)} />
                <span>{o.label}</span>
                <span className="dim count">{o.count}</span>
              </label>
            ))}
            {shown.length === 0 && <div className="dim small filter-opt">nothing matches</div>}
          </div>
          {multiple && selected.length > 0 && (
            <button type="button" className="filter-clear" onClick={() => onChange([])}>clear</button>
          )}
        </div>
      )}
    </div>
  );
}
