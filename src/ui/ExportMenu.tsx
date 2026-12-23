import { useEffect, useRef, useState } from "react";
import { decisionsToMarkdown, projectsToMarkdown, registerToCsv, stamp, toJson } from "../domain/exporters";
import { serialize, type Store } from "../domain/store";
import { download } from "./download";

/**
 * Every download in one place, reachable from any tab. Each item says what the file
 * holds, since only the backup can be loaded back into the app.
 */
export default function ExportMenu({ store }: { store: Store }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  const day = stamp();
  const items: { name: string; what: string; get: () => void }[] = [
    { name: "Decision summary (.md)", what: "What was decided, for people",
      get: () => download(`decisions-${day}.md`, decisionsToMarkdown(store), "text/markdown") },
    { name: "Tickets by project (.md)", what: "Open tickets, grouped by project",
      get: () => download(`projects-${day}.md`, projectsToMarkdown(store), "text/markdown") },
    { name: "All tickets (.csv)", what: "Every ticket, for a spreadsheet",
      get: () => download(`tickets-${day}.csv`, registerToCsv(store), "text/csv") },
    { name: "All tickets (.json)", what: "Tickets, settings and decisions, to read; cannot be loaded back",
      get: () => download(`report-${day}.json`, toJson(store), "application/json") },
    { name: "Full backup (.json)", what: "The whole register with its history; loads back in",
      get: () => download(`register-${day}.json`, serialize(store), "application/json") },
  ];

  return (
    <div className="filter-menu export-menu" ref={box}
         onKeyDown={(e) => {
           // Plan opens the focused ticket on Enter; here Enter belongs to these buttons.
           if (e.key === "Enter") e.stopPropagation();
           if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
         }}>
      <button type="button" className="dim" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Export <span className="caret" aria-hidden>▾</span>
      </button>
      {open && (
        <div className="filter-pop export-pop" role="group" aria-label="Export">
          {items.map((x) => (
            <button type="button" key={x.name} className="export-item" onClick={() => { x.get(); setOpen(false); }}>
              <span>{x.name}</span>
              <span className="dim small">{x.what}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
