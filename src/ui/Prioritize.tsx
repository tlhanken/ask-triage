import { useEffect, useState, type DragEvent } from "react";
import { derive } from "../domain/assess";
import { type PrioritizeView, ROUGH_SORTS, type RoughSort } from "../domain/pipeline";
import { rankedQueue, roomFor } from "../domain/prioritize";
import ExternalLinks from "./ExternalLinks";
import { type DecisionAction, estimateLabel, formatUnits, isUrgent, priorityLabel, type Ticket, ticketLabel } from "../domain/schema";
import { type Store } from "../domain/store";
import { ignoreShortcut } from "./keys";
import { defaultRevisit } from "../domain/decisions";

/**
 * Prioritize: rank ready work by hand before it is scheduled.
 *
 * Two lists. Unranked work comes in a rough order (biggest first by default) so the
 * large efforts get looked at first. Ranked work is the human call: drag to reorder,
 * or use the buttons and keys. A line marks where the open releases run out of room,
 * so the top of the ranking is what to schedule. Unranked work just stays here.
 * A type filter (Plan's) narrows both lists; the ranking stays one order across every type.
 */

interface Props {
  store: Store;
  view: PrioritizeView;
  sort: RoughSort;
  onSort: (s: RoughSort) => void;
  focusId: number | null;
  onEdit: (t: Ticket) => void;
  /** Put a ticket at `position` in the whole ranking (0 = top); ranks it if it was not. */
  onRank: (id: number, position: number) => void;
  onUnrank: (id: number) => void;
  onDecide: (id: number, action: DecisionAction, reason: string, revisit: string | null) => void;
  onComplete: (id: number) => void;
}

export default function Prioritize({ store, view, sort, onSort, focusId, onEdit, onRank, onUnrank, onDecide, onComplete }: Props) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [overAt, setOverAt] = useState<number | null>(null);
  const all = rankedQueue(store);
  const { ranked, unranked } = view;
  // Room is shared by every type, so the line is drawn over the whole ranking.
  const room = roomFor(store, all);
  const focus = [...ranked.map((x) => x.ticket), ...unranked].find((t) => t.id === focusId) ?? null;
  const shownAt = focus ? ranked.findIndex((x) => x.ticket.id === focus.id) : -1;
  const posOf = (id: number) => all.findIndex((t) => t.id === id);
  // Under a type filter, up and down mean past the next ticket shown, not a hidden one.
  const up = (i: number) => onRank(ranked[i].ticket.id, ranked[i - 1].position);
  const down = (i: number) => onRank(ranked[i].ticket.id, ranked[i + 1].position);

  // Keyboard ranking for the highlighted ticket. j / k (Plan) move the highlight.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignoreShortcut(e) || !focus) return;
      const k = e.key.toLowerCase();
      if (k === "r" && shownAt < 0) { onRank(focus.id, all.length); e.preventDefault(); }
      else if (k === "t" && posOf(focus.id) !== 0) { onRank(focus.id, 0); e.preventDefault(); }
      else if (k === "u" && shownAt >= 0) { onUnrank(focus.id); e.preventDefault(); }
      else if (e.key === "[" && shownAt > 0) { up(shownAt); e.preventDefault(); }
      else if (e.key === "]" && shownAt >= 0 && shownAt < ranked.length - 1) { down(shownAt); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const dragId = (e: DragEvent) => dragging ?? (Number(e.dataTransfer?.getData("text/plain")) || null);
  const end = () => { setDragging(null); setOverAt(null); };
  /** Dropping on a shown ranked row puts the ticket just above it; on the list's end, just after the last shown. */
  const dropAt = (shown: number) => (e: DragEvent) => {
    e.preventDefault();
    const id = dragId(e);
    if (id !== null) {
      const target = shown < ranked.length ? ranked[shown].position
        : ranked.length ? ranked[ranked.length - 1].position + 1 : all.length;
      const from = posOf(id);
      // Moving down: the row it lands on shifts up once it leaves, so land one earlier.
      onRank(id, from >= 0 && from < target ? target - 1 : target);
    }
    end();
  };
  const dropUnranked = (e: DragEvent) => {
    e.preventDefault();
    const id = dragId(e);
    if (id !== null && posOf(id) >= 0) onUnrank(id);
    end();
  };
  const dragProps = (t: Ticket) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => { setDragging(t.id); e.dataTransfer?.setData("text/plain", String(t.id)); },
    onDragEnd: end,
  });

  const unitsText = (n: number) => `${formatUnits(n)} FTE-sprint${n === 1 ? "" : "s"}`;
  // The line sits above the first shown ticket at or past the cut, even if the cut itself is hidden.
  const lineAt = room.cutAt === null ? -1 : ranked.findIndex((x) => x.position >= room.cutAt!);

  return (
    <div className="prioritize">
      <section className="card" aria-label="Ranked">
        <div className="review-row">
          <b>Ranked — most important first</b>
          <span className="dim small">
            {all.length} ranked{ranked.length !== all.length ? `, ${ranked.length} shown` : ""} · asks {unitsText(room.asked)}
            {" "}· {unitsText(room.units)} free in{" "}
            {room.releases.length ? room.releases.join(", ") : "no open release"}
          </span>
          <div className="spacer" />
          <span className="dim small">drag to reorder · ranked work goes to Schedule</span>
        </div>
        <ol className="rank-list"
            onDragOver={(e) => { e.preventDefault(); setOverAt(ranked.length); }}
            onDrop={dropAt(overAt ?? ranked.length)}>
          {ranked.length === 0 && (
            <li className="dim small empty-mini">
              {all.length ? "Nothing matching the filter is ranked." : "Nothing ranked yet."} Drag work up from below, or press r on it.
            </li>
          )}
          {ranked.map(({ ticket: t, position }, i) => (
            <li key={t.id}>
              {lineAt === i && (
                <div className="cut-line" role="separator" aria-label="Room runs out here">
                  room in the open releases runs out here — below this, nothing fits yet
                </div>
              )}
              <div className={"rank-row" + (focusId === t.id ? " focus" : "") + (dragging === t.id ? " dragging" : "")
                              + (overAt === i ? " drop-before" : "") + (lineAt >= 0 && i >= lineAt ? " beyond" : "")}
                   {...dragProps(t)}
                   onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOverAt(i); }}
                   onDrop={(e) => { e.stopPropagation(); dropAt(i)(e); }}>
                <span className="rank-no mono">{position + 1}</span>
                <TicketLine store={store} t={t} onEdit={onEdit} />
                <span className="rank-ctl">
                  <button className="x" aria-label={`move ${ticketLabel(t)} up`} disabled={i === 0} onClick={() => up(i)}>▲</button>
                  <button className="x" aria-label={`move ${ticketLabel(t)} down`} disabled={i === ranked.length - 1}
                          onClick={() => down(i)}>▼</button>
                  <button className="mini" onClick={() => onUnrank(t.id)}>unrank</button>
                </span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="card" aria-label="Not ranked yet" style={{ marginTop: 16 }}
               onDragOver={(e) => e.preventDefault()} onDrop={dropUnranked}>
        <div className="review-row">
          <b>Not ranked yet</b>
          <span className="dim small">{unranked.length} filled out · stays here until ranked or set aside</span>
          <div className="spacer" />
          <span className="dim small">rough sort:</span>
          {ROUGH_SORTS.map((x) => (
            <button key={x.id} className={"chip mini " + (sort === x.id ? "on" : "")} onClick={() => onSort(x.id)}
                    aria-pressed={sort === x.id}>{x.label}</button>
          ))}
        </div>
        {unranked.length === 0 ? (
          <div className="empty">
            {view.hidden > 0 ? "Nothing matching the filter is waiting to be ranked." : "Nothing waiting to be ranked. Filled-out work arrives here from Fill out."}
          </div>
        ) : (
          <ul className="rank-list">
            {unranked.map((t) => (
              <li key={t.id}>
                <div className={"rank-row" + (focusId === t.id ? " focus" : "") + (dragging === t.id ? " dragging" : "")}
                     {...dragProps(t)}>
                  <span className="rank-no mono dim">—</span>
                  <TicketLine store={store} t={t} onEdit={onEdit} />
                  <span className="rank-ctl">
                    <button className="mini" onClick={() => onRank(t.id, 0)}>rank top</button>
                    <button className="mini pick" onClick={() => onRank(t.id, all.length)}>rank</button>
                    <button className="mini" onClick={() => onDecide(t.id, "Defer", "not now — from Prioritize", defaultRevisit())}>defer</button>
                    <button className="mini" onClick={() => onComplete(t.id)}>already complete</button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      <div className="small dim" style={{ marginTop: 8 }}>
        Keys on the highlighted ticket: r rank (to the end) · t to the top · [ / ] up / down · u unrank.
        A deferral comes back on the next revisit day. Undo anything from History.
      </div>
    </div>
  );
}

function TicketLine({ store, t, onEdit }: { store: Store; t: Ticket; onEdit: (t: Ticket) => void }) {
  const d = derive(t, store.settings);
  return (
    <span className="rank-ticket">
      <button className="tname" onClick={() => onEdit(t)}>
        <span className="mono dim">{ticketLabel(t)}</span> {t.name}
      </button>
      <span className="chips small">
        <span className="chip mini">{estimateLabel(t.estimate)}</span>
        <span className={"chip mini " + (isUrgent(t.priority) ? "crit" : "")}>{priorityLabel(t.priority)}</span>
        {t.type && <span className="chip mini">{t.type}</span>}
        {t.projects.map((p) => <span className="chip mini" key={p}>{p}</span>)}
        <span className="chip mini">{t.dueDate ? `due ${t.dueDate}` : "no hard date"}</span>
        <span className="chip mini dim">score {d.score}</span>
        <ExternalLinks url={t.externalUrl} chip />
      </span>
    </span>
  );
}
