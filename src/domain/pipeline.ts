/**
 * The Plan page's four queues, read-only: what to fill out, what to prioritize,
 * what to schedule, what to check (with close-out), and the counts the header shows.
 */
import { type Alert, derive, isReady, nudges, riskAlerts } from "./assess";
import { nextRelease, type Returned, revisitDue } from "./decisions";
import { slippedIn } from "./history";
import { isUnranked, rankedQueue } from "./prioritize";
import { capacityOf, fillState, hasShipped, releaseOrder, spanOf } from "./releases";
import { CATEGORIES, type Category, formatUnits, isOpen, priorityRank, type Settings, type Ticket } from "./schema";
import { type Store } from "./store";

export interface FillOutItem {
  ticket: Ticket;
  /** Set when it came back on its revisit day. */
  returned: Returned | null;
}

/**
 * Fill out: returned work first, since it has waited longest; then every open
 * ticket missing a required field, highest draft score first.
 */
export function fillOutQueue(s: Store, now = new Date()): FillOutItem[] {
  const back = revisitDue(s, now).map((r) => ({ ticket: r.ticket, returned: r }));
  const incomplete = s.tickets
    .filter((t) => (t.state === "New" || t.state === "Committed") && !isReady(t))
    .sort((a, b) => derive(b, s.settings, now).score - derive(a, s.settings, now).score)
    .map((t) => ({ ticket: t, returned: null }));
  return [...back, ...incomplete];
}

export type RoughSort = "size" | "priority" | "reach" | "score" | "due";

export const ROUGH_SORTS: { id: RoughSort; label: string }[] = [
  { id: "priority", label: "priority" },
  { id: "size", label: "biggest first" },
  { id: "reach", label: "cross-functional" },
  { id: "score", label: "draft score" },
  { id: "due", label: "due date" },
];

/** How many projects an ask touches: the wider, the more it pays off across them. */
export const projectReach = (t: Ticket): number => new Set(t.projects).size;

/**
 * Prioritize's unranked work, in a rough order chosen to make ranking quick:
 * priority first by default (bug fixes, then critical), biggest effort first within
 * each. Ties fall back to priority, then draft score, so the order is always stable.
 */
export function prioritizeQueue(s: Store, sort: RoughSort = "priority", now = new Date()): Ticket[] {
  const score = (t: Ticket) => derive(t, s.settings, now).score;
  const size = (t: Ticket) => t.estimate ?? 0;
  const due = (t: Ticket) => t.dueDate ?? "9999";
  const tie = (a: Ticket, b: Ticket) => priorityRank(a.priority) - priorityRank(b.priority) || score(b) - score(a) || a.id - b.id;
  const by: Record<RoughSort, (a: Ticket, b: Ticket) => number> = {
    size: (a, b) => size(b) - size(a) || tie(a, b),
    priority: (a, b) => priorityRank(a.priority) - priorityRank(b.priority) || size(b) - size(a) || tie(a, b),
    reach: (a, b) => projectReach(b) - projectReach(a) || tie(a, b),
    score: (a, b) => score(b) - score(a) || tie(a, b),
    due: (a, b) => due(a).localeCompare(due(b)) || tie(a, b),
  };
  return s.tickets.filter(isUnranked).sort(by[sort]);
}

/** A type to filter by. "none" is work not given a type yet, which only Fill out holds. */
export type TypeChoice = Category | "none";
export const TYPE_CHOICES: readonly TypeChoice[] = [...CATEGORIES, "none"];

/** An empty choice means every type. */
export function typeMatches(t: Ticket, types: readonly TypeChoice[]): boolean {
  return types.length === 0 || types.includes(t.type ?? "none");
}

export function countByType(tickets: readonly Ticket[]): Record<TypeChoice, number> {
  return Object.fromEntries(TYPE_CHOICES.map((c) => [c, tickets.filter((t) => (t.type ?? "none") === c).length])) as Record<TypeChoice, number>;
}

/** A project to filter by. null is every project; NO_PROJECT is work on none, which
 *  no project name can collide with, since names are never blank. */
export type ProjectChoice = string | null;
export const NO_PROJECT = "";

export function projectMatches(t: Ticket, project: ProjectChoice): boolean {
  if (project === null) return true;
  return project === NO_PROJECT ? t.projects.length === 0 : t.projects.includes(project);
}

/** How many tickets each project holds, NO_PROJECT for those on none. A ticket on two
 *  projects counts under both, so the counts can sum past the ticket count. */
export function countByProject(tickets: readonly Ticket[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of tickets) {
    for (const p of t.projects.length ? new Set(t.projects) : [NO_PROJECT]) out[p] = (out[p] ?? 0) + 1;
  }
  return out;
}

/** The one filter shared by Fill out, Prioritize and Schedule. */
export interface PlanFilter {
  types: readonly TypeChoice[];
  project?: ProjectChoice;
}

export const filterMatches = (t: Ticket, f: PlanFilter): boolean =>
  typeMatches(t, f.types) && projectMatches(t, f.project ?? null);

export interface Facets {
  /** Tickets the filter hides. */
  hidden: number;
  /** Per type, among the tickets the project choice lets through. */
  byType: Record<TypeChoice, number>;
  /** Per project, among the tickets the type choice lets through. */
  byProject: Record<string, number>;
}

/** Counts for a step's filter. Each choice is counted under the other, so a count
 *  says what picking it would show. */
export function facets(tickets: readonly Ticket[], f: PlanFilter): Facets {
  const project = f.project ?? null;
  return {
    hidden: tickets.filter((t) => !filterMatches(t, f)).length,
    byType: countByType(tickets.filter((t) => projectMatches(t, project))),
    byProject: countByProject(tickets.filter((t) => typeMatches(t, f.types))),
  };
}

export interface PrioritizeView extends Facets {
  /** Ranked work shown, in rank order. `position` is its place in the whole ranking (0 = top). */
  ranked: { ticket: Ticket; position: number }[];
  unranked: Ticket[];
}

/**
 * What Prioritize shows. An empty filter shows everything. The ranking itself is
 * never filtered, only the view of it, so each shown ticket keeps its true position
 * and a reorder made under a filter lands in the right place in the whole order.
 */
export function prioritizeView(s: Store, sort: RoughSort, f: PlanFilter, now = new Date()): PrioritizeView {
  const shown = (t: Ticket) => filterMatches(t, f);
  const all = [...rankedQueue(s), ...prioritizeQueue(s, sort, now)];
  const ranked = rankedQueue(s).map((ticket, position) => ({ ticket, position })).filter((x) => shown(x.ticket));
  const unranked = prioritizeQueue(s, sort, now).filter(shown);
  return { ranked, unranked, ...facets(all, f) };
}

/** Schedule: ranked work not in a release yet, most important first. */
export function scheduleQueue(s: Store): Ticket[] {
  return rankedQueue(s);
}

/** A release column's open work, in the order the board shows it: draft score, highest first. */
export function releaseColumn(s: Store, release: string, now = new Date()): Ticket[] {
  const score = (t: Ticket) => derive(t, s.settings, now).score;
  return s.tickets.filter((t) => isOpen(t) && t.sprint === release).sort((a, b) => score(b) - score(a));
}

/** Where a ticket sits on screen, and its number there when the screen numbers it. */
export interface Place {
  place: string;
  /** 1 = top of that place; null where the place has no order (unranked, closed, set aside). */
  rank: number | null;
}

/**
 * Every ticket's place as the app shows it: a release column, the ranked list waiting
 * for a release, the unranked list, Fill out, or its closed or set-aside state. The
 * stored rank is not this number: it also counts scheduled work, so it has gaps.
 */
export function places(s: Store, now = new Date()): Map<number, Place> {
  const out = new Map<number, Place>();
  rankedQueue(s).forEach((t, i) => out.set(t.id, { place: "Ready to schedule", rank: i + 1 }));
  for (const sp of s.settings.sprints) {
    releaseColumn(s, sp.name, now).forEach((t, i) => out.set(t.id, { place: sp.name, rank: i + 1 }));
  }
  // Fill out includes set-aside work whose revisit day has come.
  for (const { ticket } of fillOutQueue(s, now)) if (!out.has(ticket.id)) out.set(ticket.id, { place: "Fill out", rank: null });
  for (const t of s.tickets) {
    if (out.has(t.id)) continue;
    // Declined work keeps its release, but no column shows it there.
    const place = isUnranked(t) ? "To rank"
      : t.state === "Done" ? (t.sprint ?? "Complete, no release")
      : t.state === "Won't Do" ? t.state
      : t.sprint ?? t.state;
    out.set(t.id, { place, rank: null });
  }
  return out;
}

/**
 * Done without shipping in a release, newest first: work that was already complete
 * by the time it reached the register. Without its own list it would only be
 * findable by filtering the Register, and the board would never show it happened.
 */
export function completeWithoutRelease(s: Store): Ticket[] {
  return s.tickets
    .filter((t) => t.state === "Done" && !t.sprint)
    .sort((a, b) => (b.closed ?? "").localeCompare(a.closed ?? "") || b.id - a.id);
}

export interface CloseOut {
  release: string;
  shipped: string | null;
  tickets: Ticket[];
  /** Where carried-over work would go; null when there is no later release. */
  next: string | null;
}

/** Shipped releases that still have open work shipping in them, in ship order. */
export function closeOutQueue(s: Store, now = new Date()): CloseOut[] {
  return releaseOrder(s.settings.sprints)
    .filter((sp) => hasShipped(sp, now))
    .map((sp) => ({
      release: sp.name,
      shipped: sp.release,
      tickets: s.tickets.filter((t) => t.state === "Committed" && t.sprint === sp.name),
      next: nextRelease(s.settings, sp.name, now),
    }))
    .filter((c) => c.tickets.length > 0);
}

export interface CheckRow {
  ticket: Ticket;
  alerts: Alert[];
}

export interface CheckRelease {
  /** null for open work that is not scheduled. */
  release: string | null;
  load: number;
  capacity: number;
  /** Release-level problems: over capacity, scope after freeze. */
  alerts: Alert[];
  rows: CheckRow[];
}

/**
 * Check: what is going wrong, release by release in ship order, then ready work
 * that is not scheduled yet. Only rows and releases with something to say are kept.
 */
export function checkReport(s: Store, now = new Date()): CheckRelease[] {
  const rowsFor = (pred: (t: Ticket) => boolean): CheckRow[] =>
    s.tickets
      .filter((t) => isOpen(t) && pred(t))
      .map((t) => ({ ticket: t, alerts: riskAlerts(t, s.settings, now) }))
      .filter((r) => r.alerts.length > 0)
      .sort((a, b) => b.alerts.length - a.alerts.length);

  const out: CheckRelease[] = releaseOrder(s.settings.sprints).map((sp) => {
    const { load, room } = fillState(s.tickets, sp.name, s.settings);
    const capacity = capacityOf(s.settings, sp.name);
    const alerts: Alert[] = [];
    if (room < 0 && !hasShipped(sp, now)) {
      alerts.push({ kind: "OVER-CAPACITY", severity: "risk", what: "Over capacity",
        why: `${formatUnits(load)} FTE-sprints of work against a capacity of ${formatUnits(capacity)}: ${formatUnits(-room)} more than the team can take.` });
    }
    const late = slippedIn(s, sp.name, now);
    if (late.length > 0) {
      alerts.push({ kind: "AFTER-FREEZE", severity: "risk", what: "Scope after freeze",
        why: `${late.length} placement${late.length === 1 ? "" : "s"} arrived after ${sp.name} froze on ${sp.freeze}.` });
    }
    return { release: sp.name, load, capacity, alerts, rows: rowsFor((t) => t.sprint === sp.name) };
  });
  // Unscheduled work is checked only once it is ready: until then it is in Fill out,
  // whose card already shows its risks, and counting it twice inflates the header.
  out.push({ release: null, load: 0, capacity: s.settings.commitTargetPerSprint, alerts: [], rows: rowsFor((t) => !t.sprint && isReady(t)) });
  return out.filter((r) => r.alerts.length > 0 || r.rows.length > 0);
}

export interface Pipeline {
  fillOut: number;
  prioritize: number;
  schedule: number;
  check: number;
  /** Open tickets with a detail that would still help. */
  nudges: number;
}

/** What each step holds, for the header. */
export function pipeline(s: Store, now = new Date()): Pipeline {
  const check = new Set<string>();
  for (const r of checkReport(s, now)) {
    for (const a of r.alerts) check.add(`${r.release}:${a.kind}`);
    for (const row of r.rows) check.add(`t${row.ticket.id}`);
  }
  for (const c of closeOutQueue(s, now)) for (const t of c.tickets) check.add(`t${t.id}`);
  return {
    fillOut: fillOutQueue(s, now).length,
    prioritize: s.tickets.filter(isUnranked).length,
    schedule: scheduleQueue(s).length,
    check: check.size,
    nudges: s.tickets.filter((t) => nudges(t).length > 0).length,
  };
}

/** The span label for a scheduled ticket: "v0.23–v0.24", or its one release. */
export function spanLabel(t: Ticket, settings: Settings): string {
  const r = spanOf(t, settings).releases;
  return r.length > 1 ? `${r[0]}–${r[r.length - 1]}` : (r[0] ?? "");
}
