/**
 * The data model: tickets, releases and settings, and the fixed lists they draw on.
 * Types and constants only, plus the few labels derived straight from them.
 *
 * FIELD DISCIPLINE: every stored field must drive a decision, a flag, a score term
 * or a view. Anything that only restates other data is derived, never stored.
 */

/** The projects a fresh register starts with. */
export const DEFAULT_PROJECTS = ["Atlas", "Borealis", "Cinder", "Delta", "Platform"];

/** A project name. A plain string now that the list is data rather than a union. */
export type ProjectId = string;

/**
 * How many suggestions a picker renders at once.
 *
 * Rendering every match is what breaks a picker at a few hundred projects: the
 * list stops being scannable long before it stops being fast. The count of what
 * was left out is shown, so the cap narrows without hiding anything.
 */
export const PROJECT_SUGGESTION_CAP = 50;

export interface ProjectMatches<T extends string = string> {
  /** The suggestions to render, capped. */
  shown: T[];
  /** How many matched before the cap. */
  total: number;
  /** How many are in the list and not already chosen. */
  available: number;
}

/**
 * Filter a controlled list for a picker.
 *
 * Prefix matches rank above substring ones, because with a few hundred projects
 * typing "plat" must offer "Platform" before "WebPlatform". Ties keep the list's
 * own order, so the author's arrangement shows through.
 */
export function matchProjects<T extends string>(
  query: string,
  selected: readonly T[],
  all: readonly T[],
  cap = PROJECT_SUGGESTION_CAP,
): ProjectMatches<T> {
  const pool = all.filter((p) => !selected.includes(p));
  const q = query.trim().toLowerCase();
  if (!q) return { shown: pool.slice(0, cap), total: pool.length, available: pool.length };

  const order = new Map(all.map((p, i) => [p, i] as const));
  const matched = pool
    .filter((p) => p.toLowerCase().includes(q))
    .sort((a, b) =>
      Number(!a.toLowerCase().startsWith(q)) - Number(!b.toLowerCase().startsWith(q))
      || (order.get(a) ?? 0) - (order.get(b) ?? 0));

  return { shown: matched.slice(0, cap), total: matched.length, available: pool.length };
}

/**
 * Priority is how much this matters. It was called `type`, which never said what
 * it meant.
 *
 * A ticket's priority is null until someone chooses one: a default would stand in
 * for a decision nobody made. "Unclassified" is only how null is shown.
 *
 * Bug fix ranks above Critical: something already shipped is broken, which beats
 * any new work, however important.
 */
export const PRIORITIES = ["Bug fix", "Critical", "Should", "Nice-to-have"] as const;

export type Priority = (typeof PRIORITIES)[number];

export const priorityLabel = (p: Priority | null): string => p ?? "Unclassified";

/** Sort rank: Bug fix first, unset last. */
export const priorityRank = (p: Priority | null): number => (p === null ? PRIORITIES.length : PRIORITIES.indexOf(p));

/** Urgent work is flagged when unplanned and highlighted wherever it is listed. */
export const isUrgent = (p: Priority | null): boolean => p === "Bug fix" || p === "Critical";

/**
 * Type is which part of the system the work sits in — a different axis from
 * priority, and deliberately allowed to be unset. At intake you often do not know
 * yet; Fill out asks for it before the ticket can be scheduled.
 */
export const CATEGORIES = ["Front-end", "Back-end", "Driver", "Server", "Hardware"] as const;

export type Category = (typeof CATEGORIES)[number];

/**
 * How much effort it needs, in FTE-sprints: one person working one sprint. Any
 * number above zero (0.5 is half a sprint of one person's time), or null until
 * decided. Whole numbers mean what they always did: N sprints of one person.
 */
export const isEstimate = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** FTE-sprints to two places, so sums of fractions compare cleanly against capacity. */
export const roundUnits = (n: number): number => Math.round(n * 100) / 100;

/** 0.5, 2, 0.83: no trailing zeros, at most two places. */
export const formatUnits = (n: number): string => String(roundUnits(n));

export const estimateLabel = (n: number | null): string =>
  n === null ? "no estimate" : `${formatUnits(n)} FTE-sprint${n === 1 ? "" : "s"}`;

/**
 * Open work is New (no release) or Committed (has a ship release). Blocked and
 * Deferred come back on a revisit day. "In progress" is not stored: it is derived
 * from the release order (see beingWorkedOn).
 */
export const STATES = ["New", "Committed", "Blocked", "Deferred", "Won't Do", "Done"] as const;

export type State = (typeof STATES)[number];

export const FLAGS = ["UNPLANNED", "DATE-RISK", "SLIPPED", "STALE", "NO-DATE-OLD"] as const;

export type Flag = (typeof FLAGS)[number];

/** Accept is recorded when Fill out finishes a ticket, or returned work is taken on.
 *  Done and Carry over come from release close-out; Unschedule is "back to backlog". */
export const DECISIONS = ["Accept", "Defer", "Decline", "Block", "Done", "Carry over", "Unschedule"] as const;

export type DecisionAction = (typeof DECISIONS)[number];

export const CLOSED: State[] = ["Done", "Won't Do"];

/**
 * Three tiers. Only CORE is asked for; OPTIONAL is one click away; BACKGROUND
 * is set by the app or the loop and is shown but never hand-entered. Anything
 * not in these lists does not belong on a ticket.
 */
export const CORE_FIELDS = [
  "name", "summary", "projects", "externalUrl", "dueDate", "noHardDate", "estimate", "priority", "type",
] as const;

export const OPTIONAL_FIELDS = ["stakeholders", "notes"] as const;

export const BACKGROUND_FIELDS = ["state", "opened", "sprint", "planned", "carryovers", "lastTouched", "closed", "rank"] as const;

/**
 * The part of an edited ticket a person may write: core and optional. Background is
 * the app's, so an editor save never writes back the release or state it opened
 * with, which would undo a move made since.
 */
export function editableFields(t: Omit<Ticket, "id">): Partial<Ticket> {
  return Object.fromEntries([...CORE_FIELDS, ...OPTIONAL_FIELDS].map((k) => [k, t[k]])) as Partial<Ticket>;
}

export interface Ticket {
  id: number;

  // ---- core: what a person decides
  name: string;                  // short title
  summary: string;               // what it is / why it exists
  projects: ProjectId[];         // relevant projects, from the typesafe list
  externalUrl: string | null;    // external ticket links, one per line, its own first (labels derived)
  dueDate: string | null;        // ISO date; null = not answered, unless noHardDate
  noHardDate: boolean;           // chosen: there is no date to hit. Cleared by setting a date
  estimate: number | null;       // FTE-sprints of effort, above 0; null = not estimated yet
  priority: Priority | null;     // Bug fix / Critical / Should / Nice-to-have; null = not chosen
  type: Category | null;         // Front-end / Back-end / Driver / Server / Hardware; null = not known yet

  // ---- optional: available, never required
  stakeholders: string[];        // who is told about it
  notes: string;                 // freeform context that has nowhere else to live

  // ---- background metadata: set by the app
  state: State;
  opened: string | null;         // stamped on create
  sprint: string | null;         // the release it SHIPS in, e.g. "v0.24"; its span ends here
  planned: string | null;        // day the ship release or estimate was last set by a person
  carryovers: number;            // bumped when a release ships without it
  lastTouched: string | null;    // stamped on every edit
  closed: string | null;         // stamped on Done / Won't Do
  /** Place in the Prioritize ranking, 1 = most important; null = not ranked yet.
   *  Set only by ranking in Prioritize. Kept while the ticket is scheduled, so work
   *  sent back from a release returns to its place rather than to the bottom. */
  rank: number | null;
}

/** A release on the board: when it stops taking new scope, when it ships, and what it can hold. */
export interface Sprint {
  name: string;                // "v0.23"
  freeze: string | null;       // ISO date — feature freeze
  release: string | null;      // ISO date — release date
  capacity: number | null;     // FTE-sprints this release can hold; null = the default in Settings
}

export interface Settings {
  sprintLengthDays: number;
  /** FTE-sprints a release holds unless it sets its own: roughly the people working on it. */
  commitTargetPerSprint: number;
  throughputPerWeek: number;
  /** The controlled project list. Data, not a compile-time union. */
  projects: string[];
  sprints: Sprint[],             // the release columns, in display order
  weights: {
    bugFix: number;
    critical: number;
    should: number;
    urgencyHorizonDays: number;
    urgencyPerDay: number;
    agePer30Days: number;
    perCarryover: number;
    smallBonus: number;
    staleDays: number;
    dueRiskDays: number;
    noDateOldDays: number;
    slippageThreshold: number;   // carryovers at which SLIPPED fires
  };
}

export const DEFAULT_SETTINGS: Settings = {
  sprintLengthDays: 14,
  commitTargetPerSprint: 3,
  throughputPerWeek: 5,
  projects: [...DEFAULT_PROJECTS],
  sprints: [],                   // freshStore() fills dated defaults; see defaultSprints()
  weights: {
    bugFix: 150,
    critical: 100,
    should: 30,
    urgencyHorizonDays: 45,
    urgencyPerDay: 2,
    agePer30Days: 1,
    perCarryover: 8,
    smallBonus: 10,
    staleDays: 21,
    dueRiskDays: 21,
    noDateOldDays: 90,
    slippageThreshold: 2,
  },
};

export const isOpen = (t: Ticket): boolean => !CLOSED.includes(t.state);

const SAFE_LINKS = /\.safelinks\.protection\.(outlook\.com|office365\.us)$/i;
/** A Revel portal or issue link, without its key. Only these name a ticket. */
const PORTAL = String.raw`https?://[a-z0-9-]+\.atlassian\.net/(?:servicedesk/customer/portal/\d+|browse)/`;
/** Such a link, up to its key: anything after (tracking, a slash) is dropped. */
const CUST_LINK = new RegExp(`^(${PORTAL}CUST-\\d+)(?:[/?#].*)?$`, "i");

/**
 * A link field as pasted, made canonical. It may hold several links, one per line,
 * when several external tickets are the same real issue; the first is the ticket's
 * own. Each link is cleaned: links copied from Outlook are wrapped in Safe Links,
 * with the real address in its `url` parameter, so they are unwrapped; a Revel link
 * is cut at its key, dropping tracking such as `?sda_source=...`. Any other link is
 * only trimmed. Repeats are dropped. Blank means no link.
 */
export function cleanLink(raw: string | null | undefined): string | null {
  // Split at line breaks, and at spaces or commas only where a new link starts,
  // so plain text typed in the field stays whole.
  const parts = (raw ?? "").split(/\r?\n|[\s,]+(?=https?:\/\/)/i);
  const links = [...new Set(parts.map(cleanOne).filter((x) => x !== ""))];
  return links.length ? links.join("\n") : null;
}

function cleanOne(raw: string): string {
  let url = raw.trim().replace(/^,+|,+$/g, "").trim();
  if (!url) return "";
  try {
    const u = new URL(url);
    const inner = SAFE_LINKS.test(u.hostname) ? u.searchParams.get("url") : null;
    if (inner) url = inner.trim();
  } catch {
    return url;                     // not a URL: kept as typed
  }
  return url.match(CUST_LINK)?.[1] ?? url;
}

/** Every link a ticket holds, cleaned, its own first. */
export const externalLinks = (url: string | null | undefined): string[] => cleanLink(url)?.split("\n") ?? [];

/** May this be followed? Only a web address: the field also holds plain text, and a
 *  pasted or restored `javascript:` address must never become a link. */
export const isWebLink = (url: string): boolean => /^https?:\/\//i.test(url);

/** The label for one external link, derived rather than stored (e.g. "PX-118"). */
export function externalLabel(url: string | null | undefined): string {
  const clean = externalLinks(url)[0];
  if (!clean) return "";
  const m = clean.replace(/[?#].*$/, "").replace(/\/+$/, "").match(/[^/]+$/);
  return m ? m[0] : clean;
}

/** The app's own id for a ticket. Permanent: never reused, and survives a link changing. */
export const label = (id: number): string => `TKT-${String(id).padStart(2, "0")}`;

/** A Revel portal key at the end of a cleaned link, e.g. CUST-9001. */
const CUST_KEY = new RegExp(`^${PORTAL}(CUST-\\d+)$`, "i");

/**
 * What a ticket is called on screen and in records: its Revel key (CUST-9001) once it
 * has one, otherwise its app id (TKT-90). A TKT name therefore means the ask has no
 * Revel ticket yet and one still needs filing. The id stays the ticket's identity
 * underneath; this only chooses the name. Its own link is the first one.
 */
export const ticketLabel = (t: Pick<Ticket, "id" | "externalUrl">): string => {
  const m = externalLinks(t.externalUrl)[0]?.match(CUST_KEY);
  return m ? m[1].toUpperCase() : label(t.id);
};

/** No Revel ticket yet: it still needs one filed. */
export const needsCustTicket = (t: Pick<Ticket, "externalUrl">): boolean => !CUST_KEY.test(externalLinks(t.externalUrl)[0] ?? "");
