import { useMemo, useState } from "react";
import { derive, type DerivedTicket } from "../domain/assess";
import { projectReach } from "../domain/pipeline";
import { compareSprints } from "../domain/releases";
import { CATEGORIES, externalLabel, externalLinks, isOpen, isUrgent, needsCustTicket, PRIORITIES, priorityLabel, priorityRank, STATES, type Ticket, ticketLabel } from "../domain/schema";
import ExternalLinks from "./ExternalLinks";
import { type Store } from "../domain/store";

type SortKey =
  | "score" | "id" | "name" | "state" | "priority" | "type" | "ageDays" | "daysToDue" | "sprint" | "projects";

export default function Register({ store, onEdit }: { store: Store; onEdit: (t: Ticket) => void }) {
  const [q, setQ] = useState("");
  const [stateFilter, setStateFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [noCust, setNoCust] = useState(false);
  const [sort, setSort] = useState<SortKey>("score");

  const rows = useMemo(() => {
    const needle = q.toLowerCase();
    const list: DerivedTicket[] = store.tickets
      .map((t) => derive(t, store.settings))
      .filter((t) => (stateFilter ? t.state === stateFilter : true))
      .filter((t) => (!priorityFilter ? true : priorityFilter === "__none__" ? t.priority === null : t.priority === priorityFilter))
      .filter((t) => {
        if (!categoryFilter) return true;
        // "unset" is a real answer here — those are the ones Fill out is asking about
        return categoryFilter === "__none__" ? t.type === null : t.type === categoryFilter;
      })
      .filter((t) => (!noCust ? true : isOpen(t) && needsCustTicket(t)))
      .filter((t) =>
        !needle ||
        [ticketLabel(t), t.name, t.summary, t.projects.join(" "), t.notes, t.stakeholders.join(" "), externalLinks(t.externalUrl).map(externalLabel).join(" ")]
          .join(" ").toLowerCase().includes(needle));
    const dir = sort === "score" ? -1 : 1;
    const dueRank = (t: DerivedTicket): [number, number] =>
      t.daysToDue !== null ? [0, t.daysToDue] : t.noHardDate ? [1, 0] : [2, 0];
    return list.sort((a, b) => {
      if (sort === "priority") return priorityRank(a.priority) - priorityRank(b.priority);
      if (sort === "projects") return projectReach(b) - projectReach(a) || a.id - b.id;
      if (sort === "daysToDue") {
        const [ra, da] = dueRank(a);
        const [rb, db] = dueRank(b);
        return ra - rb || da - db || a.id - b.id;
      }
      if (sort === "sprint") {
        if (a.sprint && b.sprint) return compareSprints(a.sprint, b.sprint);
        return a.sprint ? -1 : b.sprint ? 1 : a.id - b.id;
      }
      if (sort === "ageDays") {
        if (a.ageDays !== null && b.ageDays !== null) return a.ageDays - b.ageDays;
        return a.ageDays !== null ? -1 : b.ageDays !== null ? 1 : a.id - b.id;
      }
      if (sort === "type") {
        if (a.type && b.type) return a.type.localeCompare(b.type);
        return a.type ? -1 : b.type ? 1 : a.id - b.id;
      }
      const x = a[sort] as number | string;
      const y = b[sort] as number | string;
      if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
      return String(x).localeCompare(String(y)) * dir;
    });
  }, [store, q, stateFilter, priorityFilter, categoryFilter, noCust, sort]);

  const th = (key: SortKey, label: string) => (
    <th onClick={() => setSort(key)} className={sort === key ? "" : "dim"}>{label}</th>
  );

  const unset = store.tickets.filter((t) => t.type === null).length;
  // Closed work needs no ticket filed, so only open asks are counted.
  const needCount = store.tickets.filter((t) => isOpen(t) && needsCustTicket(t)).length;

  return (
    <div>
      <div className="toolbar">
        <input placeholder="filter name, summary, project, notes, stakeholder, ticket…" value={q}
               onChange={(e) => setQ(e.target.value)} style={{ minWidth: 300 }} />
        <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
          <option value="">all states</option>
          {STATES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
          <option value="">any priority</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
          <option value="__none__">not chosen</option>
        </select>
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="">any type</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          {unset > 0 && <option value="__none__">— not known ({unset}) —</option>}
        </select>
        <label className="check small">
          <input type="checkbox" checked={noCust} onChange={(e) => setNoCust(e.target.checked)} />
          needs a CUST ticket ({needCount})
        </label>
        <span className="dim small">{rows.length} of {store.tickets.length} · click a row to edit</span>
      </div>
      <table>
        <thead>
          <tr>
            {th("id", "Ticket")}
            {th("name", "Name")}
            {th("projects", "Projects")}
            {th("priority", "Priority")}
            {th("type", "Type")}
            {th("state", "State")}
            {th("sprint", "Ships in")}
            {th("daysToDue", "Due")}
            {th("ageDays", "Waited")}
            {th("score", "Score")}
            <th>Flags</th>
            <th>Link</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} className="clickable" onClick={() => onEdit(t)}>
              <td className={"mono" + (needsCustTicket(t) ? " dim" : "")}
                  title={needsCustTicket(t) ? "No Revel ticket yet — one still needs filing" : undefined}>{ticketLabel(t)}</td>
              <td>{t.name}</td>
              <td>{t.projects.map((p) => <span className="chip mini" key={p}>{p}</span>)}</td>
              <td className={isUrgent(t.priority) ? "tag Decline" : ""}>{priorityLabel(t.priority)}</td>
              <td className="dim">{t.type ?? "—"}</td>
              <td>{t.state}</td>
              <td>{t.sprint ?? "—"}</td>
              <td>{t.dueDate ? `${t.dueDate} (${t.daysToDue! < 0 ? `${-t.daysToDue!}d late` : `${t.daysToDue}d`})` : t.noHardDate ? "no hard date" : "—"}</td>
              <td>{t.waitedLabel}</td>
              <td className="mono">{t.score}</td>
              <td>{t.flags.map((f) => <span className="chip mini flag" key={f}>{f}</span>)}</td>
              <td onClick={(e) => e.stopPropagation()}>
                <ExternalLinks url={t.externalUrl} empty={<span className="dim">—</span>} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
