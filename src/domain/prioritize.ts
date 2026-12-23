/**
 * Prioritize: the human ranking of ready work, and how much of it the open
 * releases have room for.
 *
 * A ticket's `rank` is its place in one list, 1 = most important. Ranked work is
 * what Schedule offers and what auto-optimize places, in rank order. Unranked
 * ready work waits in Prioritize: it stays there until someone ranks it or sets it
 * aside, so the backlog is visible rather than silently scheduled.
 *
 * Ranks are renumbered 1..n over every open ranked ticket, including scheduled
 * ones, so work sent back from a release returns to its place. Positions given to
 * `rankTicket` count only the visible list: ranked work not yet scheduled.
 */
import { isReady } from "./assess";
import { fillState, hasShipped, isFrozen, releaseOrder } from "./releases";
import { isOpen, roundUnits, type Ticket } from "./schema";
import { type Store, updateTicket } from "./store";

const byRank = (a: Ticket, b: Ticket) => a.rank! - b.rank! || a.id - b.id;

/** Waiting to be ranked: ready, open, unscheduled, no rank. */
export const isUnranked = (t: Ticket): boolean =>
  t.state === "New" && !t.sprint && isReady(t) && t.rank === null;

/** Ranked and waiting for a release: what Schedule offers, most important first. */
export function rankedQueue(s: Store): Ticket[] {
  return s.tickets.filter((t) => t.state === "New" && !t.sprint && isReady(t) && t.rank !== null).sort(byRank);
}

/** Every open ranked ticket, scheduled or not, in rank order: the list renumbering runs over. */
const allRanked = (s: Store): Ticket[] => s.tickets.filter((t) => isOpen(t) && t.rank !== null).sort(byRank);

/** Write ranks 1..n in the given order. Unchanged ranks are not touched, so nothing
 *  that did not move is re-stamped, and a no-op returns the store itself. */
function renumber(s: Store, order: Ticket[], now: Date): Store {
  return order.reduce((acc, t, i) => (t.rank === i + 1 ? acc : updateTicket(acc, t.id, { rank: i + 1 }, now)), s);
}

/**
 * Put a ticket at `position` (0 = top) of the visible ranked list, ranking it if it
 * was not. `position` is where it ends up, so moving down and moving up read the
 * same; one past the end puts it last. Only ready, open, unscheduled work can be
 * ranked here: scheduled work keeps the rank it had.
 */
export function rankTicket(s: Store, id: number, position: number, now = new Date()): Store {
  const t = s.tickets.find((x) => x.id === id);
  if (!t || t.state !== "New" || t.sprint || !isReady(t)) return s;
  const all = allRanked(s);
  const shown = (x: Ticket) => x.state === "New" && !x.sprint && isReady(x);
  // Dropped where it already is: ranked work around it that is not shown must not move.
  const list = all.filter(shown);
  const here = list.findIndex((x) => x.id === id);
  if (here >= 0 && here === Math.min(Math.max(0, position), list.length - 1)) return s;
  const rest = all.filter((x) => x.id !== id);
  const visible = rest.filter(shown);
  const before = visible[Math.max(0, position)];
  // Before the ticket now at that place; past the end, straight after the last one
  // shown, so ranked work that is scheduled or set aside keeps its place around it.
  const at = before ? rest.indexOf(before) : visible.length ? rest.indexOf(visible[visible.length - 1]) + 1 : rest.length;
  return renumber(s, [...rest.slice(0, at), t, ...rest.slice(at)], now);
}

/** Take a ticket out of the ranking, back to Prioritize's unranked work. */
export function unrankTicket(s: Store, id: number, now = new Date()): Store {
  const t = s.tickets.find((x) => x.id === id);
  if (!t || t.rank === null) return s;
  const cleared = updateTicket(s, id, { rank: null }, now);
  return renumber(cleared, allRanked(cleared), now);
}

export interface Room {
  /** Free FTE-sprints across releases that can still take scope: not shipped, not frozen. */
  units: number;
  releases: string[];
  /** Index in the ranked list of the first ticket that would not fit; null when all fit. */
  cutAt: number | null;
  /** FTE-sprints the ranked list asks for: the sum of its estimates. */
  asked: number;
}

/**
 * Roughly how much of the ranked list the open releases can take, in FTE-sprints.
 * This sums effort and ignores which releases it falls in, so it is a guide for
 * drawing the line, not a schedule: auto-optimize places the work for real.
 */
export function roomFor(s: Store, ranked: Ticket[], now = new Date()): Room {
  const open = releaseOrder(s.settings.sprints).filter((sp) => !hasShipped(sp, now) && !isFrozen(sp, now));
  const units = roundUnits(open.reduce((n, sp) => n + Math.max(0, fillState(s.tickets, sp.name, s.settings).room), 0));
  let used = 0;
  let cutAt: number | null = null;
  ranked.forEach((t, i) => {
    used += t.estimate ?? 1;
    if (cutAt === null && roundUnits(used) > units) cutAt = i;
  });
  return { units, releases: open.map((sp) => sp.name), cutAt, asked: roundUnits(used) };
}
