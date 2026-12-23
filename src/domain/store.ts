/**
 * The register: its stored shape, how it is read and written, and the plain
 * edits to tickets, releases and projects. Every function is pure (store in, store
 * out); App wraps each in withHistory so it is labelled and revertible.
 */
import { iso } from "./dates";
import { compareSprints, defaultSprints } from "./releases";
import { CATEGORIES, cleanLink, type DecisionAction, DECISIONS, DEFAULT_PROJECTS, DEFAULT_SETTINGS, isEstimate, isOpen, PRIORITIES, type ProjectId, type Settings, type Sprint, STATES, type Ticket } from "./schema";
import { seedTickets } from "./seed";

export interface Decision {
  id: number;
  at: string;                 // ISO timestamp
  ticketId: number;
  ticketLabel: string;        // "TKT-07 — SSO for the partner portal"
  projects: ProjectId[];
  action: DecisionAction;
  reason: string;
  revisit: string | null;
  /** The release the ticket ships in after the decision, if any. */
  sprint: string | null;
  /** Logged again by a revert, so its revisit date is current. Not a new decision. */
  restated?: boolean;
}

/**
 * One recorded change: what is needed to undo it, and nothing more.
 *
 * History is a chain leading back from the current register. Each entry holds the
 * state, from immediately BEFORE the labelled action, of only what the action
 * changed. So a revert starts from the register as it is now and steps back through
 * the entries, newest first. The current register is the starting point, which is
 * why no full copy is stored anywhere in the history.
 */
export interface Snapshot {
  at: string;
  label: string;
  /** Before-state of each ticket the change touched, keyed by id. null means the
   *  ticket did not exist yet, so undoing the change removes it. Tickets the change
   *  did not touch are left out: that omission is the whole saving. */
  tickets: Record<string, Ticket | null>;
  /** The ticket ids in order, before the change. Only present when the change
   *  added, removed or reordered tickets, so a revert puts each one back in place. */
  order?: number[];
  /** Settings before the change, only when the change altered them. */
  settings?: Settings;
  /** The id of the first decision the change logged, when it logged any. A revert
   *  reads it to know what has been decided since. */
  decided?: number;
  /** Structured form of the action, when it is one we can describe. Lets the
   *  board answer questions like "what was added after the freeze?" without
   *  storing anything on the ticket itself. */
  op?: { kind: "move"; ticketId: number; sprint: string | null };
}

/** The stored format. 4: history entries record changes, not full states.
 *  5: the plan workflow — nullable estimate and priority, noHardDate, planned.
 *  6: Prioritize — every ticket carries a rank.
 *  7: Bug fix priority — settings carry its draft-score weight. */
export const STORE_VERSION = 8;

export interface Store {
  version: typeof STORE_VERSION;
  tickets: Ticket[];
  decisions: Decision[];
  settings: Settings;
  nextTicketId: number;
  nextDecisionId: number;
  history: Snapshot[];
}


export const clone = (t: Ticket): Ticket => ({
  ...t,
  projects: [...t.projects],
  stakeholders: [...t.stakeholders],
});

export function freshStore(now = new Date()): Store {
  const tickets = seedTickets(now);
  return {
    version: STORE_VERSION,
    tickets,
    decisions: [],
    settings: {
      ...DEFAULT_SETTINGS,
      sprints: defaultSprints(now),
      projects: [...DEFAULT_SETTINGS.projects],
      weights: { ...DEFAULT_SETTINGS.weights },
    },
    nextTicketId: tickets.reduce((m, t) => Math.max(m, t.id), 0) + 1,
    nextDecisionId: 1,
    history: [],
  };
}

export type RestoreCheck = { ok: true } | { ok: false; reason: string };

/**
 * A backup in place of the register, whole: tickets, releases, settings, decisions
 * and history. Mixing a backup into the current register would tie the current
 * history and decisions to whatever tickets the backup gave those ids, so nothing
 * of the current register is kept but its id counters, which carry on past both, so
 * no id is reused. The app keeps the replaced register as a file: that is the way back.
 */
export function restoreBackup(s: Store, backup: Store): Store {
  return {
    ...backup,
    nextTicketId: Math.max(s.nextTicketId, backup.nextTicketId),
    nextDecisionId: Math.max(s.nextDecisionId, backup.nextDecisionId),
  };
}

/** Is there anything to restore? A backup with no tickets never is. */
export function checkRestore(s: Store, backup: Store): RestoreCheck {
  if (backup.tickets.length === 0) return { ok: false, reason: "the backup has no tickets" };
  if (serialize(restoreBackup(s, backup)) === serialize(s)) return { ok: false, reason: "the backup matches the register already" };
  return { ok: true };
}

// The shape checks behind readStore. Each one guards something a screen or a
// planning rule reads without checking: a decision's projects are joined, a
// release's dates are compared as strings, a history entry's time is parsed.
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isId = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isText = (x: unknown): x is string => typeof x === "string";
const textOrNull = (x: unknown): boolean => x === null || isText(x);
const isTextList = (x: unknown): boolean => Array.isArray(x) && x.every(isText);
const oneOf = (list: readonly string[]) => (x: unknown): boolean => isText(x) && list.includes(x);
const unique = (xs: unknown[]): boolean => new Set(xs).size === xs.length;

export function validTicket(t: unknown, nextId: number): boolean {
  return isObj(t) && isId(t.id) && t.id < nextId &&
    isText(t.name) && isText(t.summary) && isText(t.notes) &&
    isTextList(t.projects) && isTextList(t.stakeholders) &&
    textOrNull(t.externalUrl) && textOrNull(t.dueDate) && typeof t.noHardDate === "boolean" &&
    (t.estimate === null || isEstimate(t.estimate)) &&
    (t.priority === null || oneOf(PRIORITIES)(t.priority)) &&
    (t.type === null || oneOf(CATEGORIES)(t.type)) &&
    oneOf(STATES)(t.state) &&
    ["opened", "sprint", "planned", "lastTouched", "closed"].every((k) => textOrNull(t[k])) &&
    isNum(t.carryovers) && (t.rank === null || isNum(t.rank));
}

function validDecision(d: unknown, nextId: number): boolean {
  return isObj(d) && isId(d.id) && d.id < nextId && isText(d.at) && isId(d.ticketId) &&
    isText(d.ticketLabel) && isTextList(d.projects) && oneOf(DECISIONS)(d.action) &&
    isText(d.reason) && textOrNull(d.revisit) && textOrNull(d.sprint);
}

const validSprint = (sp: unknown): boolean =>
  isObj(sp) && isText(sp.name) && textOrNull(sp.freeze) && textOrNull(sp.release) &&
  (sp.capacity === null || isNum(sp.capacity));

export function validSettings(x: unknown): boolean {
  return isObj(x) && isNum(x.sprintLengthDays) && isNum(x.commitTargetPerSprint) && isNum(x.throughputPerWeek) &&
    isObj(x.weights) && Object.keys(DEFAULT_SETTINGS.weights).every((k) => isNum((x.weights as Record<string, unknown>)[k])) &&
    Array.isArray(x.sprints) && x.sprints.every(validSprint) && unique(x.sprints.map((sp) => sp.name));
}

/** Only what a screen reads before a revert checks the rest (readableEntry). */
const validEntry = (h: unknown): boolean => isObj(h) && isText(h.at) && isText(h.label) && isObj(h.tickets);

/** Validate the parsed shape. Unknown extra fields are ignored; a wrong one refuses the whole register. */
function looksValid(s: unknown): s is Store {
  if (!isObj(s) || s.version !== STORE_VERSION || !isId(s.nextTicketId) || !isId(s.nextDecisionId)) return false;
  const { tickets, decisions, history } = s;
  return Array.isArray(tickets) && tickets.every((t) => validTicket(t, s.nextTicketId as number)) &&
    unique(tickets.map((t) => t.id)) &&
    Array.isArray(decisions) && decisions.every((d) => validDecision(d, s.nextDecisionId as number)) &&
    unique(decisions.map((d) => d.id)) &&
    validSettings(s.settings) &&
    // A missing history is repaired on the way in; a revert checks each entry in full.
    (!Array.isArray(history) || history.every(validEntry));
}

/**
 * Projects were a compile-time list before they were data, so a save that
 * predates them has none. Seed that list in.
 *
 * A ticket may also name a project the list does not carry — from an older save,
 * or from a project removed while the ticket was elsewhere. Those names are
 * unioned in, because the alternative is a ticket that no project view can show,
 * which is silent disappearance rather than a missing label.
 */
function migrateProjects(settingsProjects: unknown, tickets: Ticket[]): string[] {
  const carried = Array.isArray(settingsProjects)
    ? settingsProjects.filter((p): p is string => typeof p === "string" && p.trim() !== "")
    : [];
  const list = carried.length > 0 ? carried : [...DEFAULT_PROJECTS];
  const missing = [...new Set(tickets.flatMap((t) => t.projects))]
    .filter((p) => !list.includes(p))
    .sort();
  return [...list, ...missing];
}

/**
 * Repair what a valid save can still get wrong. Used by EVERY load path —
 * localStorage, the file endpoint, and a file the user picks.
 *
 * Older formats are not converted: the stored version is checked first, and a
 * save from an earlier one is refused whole (the server keeps the old file when a
 * save in the new format replaces it). What is left is integrity: a missing
 * history, and project names the tickets carry but the list has lost.
 */
export function migrateStore(parsed: unknown): Store {
  const s = parsed as Store;
  return {
    ...s,
    history: Array.isArray(s.history) ? s.history : [],
    settings: { ...s.settings, projects: migrateProjects(s.settings.projects, s.tickets) },
  };
}

/**
 * Parse, validate and migrate a stored register — the ONE way in, used by every
 * load path (browser storage, the file endpoint, a file the user picks). A path
 * that skips any of the three is how one copy arrives badly typed while another
 * arrives fine. Returns null for anything that is not a register this version can
 * read, so it is refused whole rather than loaded in part.
 */
export function readStore(raw: string): Store | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return looksValid(parsed) ? migrateStore(parsed) : null;
  } catch {
    return null;
  }
}


/**
 * The register as it is written to disk: indented, with a trailing newline.
 *
 * Nothing diffs this file automatically — it is untracked, and the History tab is
 * what reverts it. But it is the durable record, and it does get read and
 * hand-compared against a saved copy. Written compact, every save is a single 6KB
 * line: unreadable, and no two versions can be told apart by eye. Indented, a
 * change to one ticket is a change to a few lines. The trailing newline keeps it
 * a well-formed text file.
 */
export function serialize(s: Store): string {
  return `${JSON.stringify(s, null, 2)}\n`;
}

/** Only the fields a person decides, all unset: a default never stands in for a decision. */
export const blankTicket = (now = new Date()): Omit<Ticket, "id"> => ({
  name: "",
  summary: "",
  projects: [],
  externalUrl: null,
  dueDate: null,
  noHardDate: false,
  estimate: null,
  priority: null,
  type: null,
  stakeholders: [],
  notes: "",
  state: "New",
  opened: iso(now),
  sprint: null,
  planned: null,
  carryovers: 0,
  lastTouched: iso(now),
  closed: null,
  rank: null,
});

// ---------------------------------------------------------------- ticket CRUD

export function createTicket(s: Store, draft: Omit<Ticket, "id">): Store {
  const t: Ticket = {
    ...draft,
    id: s.nextTicketId,
    projects: [...draft.projects],
    stakeholders: [...draft.stakeholders],
    externalUrl: cleanLink(draft.externalUrl),
  };
  return { ...s, tickets: [...s.tickets, t], nextTicketId: s.nextTicketId + 1 };
}

/**
 * Apply a patch to one ticket and keep its invariants:
 *
 * - a due date and "no hard date" never both hold — the newer answer wins;
 * - an open ticket with a ship release is Committed, without one it is New;
 * - `planned` is stamped when a person sets the ship release or changes the
 *   estimate of scheduled work, and cleared when it is unscheduled.
 */
export function patchTicket(t: Ticket, patch: Partial<Ticket>, now = new Date()): Ticket {
  const next: Ticket = {
    ...t,
    ...patch,
    projects: patch.projects ? [...patch.projects] : t.projects,
    stakeholders: patch.stakeholders ? [...patch.stakeholders] : t.stakeholders,
    lastTouched: patch.lastTouched ?? iso(now),
  };
  if ("externalUrl" in patch) next.externalUrl = cleanLink(patch.externalUrl);
  if (patch.dueDate && patch.dueDate !== t.dueDate) next.noHardDate = false;
  else if (patch.noHardDate && !t.noHardDate) next.dueDate = null;

  if (next.state === "New" || next.state === "Committed") next.state = next.sprint ? "Committed" : "New";
  if (!next.sprint) next.planned = null;
  else if (next.sprint !== t.sprint || (next.estimate !== t.estimate && t.sprint)) {
    next.planned = patch.planned !== undefined ? patch.planned : iso(now);
  }
  return next;
}

/** Patch a ticket — this is "edit in the browser". Any edit re-stamps
 *  lastTouched unless the caller set it explicitly. */
export function updateTicket(s: Store, id: number, patch: Partial<Ticket>, now = new Date()): Store {
  return { ...s, tickets: s.tickets.map((t) => (t.id === id ? patchTicket(t, patch, now) : t)) };
}

/**
 * Remove a ticket. Its decisions stay: the decision log is an append-only record
 * of what was decided at the time, and it is also where a deferral's revisit
 * date lives — so dropping them would leave a deleted-then-restored ticket that
 * never comes back from its deferral.
 */
export function deleteTicket(s: Store, id: number): Store {
  if (!s.tickets.some((t) => t.id === id)) return s;
  return closeRankGaps({ ...s, tickets: s.tickets.filter((t) => t.id !== id) });
}

/**
 * Renumber open ranked tickets 1..n after one closes or is deleted. Moving up
 * because of it is not work on a ticket, so nothing but the rank changes.
 */
export function closeRankGaps(s: Store): Store {
  const rank = new Map(s.tickets
    .filter((t) => isOpen(t) && t.rank !== null)
    .sort((a, b) => a.rank! - b.rank! || a.id - b.id)
    .map((t, i) => [t.id, i + 1]));
  if (s.tickets.every((t) => !rank.has(t.id) || rank.get(t.id) === t.rank)) return s;
  return { ...s, tickets: s.tickets.map((t) => (rank.has(t.id) && rank.get(t.id) !== t.rank ? { ...t, rank: rank.get(t.id)! } : t)) };
}

/** Add a release column, slotted in by version. Dates start empty. */
export function addSprint(s: Store, name: string): Store {
  const clean = name.trim();
  if (!clean || s.settings.sprints.some((x) => x.name === clean)) return s;
  const at = s.settings.sprints.findIndex((x) => compareSprints(clean, x.name) > 0);
  const sprints = [...s.settings.sprints];
  const fresh: Sprint = { name: clean, freeze: null, release: null, capacity: null };
  if (at < 0) sprints.push(fresh);
  else sprints.splice(at, 0, fresh);
  return { ...s, settings: { ...s.settings, sprints } };
}

/** Set a release's freeze or release date, or its own capacity (null = the default). */
export function updateSprint(s: Store, name: string, patch: Partial<Omit<Sprint, "name">>): Store {
  return {
    ...s,
    settings: {
      ...s.settings,
      sprints: s.settings.sprints.map((sp) => (sp.name === name ? { ...sp, ...patch } : sp)),
    },
  };
}

/** Shift a release one place left (-1) or right (+1) in the display order. */
export function shiftSprint(s: Store, name: string, delta: -1 | 1): Store {
  const sprints = [...s.settings.sprints];
  const i = sprints.findIndex((x) => x.name === name);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= sprints.length) return s;
  [sprints[i], sprints[j]] = [sprints[j], sprints[i]];
  return { ...s, settings: { ...s.settings, sprints } };
}

/** Remove a release column; tickets in it become unscheduled, not deleted. */
export function removeSprint(s: Store, name: string, now = new Date()): Store {
  const kept = { ...s, settings: { ...s.settings, sprints: s.settings.sprints.filter((x) => x.name !== name) } };
  return {
    ...kept,
    tickets: kept.tickets.map((t) => (t.sprint === name ? patchTicket(t, { sprint: null }, now) : t)),
  };
}

/**
 * Set the release a ticket ships in (or none). Placing work by hand is allowed for
 * any open ticket, ready or not; placing it takes it on, so a blocked or deferred
 * ticket becomes committed work again. A release that does not exist changes nothing.
 */
export function moveTicketToSprint(s: Store, id: number, sprint: string | null, now = new Date()): Store {
  const t = s.tickets.find((x) => x.id === id);
  if (!t || !isOpen(t)) return s;
  if (sprint && !s.settings.sprints.some((x) => x.name === sprint)) return s;
  return updateTicket(s, id, { sprint, state: sprint ? "Committed" : "New" }, now);
}

/** Add a project to the controlled list. Blank names and duplicates are refused. */
export function addProject(s: Store, name: string): Store {
  const clean = name.trim();
  if (!clean || s.settings.projects.includes(clean)) return s;
  return { ...s, settings: { ...s.settings, projects: [...s.settings.projects, clean] } };
}

/**
 * Rename a project in the list and on every ticket that carries it.
 *
 * A blank name, an unchanged one, or one already in the list is refused by
 * returning the store unchanged, so nothing is recorded and two projects are never
 * merged by accident. The decision log keeps the old name: it records what was
 * true when each decision was made.
 */
export function renameProject(s: Store, from: string, to: string): Store {
  const clean = to.trim();
  if (!clean || clean === from || !s.settings.projects.includes(from) || s.settings.projects.includes(clean)) return s;
  return {
    ...s,
    settings: { ...s.settings, projects: s.settings.projects.map((p) => (p === from ? clean : p)) },
    tickets: s.tickets.map((t) =>
      t.projects.includes(from) ? { ...t, projects: t.projects.map((p) => (p === from ? clean : p)) } : t),
  };
}

/** Sort rank for a due date: dated first (by date), then "no hard date", then unanswered. */
const dueRank = (t: Ticket): [number, string] =>
  t.dueDate ? [0, t.dueDate] : t.noHardDate ? [1, ""] : [2, ""];

/** A project's tickets, open ones by default, sorted by due date. */
export function projectTickets(s: Store, project: string, includeClosed = false): Ticket[] {
  return byDue(s.tickets.filter((t) => t.projects.includes(project) && (includeClosed || isOpen(t))));
}

/**
 * Tickets that belong to no project, sorted the same way. No project view would
 * otherwise show them, so they would be seen only by searching the Register.
 */
export function unassignedTickets(s: Store, includeClosed = false): Ticket[] {
  return byDue(s.tickets.filter((t) => t.projects.length === 0 && (includeClosed || isOpen(t))));
}

const byDue = (ts: Ticket[]): Ticket[] =>
  ts.sort((a, b) => {
    const [ra, da] = dueRank(a);
    const [rb, db] = dueRank(b);
    return ra - rb || da.localeCompare(db) || a.id - b.id;
  });

/** How many tickets currently carry a project. */
export const projectUsage = (s: Store, name: string): number =>
  s.tickets.filter((t) => t.projects.includes(name)).length;

/**
 * Remove a project from the list AND detach it from every ticket carrying it.
 *
 * Detaching is the point. Leaving the name on the tickets would keep them out of
 * every project view, so the tickets would vanish from the only place that shows
 * them — a worse outcome than losing a label. The whole action goes through the
 * history layer, so a mistaken delete is revertible.
 */
export function removeProject(s: Store, name: string): Store {
  return {
    ...s,
    settings: { ...s.settings, projects: s.settings.projects.filter((p) => p !== name) },
    tickets: s.tickets.map((t) =>
      t.projects.includes(name) ? { ...t, projects: t.projects.filter((p) => p !== name) } : t),
  };
}
