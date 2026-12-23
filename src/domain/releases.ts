/**
 * Releases in time: ship-date order, the span a ticket occupies, load against
 * capacity, frozen and shipped, the derived current release, and the date fit of
 * scheduled work (ships late, starts too late).
 */
import { addDays, daysSince, daysUntil, iso, parseDate } from "./dates";
import { isOpen, roundUnits, type Settings, type Sprint, type Ticket } from "./schema";

/** The default release plan. v0.23 is current: it freezes soon and ships in two weeks. */
export function defaultSprints(now = new Date()): Sprint[] {
  const plan: Array<[string, number, number]> = [
    ["v0.25", 42, 56], ["v0.24", 28, 42], ["v0.23", 5, 14], ["v0.22", -9, 0], ["v0.21", -23, -14],
  ];
  return plan.map(([name, freezeIn, releaseIn]) => ({
    name, freeze: iso(addDays(now, freezeIn)), release: iso(addDays(now, releaseIn)), capacity: null,
  }));
}

/** Version strings compared numerically: v0.9 before v0.21. */
export function compareSprints(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true });
}

/**
 * Releases in the order they ship: by release date, then the undated ones in
 * version order. This is the order spans count through and auto-optimize fills.
 * It is NOT the board's display order, which the owner arranges.
 */
export function releaseOrder(sprints: Sprint[]): Sprint[] {
  return [...sprints].sort((a, b) => {
    if (a.release && b.release) return a.release.localeCompare(b.release) || compareSprints(a.name, b.name);
    if (a.release) return -1;
    if (b.release) return 1;
    return compareSprints(a.name, b.name);
  });
}

export interface Span {
  /** The releases the ticket occupies, in ship order, ending where it ships. */
  releases: string[];
  /** How many more releases the span needs than exist before the ship release. */
  short: number;
}

/**
 * The releases a scheduled ticket occupies: its estimate rounded up to whole
 * sprints, ending at the one it ships in. One person is assumed, so 2.5 FTE-sprints
 * takes three sprints of calendar time. A ticket with no estimate yet spans just
 * its ship release.
 */
export function spanOf(t: Ticket, s: Settings): Span {
  if (!t.sprint) return { releases: [], short: 0 };
  const order = releaseOrder(s.sprints).map((x) => x.name);
  const at = order.indexOf(t.sprint);
  if (at < 0) return { releases: [], short: 0 };
  const n = spanLength(t.estimate);
  const start = at - n + 1;
  return { releases: order.slice(Math.max(0, start), at + 1), short: Math.max(0, -start) };
}

/** Releases an estimate occupies: whole sprints, at least one. */
export const spanLength = (estimate: number | null): number => Math.max(1, Math.ceil(estimate ?? 1));

/**
 * FTE-sprints a ticket costs in each release it spans: its estimate spread evenly.
 * A whole estimate of N costs exactly 1 in each of N releases; 0.5 costs 0.5 in one.
 */
export const costPerRelease = (estimate: number | null): number => (estimate ?? 1) / spanLength(estimate);

/**
 * Work that uses a release's capacity: open work, and work done there, since the
 * people were spent on it either way. Declined work is left out: it was not done.
 */
const usesCapacity = (t: Ticket): boolean => isOpen(t) || t.state === "Done";

/**
 * A release's load before rounding. Anything that adds to a load adds to this and
 * rounds once, so fractions cannot drift apart between screens. A span cut short by
 * the first release still spends the whole estimate, in the releases it has.
 */
export function rawLoad(tickets: Ticket[], release: string, s: Settings): number {
  return tickets.filter(usesCapacity).reduce((n, t) => {
    const span = spanOf(t, s).releases;
    return span.includes(release) ? n + (t.estimate ?? 1) / span.length : n;
  }, 0);
}

/**
 * A release's load, in FTE-SPRINTS: what each ticket whose span includes it
 * spends there, counting work already done as well as work still open.
 *
 * A ticket of three FTE-sprints occupies three releases and costs one in each,
 * rather than three in the release it ships in and none before.
 */
export function loadUnits(tickets: Ticket[], release: string, s: Settings): number {
  return settleLoad(rawLoad(tickets, release, s));
}

/** A raw load as shown and compared. Snapped first, so the order the shares were
 *  added in cannot tip a half one way or the other. */
export const settleLoad = (raw: number): number => roundUnits(Math.round(raw * 1e6) / 1e6);

/** Capacity left after a raw load: negative is over. The board and auto-optimize both ask this. */
export const roomFor = (capacity: number, raw: number): number => roundUnits(capacity - settleLoad(raw)) + 0;   // + 0: never -0

export type FillState = "room" | "full" | "over";

/** What a release can hold, in FTE-sprints: its own capacity, or the default. */
export const capacityOf = (s: Settings, release: string | null): number =>
  findSprint(s, release)?.capacity ?? s.commitTargetPerSprint;

/** How full a release is against its capacity, in FTE-sprints. */
export function fillState(
  tickets: Ticket[], release: string, s: Settings,
): { load: number; room: number; state: FillState } {
  const load = loadUnits(tickets, release, s);
  const room = roomFor(capacityOf(s, release), load);
  return { load, room, state: room < 0 ? "over" : room === 0 ? "full" : "room" };
}

export const findSprint = (s: Settings, name: string | null): Sprint | undefined =>
  name ? s.sprints.find((x) => x.name === name) : undefined;

/** Frozen: the freeze date has arrived, so new scope is a deliberate decision. */
export const isFrozen = (sp: Sprint | undefined, now = new Date()): boolean =>
  !!sp && sp.freeze !== null && daysSince(sp.freeze, now)! >= 0;

/** What to say when work is put in a frozen release: allowed, and reported. null if it is not frozen. */
export function freezeNotice(sp: Sprint | undefined, now = new Date()): string | null {
  if (!sp || !isFrozen(sp, now)) return null;
  const after = daysSince(sp.freeze!, now) ?? 0;
  const ago = after > 0 ? `, ${after} day${after === 1 ? "" : "s"} ago` : ", today";
  return `${sp.name} froze on ${sp.freeze}${ago}. This is scope after freeze.`;
}

/** Shipped: the release date has arrived. */
export const hasShipped = (sp: Sprint | undefined, now = new Date()): boolean =>
  !!sp && sp.release !== null && daysSince(sp.release, now)! >= 0;

export const daysToRelease = (sp: Sprint | undefined, now = new Date()): number | null =>
  daysUntil(sp?.release, now);

/** The current release: the earliest, in ship order, that has neither shipped nor frozen. */
export const currentRelease = (s: Settings, now = new Date()): Sprint | undefined =>
  releaseOrder(s.sprints).find((sp) => !hasShipped(sp, now) && !isFrozen(sp, now));

/** Its ship release ships after its due date. An undated release cannot be checked. */
export function shipsLate(t: Ticket, s: Settings): boolean {
  const sp = findSprint(s, t.sprint);
  return !!(t.dueDate && sp?.release && sp.release > t.dueDate);
}

/**
 * It would have had to start in a release that had already shipped when the plan
 * was made — or before the first release there is.
 *
 * Judged as of `planned`, not today: once v0.23 ships, a ticket spanning
 * v0.23–v0.24 has a shipped release in its span, and that is progress, not lateness.
 */
export function startsTooLate(t: Ticket, s: Settings): boolean {
  if (!isOpen(t) || !t.sprint) return false;
  const span = spanOf(t, s);
  if (span.short > 0) return true;
  const first = findSprint(s, span.releases[0] ?? null);
  return !!(first && t.planned && hasShipped(first, parseDate(t.planned)));
}

/** Derived "in progress": its span has reached the current release, or it is due at close-out. */
export function beingWorkedOn(t: Ticket, s: Settings, now = new Date()): boolean {
  if (!isOpen(t) || !t.sprint) return false;
  if (hasShipped(findSprint(s, t.sprint), now)) return true;
  const cur = currentRelease(s, now);
  if (!cur) return false;
  const order = releaseOrder(s.sprints).map((x) => x.name);
  const first = spanOf(t, s).releases[0];
  return first !== undefined && order.indexOf(first) <= order.indexOf(cur.name);
}
