import { describe, expect, it } from "vitest";
import { riskAlerts } from "./assess";
import { loadUnits, shipsLate } from "./releases";
import { applyCloseOut, markAlreadyComplete, recordDecision } from "./decisions";
import {
  checkReport, completeWithoutRelease, countByProject, countByType, facets, fillOutQueue, filterMatches, NO_PROJECT, pipeline,
  places, prioritizeView, projectMatches, releaseColumn, typeMatches,
} from "./pipeline";
import { rankedQueue, rankTicket } from "./prioritize";
import { freshStore, moveTicketToSprint, type Store, updateTicket } from "./store";
import { NOW, freezeClock, isoFromNow, mk, readyStore, unrankedStore } from "./test-fixtures";

freezeClock();

describe("Check", () => {
  it("reports work that ships after its due date, with why", () => {
    let s = readyStore();
    s = updateTicket(s, 1, { dueDate: isoFromNow(20), noHardDate: false }, NOW);
    s = moveTicketToSprint(s, 1, "v0.24", NOW);                    // ships in 42 days
    const rel = checkReport(s, NOW).find((r) => r.release === "v0.24")!;
    const alert = rel.rows[0].alerts.find((a) => a.kind === "WONT-FIT")!;
    expect(alert.why).toMatch(/after its due date/);
    expect(shipsLate(s.tickets.find((t) => t.id === 1)!, s.settings)).toBe(true);
  });

  it("reports a release over capacity, and closed tickets raise nothing", () => {
    let s = readyStore();
    s = { ...s, settings: { ...s.settings, commitTargetPerSprint: 1 } };
    s = moveTicketToSprint(s, 1, "v0.24", NOW);
    s = moveTicketToSprint(s, 2, "v0.24", NOW);
    const rel = checkReport(s, NOW).find((r) => r.release === "v0.24")!;
    expect(rel.alerts.map((a) => a.kind)).toContain("OVER-CAPACITY");
    s = recordDecision(s, 2, "Decline", "no", null, NOW);
    expect(checkReport(s, NOW).find((r) => r.release === "v0.24")?.alerts ?? []).toEqual([]);
  });

  it("catches a due date that has already passed", () => {
    const t = mk({ dueDate: isoFromNow(-5), state: "New" });
    expect(riskAlerts(t, freshStore().settings, NOW).map((a) => a.kind)).toContain("PAST-DUE");
    expect(riskAlerts({ ...t, state: "Done" }, freshStore().settings, NOW)).toEqual([]);
  });

  it("does not check work still in Fill out: its card already shows its risks", () => {
    const s = freshStore();                                            // nothing is ready
    expect(checkReport(s, NOW)).toEqual([]);
    expect(pipeline(s, NOW).check).toBe(0);
  });

  it("the header counts each step", () => {
    const s = readyStore();
    const p = pipeline(s, NOW);
    expect(p.fillOut).toBe(0);
    expect(p.prioritize).toBe(0);
    expect(p.schedule).toBe(s.tickets.length);
    expect(pipeline(freshStore(), NOW).fillOut).toBe(freshStore().tickets.length);
    expect(pipeline(unrankedStore(), NOW)).toMatchObject({ prioritize: s.tickets.length, schedule: 0 });
  });
});

describe("Prioritize view", () => {
  it("'no type' matches untyped work only; nothing chosen matches everything", () => {
    const typed = mk({ type: "Driver" });
    const untyped = mk({ type: null });
    expect(typeMatches(untyped, ["none"])).toBe(true);
    expect(typeMatches(typed, ["none"])).toBe(false);
    expect(typeMatches(typed, ["Driver", "Server"])).toBe(true);
    expect(typeMatches(untyped, [])).toBe(true);
    expect(countByType([typed, untyped, mk({ type: "Driver" })])).toMatchObject({ Driver: 2, none: 1, Server: 0, Hardware: 0 });
  });

  it("Hardware is a type like any other: filtered and counted on its own", () => {
    const hw = mk({ type: "Hardware" });
    expect(typeMatches(hw, ["Hardware"])).toBe(true);
    expect(typeMatches(hw, ["Driver"])).toBe(false);
    expect(countByType([hw, mk({ type: "Driver" })])).toMatchObject({ Hardware: 1, Driver: 1 });
  });

  // readyStore ranks every ticket 1..n; give them mixed types, and unrank the last two.
  const mixed = (): Store => {
    const s = readyStore();
    const types = ["Driver", "Front-end", "Driver", "Back-end", "Driver", "Front-end"] as const;
    return { ...s, tickets: s.tickets.map((t, i) => ({ ...t, type: types[i % types.length], rank: i < s.tickets.length - 2 ? i + 1 : null })) };
  };

  it("with no type chosen, shows everything", () => {
    const s = mixed();
    const v = prioritizeView(s, "size", { types: [] }, NOW);
    expect(v.ranked.length + v.unranked.length).toBe(s.tickets.length);
    expect(v.hidden).toBe(0);
  });

  it("filters both lists by type, and says how many it hides", () => {
    const s = mixed();
    const v = prioritizeView(s, "size", { types: ["Driver"] }, NOW);
    expect([...v.ranked.map((x) => x.ticket), ...v.unranked].every((t) => t.type === "Driver")).toBe(true);
    expect(v.hidden).toBe(s.tickets.filter((t) => t.type !== "Driver").length);
    expect(v.byType.Driver).toBe(s.tickets.filter((t) => t.type === "Driver").length);
  });

  it("several types at once", () => {
    const v = prioritizeView(mixed(), "size", { types: ["Driver", "Back-end"] }, NOW);
    expect(new Set([...v.ranked.map((x) => x.ticket.type), ...v.unranked.map((t) => t.type)])).toEqual(new Set(["Driver", "Back-end"]));
  });

  it("a filtered ticket keeps its place in the whole ranking", () => {
    const s = mixed();
    const v = prioritizeView(s, "size", { types: ["Front-end"] }, NOW);
    for (const { ticket, position } of v.ranked) expect(position + 1).toBe(ticket.rank);
  });

  it("a move made under the filter lands past the next shown ticket, leaving the others in order", () => {
    const s = mixed();
    const v = prioritizeView(s, "size", { types: ["Driver"] }, NOW);
    const [a, b] = v.ranked;                          // two Drivers with others between them
    const moved = rankTicket(s, b.ticket.id, a.position, NOW);
    const order = rankedQueue(moved).map((t) => t.id);
    expect(order.indexOf(b.ticket.id)).toBeLessThan(order.indexOf(a.ticket.id));
    const others = (st: Store) => rankedQueue(st).filter((t) => t.id !== b.ticket.id).map((t) => t.id);
    expect(others(moved)).toEqual(others(s));
  });
});

describe("Plan's project filter", () => {
  // readyStore's seed carries one to three projects per ticket; one goes on none.
  const onProjects = (): Store => {
    const s = readyStore();
    return { ...s, tickets: s.tickets.map((t, i) => (i === 0 ? { ...t, projects: [] } : t)) };
  };

  it("matches a ticket on any of its projects, and 'no project' only work on none", () => {
    const t = mk({ projects: ["Atlas", "Delta"] });
    expect(projectMatches(t, null)).toBe(true);
    expect(projectMatches(t, "Delta")).toBe(true);
    expect(projectMatches(t, "Cinder")).toBe(false);
    expect(projectMatches(t, NO_PROJECT)).toBe(false);
    expect(projectMatches(mk({ projects: [] }), NO_PROJECT)).toBe(true);
  });

  it("counts a ticket under each project it is on, once", () => {
    const counts = countByProject([mk({ projects: ["Atlas", "Atlas", "Delta"] }), mk({ projects: ["Atlas"] }), mk({ projects: [] })]);
    expect(counts).toEqual({ Atlas: 2, Delta: 1, [NO_PROJECT]: 1 });
  });

  it("narrows Prioritize by project, keeping each ticket's place in the whole ranking", () => {
    const s = onProjects();
    const v = prioritizeView(s, "size", { types: [], project: "Platform" }, NOW);
    const onPlatform = s.tickets.filter((t) => t.projects.includes("Platform"));
    expect(v.ranked.map((x) => x.ticket.id)).toEqual(onPlatform.map((t) => t.id));
    for (const { ticket, position } of v.ranked) expect(position + 1).toBe(ticket.rank);
    expect(v.hidden).toBe(s.tickets.length - onPlatform.length);
  });

  it("combines with the type filter, and counts each choice under the other", () => {
    const s = onProjects();
    const types = ["Driver", "Front-end"] as const;
    const typed = { ...s, tickets: s.tickets.map((t, i) => ({ ...t, type: types[i % 2] })) };
    const f = { types: ["Driver"] as const, project: "Atlas" };
    const both = typed.tickets.filter((t) => t.type === "Driver" && t.projects.includes("Atlas"));
    const v = prioritizeView(typed, "size", { ...f, types: [...f.types] }, NOW);
    expect(v.ranked.map((x) => x.ticket.id)).toEqual(both.map((t) => t.id));
    const fx = facets(typed.tickets, { types: ["Driver"], project: "Atlas" });
    expect(fx.byType["Front-end"]).toBe(typed.tickets.filter((t) => t.type === "Front-end" && t.projects.includes("Atlas")).length);
    expect(fx.byProject.Atlas).toBe(both.length);
    expect(fx.byProject[NO_PROJECT]).toBe(typed.tickets.filter((t) => t.type === "Driver" && t.projects.length === 0).length);
    expect(filterMatches(both[0], { types: ["Driver"], project: "Atlas" })).toBe(true);
  });
});

describe("places", () => {
  it("numbers each ticket where the screens show it, not by its stored rank", () => {
    // readyStore ranks 1..n; scheduling 1 and 2 leaves 3 at stored rank 3 but first in line
    let s = moveTicketToSprint(readyStore(), 1, "v0.24", NOW);
    s = moveTicketToSprint(s, 2, "v0.24", NOW);
    const p = places(s, NOW);
    expect(p.get(3)).toEqual({ place: "Ready to schedule", rank: 1 });
    expect(rankedQueue(s).map((t) => p.get(t.id)!.rank)).toEqual(rankedQueue(s).map((_, i) => i + 1));
    expect(releaseColumn(s, "v0.24", NOW).map((t) => p.get(t.id))).toEqual([
      { place: "v0.24", rank: 1 }, { place: "v0.24", rank: 2 },
    ]);
  });

  it("gives unranked, unfinished, set-aside and closed work its place with no number", () => {
    let s = unrankedStore();
    s = recordDecision(s, 2, "Defer", "later", "2026-11-02", NOW);
    s = recordDecision(s, 3, "Done", "already complete", null, NOW);
    s = updateTicket(s, 4, { estimate: null }, NOW);
    const p = places(s, NOW);
    expect(p.get(1)).toEqual({ place: "To rank", rank: null });
    expect(p.get(2)).toEqual({ place: "Deferred", rank: null });
    expect(p.get(3)).toEqual({ place: "Complete, no release", rank: null });
    expect(p.get(4)).toEqual({ place: "Fill out", rank: null });
    expect(p.size).toBe(s.tickets.length);
  });

  it("puts set-aside work in Fill out on its revisit day, as Plan does", () => {
    const s = recordDecision(unrankedStore(), 2, "Defer", "later", "2026-10-18", NOW);
    expect(places(s, NOW).get(2)).toEqual({ place: "Fill out", rank: null });
  });

  it("puts declined work under Won't Do, not in the release it no longer shows in", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.24", NOW);
    s = recordDecision(s, 1, "Decline", "no", null, NOW);
    expect(s.tickets.find((t) => t.id === 1)!.sprint).toBe("v0.24");
    expect(places(s, NOW).get(1)).toEqual({ place: "Won't Do", rank: null });
  });
});

describe("already complete", () => {
  it("closes an unfinished ticket from Fill out, with no release, and lists it as done without one", () => {
    const s0 = freshStore();
    const id = fillOutQueue(s0, NOW)[0].ticket.id;
    const s = recordDecision(s0, id, "Done", "already complete", null, NOW);
    expect(s.tickets.find((t) => t.id === id)).toMatchObject({ state: "Done", closed: "2026-10-18", sprint: null });
    expect(s.decisions[s.decisions.length - 1]).toMatchObject({ ticketId: id, action: "Done", sprint: null });
    expect(fillOutQueue(s, NOW).map((x) => x.ticket.id)).not.toContain(id);
    expect(completeWithoutRelease(s).map((t) => t.id)).toEqual([id]);
  });

  it("leaves out work that shipped in a release, and lists the newest first", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.22", NOW);
    s = applyCloseOut(s, [{ id: 1, choice: "Done" }], NOW);           // done in v0.22
    s = recordDecision(s, 2, "Done", "already complete", null, new Date(2026, 9, 10));
    s = recordDecision(s, 3, "Done", "already complete", null, NOW);
    expect(completeWithoutRelease(s).map((t) => t.id)).toEqual([3, 2]);
  });

  it("keeps work in its release when it is marked complete there, and its effort counts there", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.24", NOW);
    s = markAlreadyComplete(s, 1, NOW);
    expect(s.tickets.find((t) => t.id === 1)).toMatchObject({ state: "Done", closed: "2026-10-18", sprint: "v0.24" });
    expect(s.decisions[s.decisions.length - 1]).toMatchObject({ ticketId: 1, action: "Done", reason: "already complete", sprint: "v0.24" });
    expect(completeWithoutRelease(s).map((t) => t.id)).toEqual([]);
    expect(loadUnits(s.tickets, "v0.24", s.settings)).toBe(1);
  });

  it("takes work out of its release when closed in none", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.24", NOW);
    s = markAlreadyComplete(s, 1, NOW, null);
    expect(s.tickets.find((t) => t.id === 1)).toMatchObject({ state: "Done", sprint: null });
    expect(s.decisions[s.decisions.length - 1]).toMatchObject({ reason: "already complete", sprint: null });
    expect(completeWithoutRelease(s).map((t) => t.id)).toEqual([1]);
    expect(loadUnits(s.tickets, "v0.24", s.settings)).toBe(0);
  });

  it("closes set-aside or unplaced work in a release it was finished in", () => {
    let s = recordDecision(readyStore(), 2, "Defer", "maybe done already", "2026-11-16", NOW);
    s = markAlreadyComplete(s, 2, NOW, "v0.24");
    expect(s.tickets.find((t) => t.id === 2)).toMatchObject({ state: "Done", closed: "2026-10-18", sprint: "v0.24" });
    expect(s.decisions[s.decisions.length - 1]).toMatchObject({ ticketId: 2, action: "Done", reason: "already complete", sprint: "v0.24" });
    expect(loadUnits(s.tickets, "v0.24", s.settings)).toBe(1);
    expect(completeWithoutRelease(s).map((t) => t.id)).toEqual([]);
    // moved from one release to another as it closes
    let m = moveTicketToSprint(readyStore(), 3, "v0.25", NOW);
    m = markAlreadyComplete(m, 3, NOW, "v0.24");
    expect(m.tickets.find((t) => t.id === 3)!.sprint).toBe("v0.24");
    expect(loadUnits(m.tickets, "v0.25", m.settings)).toBe(0);
  });

  it("refuses a release that does not exist, and changes nothing", () => {
    const s = readyStore();
    expect(markAlreadyComplete(s, 2, NOW, "v9.99")).toBe(s);
  });

  it("closes from any open state, and leaves closed work alone", () => {
    let s = recordDecision(readyStore(), 2, "Defer", "later", "2026-11-16", NOW);
    s = markAlreadyComplete(s, 2, NOW);
    expect(s.tickets.find((t) => t.id === 2)!.state).toBe("Done");
    expect(markAlreadyComplete(s, 2, NOW)).toBe(s);                  // already closed: nothing recorded
    expect(markAlreadyComplete(s, 999, NOW)).toBe(s);
  });
});
