/**
 * Auto-optimize: propose ship releases for ranked work, explain the proposal
 * (including an empty one), and apply it. Also the release-date repair.
 */
import { derive } from "./assess";
import { addDays, iso } from "./dates";
import { rankedQueue } from "./prioritize";
import { capacityOf, compareSprints, costPerRelease, hasShipped, isFrozen, rawLoad, releaseOrder, roomFor, spanLength } from "./releases";
import { estimateLabel, type Sprint, ticketLabel } from "./schema";
import { moveTicketToSprint, type Store } from "./store";

// ---------------------------------------------------------------- auto-optimize

export interface Move {
  id: number;
  label: string;
  name: string;
  from: string | null;
  to: string;
  reason: string;
  /** Set when the proposal is placing work somewhere it knows is imperfect. */
  warning?: string;
}

/** A proposal plus everything needed to explain it, including when it is empty. */
export interface OptimizeResult {
  moves: Move[];
  /** Releases that could take work, in the order they were considered. */
  eligible: string[];
  /** Eligible, but already at capacity in work units. */
  full: string[];
  /** Eligible, and left over capacity — which a proposal never causes itself. */
  over: string[];
  /** Releases with no release date: usable, but not checkable against a due date. */
  undated: string[];
  /** Releases left out, and why. */
  skipped: { name: string; reason: "shipped" | "frozen" }[];
  /** Open, unscheduled tickets that were considered. */
  candidates: number;
  /** Candidates that got no release because nothing had room for them. */
  unplaced: number;
  /** Candidates whose own estimate exceeds capacity, so no release can take them. */
  tooBig: number;
}

/**
 * Propose ship releases for ready tickets that have none.
 *
 * Conservative by design: it never moves work that is already scheduled, never
 * unschedules anything, and never places a ticket that is not ready, so a manual
 * arrangement survives. A ticket of N FTE-sprints spans N releases (rounded up)
 * ending where it ships, spending its estimate evenly across them; every one must
 * be unshipped and have that much free, and
 * the ship release must not be frozen, because a freeze is about what ships.
 *
 * A release with no date is still usable — it just cannot be checked against a
 * due date, so it sorts last and any dated ticket shipping there is flagged.
 * Returning an empty proposal always comes with a reason, since a button that
 * does nothing must say why.
 */
export function optimizePlan(s: Store, now = new Date()): OptimizeResult {
  const cap = (name: string) => capacityOf(s.settings, name);
  const order = releaseOrder(s.settings.sprints);

  const skipped: OptimizeResult["skipped"] = [];
  for (const sp of order) {
    if (hasShipped(sp, now)) skipped.push({ name: sp.name, reason: "shipped" });
    else if (isFrozen(sp, now)) skipped.push({ name: sp.name, reason: "frozen" });
  }
  const unshipped = order.filter((sp) => !hasShipped(sp, now));
  const eligible = unshipped.filter((sp) => !isFrozen(sp, now));

  // Unrounded load in FTE-sprints, compared the way the board compares it: see roomFor.
  const load = new Map(order.map((sp) => [sp.name, rawLoad(s.tickets, sp.name, s.settings)]));
  const roomIn = (name: string) => roomFor(cap(name), load.get(name)!);

  // Only work a person has ranked in Prioritize, in that order: the ranking is the
  // human call on what matters, so the optimizer fills releases from the top of it.
  const candidates = rankedQueue(s).map((t) => derive(t, s.settings, now));

  /** The span a ticket of `n` releases costing `cost` in each would have shipping in `ship`, if it fits. */
  const spanAt = (ship: Sprint, n: number, cost: number): Sprint[] | null => {
    const at = unshipped.findIndex((x) => x.name === ship.name);
    if (at - n + 1 < 0) return null;                        // would start in a shipped release
    const span = unshipped.slice(at - n + 1, at + 1);
    return span.every((x) => roomFor(cap(x.name), load.get(x.name)! + cost) >= 0) ? span : null;
  };
  // Too big: no release still open to it could ever hold one release's share of it.
  const biggest = Math.max(0, ...eligible.map((sp) => cap(sp.name)));

  const moves: Move[] = [];
  let tooBig = 0;
  for (const t of candidates) {
    const n = spanLength(t.estimate);
    const cost = costPerRelease(t.estimate);
    if (n > unshipped.length || roomFor(biggest, cost) < 0) { tooBig += 1; continue; }
    const fits = eligible.filter((sp) => spanAt(sp, n, cost) !== null);
    if (fits.length === 0) continue;
    // The release has to ship on or before the due date to be any use.
    const inTime = t.dueDate ? fits.find((sp) => sp.release !== null && sp.release <= t.dueDate!) : fits[0];
    const ship = inTime ?? fits[0];
    const span = spanAt(ship, n, cost)!;
    for (const x of span) load.set(x.name, load.get(x.name)! + cost);

    const bits: string[] = [];
    if (t.priority === "Bug fix") bits.push("bug fix");
    else if (t.priority === "Critical") bits.push("critical");
    if (t.dueDate) bits.push(`due ${t.dueDate}`);
    bits.push(estimateLabel(t.estimate));

    const warning = !t.dueDate
      ? undefined
      : ship.release === null
        ? "this release has no date"
        : inTime
          ? undefined
          : "no release ships before its due date";

    const spanText = span.length > 1 ? `${span[0].name}–${ship.name}` : ship.name;
    moves.push({
      id: t.id,
      label: ticketLabel(t),
      name: t.name,
      from: null,
      to: ship.name,
      reason: `${bits.join(", ")} → ${spanText}, ${ship.release ? `ships ${ship.release}` : "no release date"}`,
      warning,
    });
  }

  return {
    moves,
    eligible: eligible.map((sp) => sp.name),
    full: eligible.filter((sp) => roomIn(sp.name) === 0).map((sp) => sp.name),
    over: eligible.filter((sp) => roomIn(sp.name) < 0).map((sp) => sp.name),
    undated: eligible.filter((sp) => sp.release === null).map((sp) => sp.name),
    skipped,
    candidates: candidates.length,
    unplaced: candidates.length - moves.length,
    tooBig,
  };
}

/** A plain-language account of a proposal — never empty when there is nothing. */
export function explainPlan(r: OptimizeResult): string {
  const constraints: string[] = [];
  const frozen = r.skipped.filter((x) => x.reason === "frozen").map((x) => x.name);
  const shipped = r.skipped.filter((x) => x.reason === "shipped").map((x) => x.name);
  if (frozen.length) constraints.push(`${frozen.join(", ")} frozen`);
  if (shipped.length) constraints.push(`${shipped.join(", ")} already shipped`);
  if (r.undated.length) constraints.push(`${r.undated.join(", ")} have no release date`);
  if (r.full.length) constraints.push(`${r.full.join(", ")} at capacity`);
  if (r.over.length) constraints.push(`${r.over.join(", ")} already over capacity`);
  if (r.tooBig > 0) constraints.push(`${r.tooBig} too big for the releases left`);
  if (r.candidates === 0) constraints.push("nothing ranked is waiting for a release — rank work in Prioritize");
  else if (r.unplaced > 0) constraints.push(`${r.unplaced} left unplaced`);

  if (r.moves.length === 0) {
    return constraints.length ? `Nothing to place — ${constraints.join("; ")}.` : "Nothing to place.";
  }
  return constraints.length ? `Limited by — ${constraints.join("; ")}.` : "";
}

/**
 * Give releases that have no dates a plain two-week cadence from today, oldest
 * version first. Repairs the gap left by saves that predate release dates.
 */
export function fillReleaseDates(s: Store, now = new Date()): Store {
  const undated = s.settings.sprints
    .filter((sp) => sp.release === null)
    .map((sp) => sp.name)
    .sort(compareSprints);
  if (undated.length === 0) return s;

  // Freeze a week before shipping when the sprint is long enough, or halfway
  // through a shorter sprint, so the first repaired release never freezes today.
  const lead = Math.min(7, Math.floor(s.settings.sprintLengthDays / 2));
  const dates: Record<string, { freeze: string; release: string }> = {};
  undated.forEach((name, i) => {
    const releaseIn = (i + 1) * s.settings.sprintLengthDays;
    dates[name] = { freeze: iso(addDays(now, releaseIn - lead)), release: iso(addDays(now, releaseIn)) };
  });

  return {
    ...s,
    settings: {
      ...s.settings,
      sprints: s.settings.sprints.map((sp) => (dates[sp.name] ? { ...sp, ...dates[sp.name] } : sp)),
    },
  };
}

/** Would two proposals move the same tickets to the same releases, and say the same about it? */
export const sameMoves = (a: Move[], b: Move[]): boolean =>
  a.length === b.length && a.every((m, i) =>
    m.id === b[i].id && m.to === b[i].to && m.reason === b[i].reason && m.warning === b[i].warning);

/** Apply a proposal. */
export function applyPlan(s: Store, moves: Move[], now = new Date()): Store {
  return moves.reduce((acc, m) => moveTicketToSprint(acc, m.id, m.to, now), s);
}
