import { derive, type DerivedTicket } from "./assess";
import { iso } from "./dates";
import { places } from "./pipeline";
import { currentRelease } from "./releases";
import { externalLabel, externalLinks, isOpen, type ProjectId, ticketLabel } from "./schema";
import { type Decision, type Store } from "./store";

/** Export paths: a markdown summary for updating people, plus CSV/JSON. */

export function decisionsToMarkdown(s: Store, now = new Date()): string {
  const d: Decision[] = s.decisions.filter((x) => !x.restated);
  const by = (a: string) => d.filter((x) => x.action === a);
  const L: string[] = [];
  const cur = currentRelease(s.settings, now);
  L.push(`# Priority tracker — ${iso(now)}${cur ? ` (current release ${cur.name})` : ""}`);
  L.push("");
  L.push(`${d.length} decisions · ${by("Accept").length} accepted · ${by("Defer").length} deferred · ` +
         `${by("Decline").length} declined · ${by("Block").length} blocked · ` +
         `${by("Done").length} done · ${by("Carry over").length} carried over` +
         (by("Unschedule").length ? ` · ${by("Unschedule").length} unscheduled` : ""));
  L.push("");

  const section = (title: string, action: string, detail: (x: Decision) => string) => {
    const items = by(action);
    if (items.length === 0) return;
    L.push(`## ${title} (${items.length})`);
    for (const x of items) L.push(`- **${x.ticketLabel}** [${x.projects.join(", ")}] — ${detail(x)}`);
    L.push("");
  };

  const revisit = (x: Decision) => (x.revisit ? ` (revisit ${x.revisit})` : "");
  section("Accepted", "Accept", (x) => (x.sprint ? `ships in ${x.sprint}.` : "ready to schedule."));
  // Already complete was finished, not shipped at close-out; it still names its release.
  section("Done", "Done", (x) => (x.reason === "already complete"
    ? `already complete${x.sprint ? ` in ${x.sprint}` : ""}.`
    : x.sprint ? `shipped in ${x.sprint}.` : "done."));
  section("Carried over", "Carry over", (x) => `now ships in ${x.sprint}.`);
  section("Back to backlog", "Unschedule", (x) => x.reason || "back to backlog");
  section("Deferred", "Defer", (x) => `${x.reason}${revisit(x)}`);
  section("Declined — won't do", "Decline", (x) => x.reason || "declined");
  section("Blocked / handed back", "Block", (x) => `${x.reason || "needs input"}${revisit(x)}`);

  if (d.length === 0) L.push("_No decisions recorded yet._");
  return L.join("\n");
}

/** The project view, as text — one section per project, open tickets only. */
export function projectsToMarkdown(s: Store, now = new Date()): string {
  const projects = [...new Set(s.tickets.flatMap((t) => t.projects))].sort() as ProjectId[];
  const L: string[] = [`# Tickets by project — ${iso(now)}`, ""];
  for (const p of projects) {
    const rows = s.tickets
      .filter((t) => t.projects.includes(p) && isOpen(t))
      .sort((a, b) => derive(b, s.settings, now).score - derive(a, s.settings, now).score);
    L.push(`## ${p} (${rows.length} open)`);
    for (const t of rows) {
      const d = derive(t, s.settings, now);
      const ext = externalLinks(d.externalUrl).map(externalLabel).join(", ");
      L.push(`- **${d.name}** — ${d.state}${d.dueDate ? `, due ${d.dueDate}` : ""}` +
             `${d.sprint ? `, ${d.sprint}` : ""}${ext ? ` (${ext})` : ""}`);
    }
    L.push("");
  }
  return L.join("\n");
}

/** place and rank as in the JSON report: where the screens show a ticket, and its number
 *  there. The stored rank is left out, since it also counts scheduled work. */
export function registerToCsv(s: Store, now = new Date()): string {
  const cols = ["id", "name", "summary", "projects", "priority", "type", "stakeholders", "notes", "estimate",
    "state", "opened", "dueDate", "noHardDate", "sprint", "planned", "carryovers", "lastTouched", "closed", "place", "rank",
    "score", "flags", "externalUrl"];
  const q = (v: unknown): string => {
    const raw = v === null || v === undefined ? "" : String(v);
    // A spreadsheet runs text starting like this as a formula; the quote keeps it text.
    const t = typeof v === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  const where = places(s, now);
  const rows = s.tickets.map((t) => {
    const d: DerivedTicket = derive(t, s.settings, now);
    const p = where.get(t.id)!;
    return [d.id, d.name, d.summary, d.projects.join("; "), d.priority ?? "", d.type ?? "", d.stakeholders.join("; "), d.notes,
      d.estimate ?? "", d.state, d.opened, d.dueDate, d.noHardDate ? "yes" : "", d.sprint, d.planned, d.carryovers,
      d.lastTouched, d.closed, p.place, p.rank, d.score, d.flags.join("|"), d.externalUrl]
      .map(q).join(",");
  });
  return [cols.join(","), ...rows].join("\n");
}

/**
 * A self-describing snapshot for reading outside the app: each ticket carries its
 * name (CUST-9006 or TKT-90), where it sits and its number there, as the screens show
 * them, and its derived fields. The stored rank is left out: it also counts
 * scheduled work, so it does not match what anyone sees. Not a backup, since it
 * leaves out the history and the app cannot load it.
 */
export function toJson(s: Store, now = new Date()): string {
  const where = places(s, now);
  const decisions = s.decisions.filter((d) => !d.restated);
  return JSON.stringify(
    {
      about: "Priority tracker report. Read-only: the app cannot load it; the Full backup is the file that loads back. " +
        "place is where a ticket sits (a release, Ready to schedule, To rank, Fill out, or its state); " +
        "rank is its number there as the app shows it, 1 = top, null where that place has no order.",
      exportedAt: now.toISOString(),
      settings: s.settings,
      tickets: s.tickets.map((t) => {
        const { rank: _stored, ...d } = derive(t, s.settings, now);
        return { key: ticketLabel(t), ...where.get(t.id)!, ...d };
      }),
      decisions,
      stats: {
        total: s.tickets.length,
        open: s.tickets.filter(isOpen).length,
        decisions: decisions.length,
      },
    },
    null,
    2,
  );
}

/** The local day, for filenames — an evening export is dated today, not tomorrow. */
export const stamp = (now = new Date()): string => iso(now);
