import { useEffect, useState } from "react";
import { ignoreShortcut } from "./keys";
import { derive, missingRequired, nudges, REQUIRED_WHY, riskAlerts } from "../domain/assess";
import { REVISIT_WEEK_CHOICES, REVISIT_WEEKDAY, revisitInWeeks } from "../domain/dates";
import { findSprint } from "../domain/releases";
import { type DecisionAction, estimateLabel, formatUnits, isUrgent, priorityLabel, type Ticket, ticketLabel } from "../domain/schema";
import { type CloseOutChoice, defaultRevisit } from "../domain/decisions";
import { type Move } from "../domain/optimize";
import {
  checkReport, closeOutQueue, type Facets, facets, type FillOutItem, fillOutQueue, filterMatches, NO_PROJECT, type Pipeline,
  type PlanFilter, prioritizeView, type ProjectChoice, type RoughSort, scheduleQueue, TYPE_CHOICES, type TypeChoice,
} from "../domain/pipeline";
import { type Store } from "../domain/store";
import { DueField, EstimateField, PriorityField, ProjectPicker, SummaryField, TypeField } from "./fields";
import Prioritize from "./Prioritize";
import Schedule from "./Schedule";
import FilterMenu from "./FilterMenu";
import ExternalLinks from "./ExternalLinks";

/**
 * The Plan page: fill out, prioritize, schedule, check.
 *
 * Each step is a queue that empties, except Prioritize's unranked work, which stays
 * until it is ranked or set aside. Stepping through one changes nothing; only an
 * explicit key or button writes. j and k step in every step; the decision keys
 * (x decline, d defer, b block, a take on) work only in Fill out, and the ranking
 * keys only in Prioritize.
 */

export type Step = "fill" | "prioritize" | "schedule" | "check";

interface Props {
  store: Store;
  counts: Pipeline;
  step: Step;
  onStep: (s: Step) => void;
  onEdit: (t: Ticket) => void;
  onFill: (id: number, patch: Partial<Ticket>) => void;
  onAddProject: (name: string) => void;
  onDecide: (id: number, action: DecisionAction, reason: string, revisit: string | null) => void;
  /** Close as already complete: done where it is, or in `release` (null: in none). */
  onComplete: (id: number, release?: string | null) => void;
  onRank: (id: number, position: number) => void;
  onUnrank: (id: number) => void;
  onCloseOut: (choices: { id: number; choice: CloseOutChoice }[]) => void;
  onMove: (id: number, sprint: string | null) => void;
  onAddSprint: (name: string) => void;
  onRemoveSprint: (name: string) => void;
  onShiftSprint: (name: string, delta: -1 | 1) => void;
  onApplyPlan: (moves: Move[]) => void;
  onEditSprint: (name: string) => void;
  onFillDates: () => void;
}

export default function Plan(props: Props) {
  const { store, counts: p, step, onStep } = props;
  // The sort and the type filter live here so j / k step through what is shown. One
  // filter for Fill out, Prioritize and Schedule, so work can be taken type by type.
  const [sort, setSort] = useState<RoughSort>("priority");
  const [types, setTypes] = useState<TypeChoice[]>([]);
  const [project, setProject] = useState<ProjectChoice>(null);
  // Not memoised: these depend on today's date as well as the store.
  const filter: PlanFilter = { types, project };
  const fillAll = fillOutQueue(store);
  const fill = fillAll.filter((x) => filterMatches(x.ticket, filter));
  const toRank = prioritizeView(store, sort, filter);
  const readyAll = scheduleQueue(store);
  const ready = readyAll.filter((t) => filterMatches(t, filter));
  const check = checkReport(store);
  const closeOut = closeOutQueue(store);
  const filterFor = step === "fill" ? facets(fillAll.map((x) => x.ticket), filter)
    : step === "prioritize" ? toRank
    : step === "schedule" ? facets(readyAll, filter)
    : null;

  // One cursor per step, as a position in that step's queue.
  const [at, setAt] = useState<Record<Step, number>>({ fill: 0, prioritize: 0, schedule: 0, check: 0 });
  const checkIds = [...closeOut.flatMap((c) => c.tickets.map((t) => t.id)), ...check.flatMap((r) => r.rows.map((x) => x.ticket.id))];
  const ids: Record<Step, number[]> = {
    fill: fill.map((x) => x.ticket.id),
    prioritize: [...toRank.ranked.map((x) => x.ticket.id), ...toRank.unranked.map((t) => t.id)],
    schedule: ready.map((t) => t.id),
    check: checkIds,
  };
  const len = ids[step].length;
  const cur = Math.max(0, Math.min(at[step], len - 1));
  const focusId = ids[step][cur] ?? null;
  const go = (delta: number) => setAt((a) => ({ ...a, [step]: Math.max(0, Math.min(cur + delta, len - 1)) }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (ignoreShortcut(e) || document.querySelector(".prompt")) return;
      const k = e.key.toLowerCase();
      if (k === "j") { go(1); e.preventDefault(); }
      else if (k === "k") { go(-1); e.preventDefault(); }
      else if (k === "enter" && focusId !== null && step !== "fill") {
        const t = store.tickets.find((x) => x.id === focusId);
        if (t) { props.onEdit(t); e.preventDefault(); }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const tab = (id: Step, name: string, n: number) => (
    <button className={step === id ? "on" : ""} onClick={() => onStep(id)} aria-pressed={step === id}>
      {name} <span className="count">{n}</span>
    </button>
  );

  return (
    <div>
      <div className="plan-bar">
        <nav className="steps" aria-label="Plan steps">
          {tab("fill", "1 · Fill out", p.fillOut)}
          {tab("prioritize", "2 · Prioritize", p.prioritize)}
          {tab("schedule", "3 · Schedule", p.schedule)}
          {tab("check", "4 · Check", p.check)}
        </nav>
        {filterFor && (
          <PlanFilterBar types={types} onTypes={setTypes} project={project} onProject={setProject}
                         projects={store.settings.projects} facets={filterFor} />
        )}
        <div className="spacer" />
        <span className="dim small">
          j / k step{step === "fill" ? " · x d b a c decide" : step === "prioritize" ? " · r t [ ] u rank" : " · enter to edit"}
        </span>
      </div>

      {step === "fill" && (
        <FillOut store={store} queue={fill} hidden={filterFor?.hidden ?? 0} at={cur}
                 onStepTo={(i) => setAt((a) => ({ ...a, fill: i }))}
                 onEdit={props.onEdit} onFill={props.onFill} onAddProject={props.onAddProject}
                 onDecide={props.onDecide} onComplete={props.onComplete} />
      )}
      {step === "prioritize" && (
        <Prioritize store={store} view={toRank} sort={sort} onSort={setSort}
                    focusId={focusId} onEdit={props.onEdit} onRank={props.onRank}
                    onUnrank={props.onUnrank} onDecide={props.onDecide} onComplete={props.onComplete} />
      )}
      {step === "schedule" && (
        <Schedule store={store} filter={filter} focusId={focusId} onEdit={props.onEdit} onMove={props.onMove}
                  onComplete={props.onComplete}
                  onAddSprint={props.onAddSprint} onRemoveSprint={props.onRemoveSprint}
                  onShiftSprint={props.onShiftSprint} onApplyPlan={props.onApplyPlan}
                  onEditSprint={props.onEditSprint} onFillDates={props.onFillDates} />
      )}
      {step === "check" && (
        <Check store={store} report={check} closeOut={closeOut} focusId={focusId}
               onEdit={props.onEdit} onCloseOut={props.onCloseOut} />
      )}
    </div>
  );
}

// --------------------------------------------------------------- Filter

const typeName = (c: TypeChoice) => (c === "none" ? "no type" : c);

/**
 * Narrows Fill out, Prioritize and Schedule by type and by project, as two compact
 * menus. Each count says what choosing it would show alongside the other choice.
 * Projects offered are those with work in this step, plus whichever is chosen.
 */
function PlanFilterBar({ types, onTypes, project, onProject, projects, facets: f }: {
  types: TypeChoice[];
  onTypes: (t: TypeChoice[]) => void;
  project: ProjectChoice;
  onProject: (p: ProjectChoice) => void;
  projects: readonly string[];
  facets: Facets;
}) {
  // Only Fill out holds untyped work, so "no type" is offered only where there is some.
  const typeOptions = TYPE_CHOICES
    .filter((c) => c !== "none" || f.byType.none > 0 || types.includes("none"))
    .map((c) => ({ value: c, label: typeName(c), count: f.byType[c] }));
  const none = f.byProject[NO_PROJECT] ?? 0;
  const projectOptions = [
    ...projects.filter((p) => (f.byProject[p] ?? 0) > 0 || p === project)
      .map((p) => ({ value: p, label: p, count: f.byProject[p] ?? 0 })),
    ...(none > 0 || project === NO_PROJECT ? [{ value: NO_PROJECT, label: "no project", count: none }] : []),
  ];
  const active = types.length > 0 || project !== null;
  return (
    <div className="filter-bar">
      <FilterMenu name="Type" allLabel="all types" multiple options={typeOptions} selected={types}
                  onChange={(v) => onTypes(v as TypeChoice[])} />
      <FilterMenu name="Project" allLabel="all projects" options={projectOptions}
                  selected={project === null ? [] : [project]} onChange={(v) => onProject(v.length ? v[0] : null)} />
      {active && (
        <>
          <span className="dim small">{f.hidden > 0 ? `${f.hidden} hidden by the filter` : "nothing hidden"}</span>
          <button type="button" className="filter-reset" onClick={() => { onTypes([]); onProject(null); }}>reset</button>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Fill out

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayLabel = (iso: string): string => {
  const [y, m, d] = iso.split("-").map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]} ${d} ${MONTHS[m - 1]}`;
};

type Pending = "Decline" | "Defer" | "Block";
const KEYS: Record<string, Pending | "Accept" | "Done"> = { x: "Decline", d: "Defer", b: "Block", a: "Accept", c: "Done" };

function FillOut({ store, queue, hidden, at, onStepTo, onEdit, onFill, onAddProject, onDecide, onComplete }: {
  store: Store;
  queue: FillOutItem[];
  /** Tickets to fill out that the filter hides. */
  hidden: number;
  at: number;
  onStepTo: (i: number) => void;
  onEdit: (t: Ticket) => void;
  onFill: (id: number, patch: Partial<Ticket>) => void;
  onAddProject: (name: string) => void;
  onDecide: (id: number, action: DecisionAction, reason: string, revisit: string | null) => void;
  onComplete: (id: number) => void;
}) {
  // Bind a pending decision prompt to the ticket it was opened for, so a ticket
  // leaving the queue (e.g. its last field filled) never leaks the prompt onto the next one.
  const [pending, setPending] = useState<{ ticketId: number; action: Pending } | null>(null);
  const [reason, setReason] = useState("");
  const [revisit, setRevisit] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const item = queue[at] ?? null;
  const t = item?.ticket ?? null;
  const activePending = pending && t && pending.ticketId === t.id ? pending.action : null;

  const reset = () => { setPending(null); setReason(""); setRevisit(""); };

  const commit = (action: DecisionAction, why = reason.trim()) => {
    if (!t) return;
    const needsRevisit = action === "Defer" || action === "Block";
    if (action === "Done") onComplete(t.id);
    else onDecide(t.id, action, why, needsRevisit ? (revisit || defaultRevisit()) : null);
    setToast(action === "Done"
      ? `${ticketLabel(t)} marked already complete`
      : `Recorded ${action.toLowerCase()} · ${ticketLabel(t)}`);
    reset();
  };

  const start = (action: Pending | "Accept" | "Done") => {
    if (!t) return;
    // Nothing to explain: it is finished, so it needs no reason and no revisit.
    if (action === "Done") { commit("Done", "already complete"); return; }
    if (action === "Accept") {
      if (!item?.returned) return;                       // only returned work is taken on by key
      commit("Accept");
      return;
    }
    setPending({ ticketId: t.id, action });
    setReason("");
    setRevisit(action === "Decline" ? "" : defaultRevisit());
  };

  /** One field from the card. If it was the last one missing, the ticket moves on. */
  const fillField = (patch: Partial<Ticket>) => {
    if (!t) return;
    const left = missingRequired({ ...t, ...patch });
    onFill(t.id, patch);
    if (left.length === 0 && !item?.returned) setToast(`${ticketLabel(t)} is ready — moved to Prioritize`);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("[role='dialog']")) return;
      const k = e.key.toLowerCase();
      if (activePending) {
        // Escape works even while focus is inside the reason input; Enter inside the
        // input submits the <form>, and Enter outside buttons submits here too.
        if (k === "escape") { reset(); e.preventDefault(); }
        else if (k === "enter" && !ignoreShortcut(e) && (e.target as HTMLElement | null)?.tagName !== "BUTTON") {
          commit(activePending);
          e.preventDefault();
        }
        return;
      }
      if (ignoreShortcut(e)) return;
      if (k === "escape") { reset(); return; }
      if (k === "]") {
        const next = queue.findIndex((x, i) => i > at && riskAlerts(x.ticket, store.settings).length > 0);
        if (next !== -1) { onStepTo(next); e.preventDefault(); }
        return;
      }
      if (k === "e" && t) { onEdit(t); e.preventDefault(); return; }
      const found = KEYS[k];
      if (found) { start(found); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!toast) return;
    const h = window.setTimeout(() => setToast(null), 1600);
    return () => window.clearTimeout(h);
  }, [toast]);

  if (!t || !item) {
    if (hidden > 0) {
      return (
        <div className="card empty">
          Nothing matching the filter to fill out. {hidden} more outside it.
          {toast && <div className="toast">{toast}</div>}
        </div>
      );
    }
    return (
      <div className="card empty">
        Nothing to fill out. Every open ticket has a priority, a type, an estimate and a due date
        (or no hard date), and no deferred or blocked work is back yet.
        {toast && <div className="toast">{toast}</div>}
      </div>
    );
  }

  const d = derive(t, store.settings);
  const missing = missingRequired(t);
  const help = nudges(t);
  const risks = riskAlerts(t, store.settings);

  return (
    <div>
      <div className="small dim" style={{ marginBottom: 8 }}>
        {at + 1} of {queue.length}
        {queue.filter((x) => x.returned).length > 0 && ` · ${queue.filter((x) => x.returned).length} back from a revisit`}
      </div>

      {item.returned && (
        <div className="small dim returned" style={{ marginBottom: 8 }}>
          <span className="badge flag">back for revisit</span>{" "}
          {t.state === "Blocked" ? "Blocked" : "Deferred"}, and it came back on {item.returned.revisit}.
          {item.returned.reason && <> {t.state === "Blocked" ? "Waiting on" : "Reason"}: <b>{item.returned.reason}</b>.</>}
          {" "}Take it on, or set it aside again.
        </div>
      )}

      <div className="card" key={t.id}>
        <h2>{ticketLabel(t)} · {t.name}</h2>
        <div className="badges">
          {t.projects.map((p) => <span className="badge" key={p}>{p}</span>)}
          <span className={"badge " + (isUrgent(t.priority) ? "critical" : "")}>{priorityLabel(t.priority)}</span>
          {t.type && <span className="badge">{t.type}</span>}
          <span className="badge">{estimateLabel(t.estimate)}</span>
          <span className="badge">{t.sprint ? `ships in ${t.sprint}` : "not scheduled"}</span>
          {d.flags.map((f) => <span className="badge flag" key={f}>{f}</span>)}
        </div>

        {missing.length > 0 && (
          <div className="fill-required">
            <div className="flabel">Needed before it can be scheduled</div>
            <div className="form">
              {missing.map((f) => (
                <div key={f} className="fill-field">
                  {f === "priority" && <PriorityField value={t.priority} onChange={(v) => fillField({ priority: v })} />}
                  {f === "type" && <TypeField value={t.type} onChange={(v) => fillField({ type: v })} />}
                  {f === "estimate" && <EstimateField value={t.estimate} onChange={(v) => fillField({ estimate: v })} />}
                  {f === "dueDate" && (
                    <DueField dueDate={t.dueDate} noHardDate={t.noHardDate} onChange={(v) => fillField(v)} />
                  )}
                  <span className="small dim">{REQUIRED_WHY[f].why}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <dl className="grid">
          <dt>Summary</dt><dd>{t.summary || "—"}</dd>
          <dt>Who's waiting</dt><dd>{t.stakeholders.join(", ") || "—"}</dd>
          <dt>Due</dt><dd>{t.dueDate ?? (t.noHardDate ? "no hard date" : "not answered yet")}</dd>
          <dt>Waited</dt><dd>{d.waitedLabel}</dd>
          <dt>Draft score</dt><dd className="mono">{d.score}</dd>
          <dt>External ticket</dt>
          <dd><ExternalLinks url={t.externalUrl} empty="—" /></dd>
        </dl>

        <WouldHelp key={t.id} ticket={t} help={help} projects={store.settings.projects}
                   onFill={(patch) => onFill(t.id, patch)} onAddProject={onAddProject} />

        {risks.length > 0 && (
          <ul className="alerts">
            {risks.map((a) => (
              <li key={a.kind}><span className="badge flag">{a.what}</span><span className="small">{a.why}</span></li>
            ))}
          </ul>
        )}
        {t.notes && <p className="dim small" style={{ marginTop: 12 }}>{t.notes}</p>}
      </div>

      {activePending && (
        <form className="prompt" onSubmit={(e) => { e.preventDefault(); commit(activePending); }}>
          <div className="small dim">
            {activePending === "Defer" && "Why later, and when to look again?"}
            {activePending === "Decline" && "Why won't this happen? (this is the honest bit — say it plainly)"}
            {activePending === "Block" && "What is it waiting on, from whom, and when to look again?"}
          </div>
          <label htmlFor="decision-reason">Reason</label>
          <input id="decision-reason" autoFocus value={reason} onChange={(e) => setReason(e.target.value)}
                 placeholder={activePending === "Block" ? "waiting on the partner's sizing" : "one line"} />
          {activePending !== "Decline" && (
            <>
              <label>Come back to it on</label>
              <div className="keys">
                {REVISIT_WEEK_CHOICES.map((n) => (
                  <button type="button" key={n} className={revisit === revisitInWeeks(n) ? "pick" : ""}
                          onClick={() => setRevisit(revisitInWeeks(n))}>
                    {n === 1 ? "next week" : `${n} weeks`} — {dayLabel(revisitInWeeks(n))}
                  </button>
                ))}
              </div>
              <div className="small dim">
                Revisits only ever land on {WEEKDAYS[REVISIT_WEEKDAY]}, so set-aside work comes back in
                one batch instead of trickling in every day.
              </div>
            </>
          )}
          <div className="keys">
            <button type="submit" className="pick"><b>↵</b> record {activePending.toLowerCase()}</button>
            <button type="button" onClick={reset}><b>esc</b> cancel</button>
          </div>
        </form>
      )}

      {!activePending && (
        <div className="keys">
          {item.returned && (
            <button className="pick" onClick={() => start("Accept")}><b>a</b> take it on</button>
          )}
          <button onClick={() => start("Defer")}><b>d</b> defer</button>
          <button onClick={() => start("Decline")}><b>x</b> decline — won't do</button>
          <button onClick={() => start("Block")}><b>b</b> blocked / hand back</button>
          <button onClick={() => start("Done")}><b>c</b> already complete</button>
          <button onClick={() => onEdit(t)}><b>e</b> edit everything</button>
          <div className="spacer" />
          <button onClick={() => onStepTo(Math.max(0, at - 1))} disabled={at === 0}><b>k</b> previous</button>
          <button onClick={() => onStepTo(Math.min(queue.length - 1, at + 1))} disabled={at >= queue.length - 1}>
            <b>j</b> next
          </button>
        </div>
      )}

      <div className="small dim" style={{ marginTop: 8 }}>
        To undo a decision, revert it from History.
      </div>

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/**
 * The details that help but never hold a ticket back: project and summary, editable
 * here so filling a card out does not need the full editor.
 *
 * What was missing when the card opened stays editable until the card changes (it is
 * keyed by ticket), so picking a first project does not take the picker away before a
 * second can be added, and a summary does not vanish mid-thought.
 */
function WouldHelp({ ticket: t, help, projects, onFill, onAddProject }: {
  ticket: Ticket;
  help: ReturnType<typeof nudges>;
  projects: readonly string[];
  onFill: (patch: Partial<Ticket>) => void;
  onAddProject: (name: string) => void;
}) {
  const [asked] = useState(() => ({ project: t.projects.length === 0, summary: !t.summary.trim() }));
  if (help.length === 0 && !asked.project && !asked.summary) return null;
  return (
    <div className="nudges">
      <div className="flabel">Would still help — never holds it back</div>
      {(asked.project || asked.summary) && (
        <div className="form">
          {asked.project && (
            <ProjectPicker selected={t.projects} all={projects}
                           onAttach={(p) => onFill({ projects: [...t.projects, p] })}
                           onDetach={(p) => onFill({ projects: t.projects.filter((x) => x !== p) })}
                           onAddProject={onAddProject} />
          )}
          {asked.summary && <SummaryField value={t.summary} onChange={(v) => onFill({ summary: v })} />}
        </div>
      )}
      {help.length > 0 && (
        <ul className="alerts">
          {help.map((a) => (
            <li key={a.kind}><span className="badge">{a.what}</span><span className="small">{a.why}</span></li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Check

function Check({ store, report, closeOut, focusId, onEdit, onCloseOut }: {
  store: Store;
  report: ReturnType<typeof checkReport>;
  closeOut: ReturnType<typeof closeOutQueue>;
  focusId: number | null;
  onEdit: (t: Ticket) => void;
  onCloseOut: (choices: { id: number; choice: CloseOutChoice }[]) => void;
}) {
  // Nothing is pre-selected: every close-out choice is made on purpose.
  // Drop choices for tickets that were edited or moved out of close-out since.
  const [choices, setChoices] = useState<Record<number, CloseOutChoice>>({});
  const eligible = new Map(closeOut.flatMap((c) => c.tickets.map((t) => [t.id, c.next] as const)));
  const chosen = Object.entries(choices)
    .map(([id, choice]) => ({ id: Number(id), choice }))
    .filter((x) => eligible.has(x.id) && (x.choice !== "Carry over" || eligible.get(x.id) !== null));

  if (report.length === 0 && closeOut.length === 0) {
    return <div className="card empty">Nothing to check. No release is over capacity, and no scheduled work is late or at risk.</div>;
  }

  return (
    <div>
      {closeOut.length > 0 && (
        <section className="card closeout" aria-label="Release close-out">
          <div className="review-row">
            <b>Release close-out</b>
            <span className="dim small">
              These shipped with work still open. Choose for each one; anything left undecided stays here.
            </span>
            <div className="spacer" />
            <button className="pick" disabled={chosen.length === 0}
                    onClick={() => { onCloseOut(chosen); setChoices({}); }}>
              Apply {chosen.length} choice{chosen.length === 1 ? "" : "s"}
            </button>
          </div>
          {closeOut.map((c) => (
            <div key={c.release} className="closeout-release">
              <div className="small"><b>{c.release}</b> <span className="dim">shipped {c.shipped}</span></div>
              {c.tickets.map((t) => (
                <fieldset key={t.id} className={"closeout-row" + (focusId === t.id ? " focus" : "")}>
                  <legend>
                    <button className="tname" onClick={() => onEdit(t)}>{ticketLabel(t)} · {t.name}</button>
                  </legend>
                  {(["Done", "Carry over", "Unschedule"] as const).map((ch) => {
                    const disabled = ch === "Carry over" && !c.next;
                    const text = ch === "Done" ? "Done"
                      : ch === "Carry over" ? (c.next ? `Carry over to ${c.next}` : "Carry over")
                        : "Back to backlog";
                    return (
                      <label key={ch} className={"radio" + (disabled ? " dim" : "")}>
                        <input type="radio" name={`closeout-${t.id}`} checked={choices[t.id] === ch} disabled={disabled}
                               onChange={() => setChoices((x) => ({ ...x, [t.id]: ch }))} />
                        {text}
                      </label>
                    );
                  })}
                  {!c.next && <span className="small dim">No later release to carry over into — add one on Schedule.</span>}
                </fieldset>
              ))}
            </div>
          ))}
        </section>
      )}

      {report.map((r) => {
        const sp = findSprint(store.settings, r.release);
        return (
          <section key={r.release ?? "none"} className="card check-release">
            <div className="review-row">
              <b>{r.release ?? "Not scheduled"}</b>
              {sp && (
                <span className="dim small">
                  {sp.release ? `ships ${sp.release}` : "no release date"} · {formatUnits(r.load)}/{formatUnits(r.capacity)} FTE-sprints
                </span>
              )}
            </div>
            {r.alerts.length > 0 && (
              <ul className="alerts">
                {r.alerts.map((a) => (
                  <li key={a.kind}><span className="badge flag">{a.what}</span><span className="small">{a.why}</span></li>
                ))}
              </ul>
            )}
            {r.rows.map((row) => (
              <div key={row.ticket.id} className={"check-row" + (focusId === row.ticket.id ? " focus" : "")}>
                <button className="tname" onClick={() => onEdit(row.ticket)}>
                  {ticketLabel(row.ticket)} · {row.ticket.name}
                </button>
                <ul className="alerts">
                  {row.alerts.map((a) => (
                    <li key={a.kind}><span className="badge flag">{a.what}</span><span className="small">{a.why}</span></li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
