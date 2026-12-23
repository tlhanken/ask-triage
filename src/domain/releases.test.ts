import { describe, expect, it } from "vitest";
import { riskAlerts } from "./assess";
import {
  freezeNotice,
  beingWorkedOn, capacityOf, costPerRelease, currentRelease, fillState, findSprint, hasShipped, loadUnits, releaseOrder, roomFor, settleLoad, spanLength, spanOf,
  startsTooLate,
} from "./releases";
import { type Ticket } from "./schema";
import { applyCloseOut } from "./decisions";
import { freshStore, moveTicketToSprint, updateTicket } from "./store";
import { NOW, freezeClock, mk, readyStore } from "./test-fixtures";

freezeClock();

describe("spans", () => {
  // freshStore's releases, in ship order: v0.21, v0.22 (shipped), v0.23 (current), v0.24, v0.25
  const settings = () => freshStore().settings;

  it("counts releases in ship-date order, not display order", () => {
    expect(releaseOrder(settings().sprints).map((x) => x.name)).toEqual(["v0.21", "v0.22", "v0.23", "v0.24", "v0.25"]);
    const undated = [...settings().sprints, { name: "v0.30", freeze: null, release: null, capacity: null }, { name: "v0.26", freeze: null, release: null, capacity: null }];
    expect(releaseOrder(undated).slice(-2).map((x) => x.name)).toEqual(["v0.26", "v0.30"]);
  });

  it("a ticket occupies as many releases as its estimate, ending where it ships", () => {
    expect(spanOf(mk({ sprint: "v0.24", estimate: 2 }), settings())).toEqual({ releases: ["v0.23", "v0.24"], short: 0 });
    expect(spanOf(mk({ sprint: "v0.22", estimate: 3 }), settings())).toEqual({ releases: ["v0.21", "v0.22"], short: 1 });
    expect(spanOf(mk({ sprint: null, estimate: 3 }), settings()).releases).toEqual([]);
    expect(spanOf(mk({ sprint: "v0.24", estimate: null }), settings()).releases).toEqual(["v0.24"]);
  });

  it("whole estimates cost one FTE-sprint in each release they span, as before", () => {
    const t: Ticket[] = [
      mk({ id: 1, estimate: 2, state: "Committed", sprint: "v0.24" }),
      mk({ id: 2, estimate: 3, state: "Committed", sprint: "v0.25" }),
    ];
    const st = settings();
    expect(loadUnits(t, "v0.23", st)).toBe(2);
    expect(loadUnits(t, "v0.24", st)).toBe(2);
    expect(loadUnits(t, "v0.25", st)).toBe(1);
    expect(fillState(t, "v0.24", { ...st, commitTargetPerSprint: 2 }).state).toBe("full");
    expect(fillState(t, "v0.24", { ...st, commitTargetPerSprint: 1 })).toEqual({ load: 2, room: -1, state: "over" });
  });

  it("a fraction spans whole sprints and spends its estimate evenly across them", () => {
    const st = settings();
    expect(spanLength(0.5)).toBe(1);
    expect(spanLength(2.5)).toBe(3);
    expect(spanLength(null)).toBe(1);
    expect(costPerRelease(0.5)).toBe(0.5);
    expect(costPerRelease(3)).toBe(1);
    expect(spanOf(mk({ sprint: "v0.25", estimate: 2.5 }), st).releases).toEqual(["v0.23", "v0.24", "v0.25"]);
    const t: Ticket[] = [
      mk({ id: 1, estimate: 0.5, state: "Committed", sprint: "v0.24" }),
      mk({ id: 2, estimate: 0.25, state: "Committed", sprint: "v0.24" }),
      mk({ id: 3, estimate: 2.5, state: "Committed", sprint: "v0.25" }),
    ];
    expect(loadUnits(t, "v0.24", st)).toBe(1.58);                 // 0.5 + 0.25 + 2.5 / 3
    expect(loadUnits(t, "v0.23", st)).toBe(0.83);
    expect(fillState(t, "v0.24", { ...st, commitTargetPerSprint: 1.5 })).toMatchObject({ room: -0.08, state: "over" });
  });

  it("fractions add up to an exact full, not a float near it", () => {
    const st = settings();
    const t = [0.1, 0.2].map((e, i) => mk({ id: i + 1, estimate: e, state: "Committed", sprint: "v0.24" }));
    expect(fillState(t, "v0.24", { ...st, commitTargetPerSprint: 0.3 })).toEqual({ load: 0.3, room: 0, state: "full" });
  });

  it("work done in a release still uses its capacity; declined work does not", () => {
    const st = settings();
    const t: Ticket[] = [
      mk({ id: 1, estimate: 1, state: "Done", sprint: "v0.22", closed: "2026-10-18" }),
      mk({ id: 2, estimate: 2, state: "Done", sprint: "v0.24", closed: "2026-10-18" }),  // spans v0.23–v0.24
      mk({ id: 3, estimate: 1, state: "Won't Do", sprint: "v0.22", closed: "2026-10-18" }),
      mk({ id: 4, estimate: 1, state: "Committed", sprint: "v0.22" }),
    ];
    expect(loadUnits(t, "v0.22", st)).toBe(2);
    expect(loadUnits(t, "v0.23", st)).toBe(1);
    expect(loadUnits(t, "v0.24", st)).toBe(1);
  });

  it("a release's own capacity overrides the default, and only for that release", () => {
    const st = settings();
    expect(st.commitTargetPerSprint).toBe(3);
    const own = { ...st, sprints: st.sprints.map((sp) => (sp.name === "v0.24" ? { ...sp, capacity: 1.5 } : sp)) };
    const t = [mk({ id: 1, estimate: 2, state: "Committed", sprint: "v0.24" })];
    expect(capacityOf(own, "v0.24")).toBe(1.5);
    expect(capacityOf(own, "v0.23")).toBe(3);
    expect(capacityOf(own, null)).toBe(3);
    expect(fillState(t, "v0.24", own)).toEqual({ load: 1, room: 0.5, state: "room" });
    expect(fillState([...t, mk({ id: 2, estimate: 1, state: "Committed", sprint: "v0.24" })], "v0.24", own).state).toBe("over");
    expect(fillState(t, "v0.23", own).room).toBe(2);
  });

  it("a growing estimate keeps the ship release and reaches further back", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.25", NOW);
    s = updateTicket(s, 1, { estimate: 2 }, NOW);
    const t = s.tickets.find((x) => x.id === 1)!;
    expect(t.sprint).toBe("v0.25");
    expect(spanOf(t, s.settings).releases).toEqual(["v0.24", "v0.25"]);
  });

  it("the current release is derived: the earliest neither shipped nor frozen", () => {
    expect(currentRelease(settings(), NOW)!.name).toBe("v0.23");
    expect(currentRelease(settings(), new Date(2026, 10, 2))!.name).toBe("v0.24");   // v0.23 ships 2026-11-01
  });
});

describe("starting too late", () => {
  it("is reported for work placed where it would have had to start in a shipped release", () => {
    // three sprints shipping in the current release: it would have started in v0.21
    const s = updateTicket(moveTicketToSprint(readyStore(3), 1, "v0.23", NOW), 1, {}, NOW);
    const t = s.tickets.find((x) => x.id === 1)!;
    expect(t.planned).toBe("2026-10-18");
    expect(startsTooLate(t, s.settings)).toBe(true);
    expect(riskAlerts(t, s.settings, NOW).map((a) => a.kind)).toContain("STARTS-LATE");
  });

  it("is not reported once a span has simply progressed", () => {
    // two sprints, planned in time to ship in v0.24: spans v0.23 and v0.24
    const s = moveTicketToSprint(readyStore(2), 1, "v0.24", NOW);
    const t = s.tickets.find((x) => x.id === 1)!;
    expect(startsTooLate(t, s.settings)).toBe(false);
    // later, v0.23 has shipped: progress, not lateness
    expect(hasShipped(findSprint(s.settings, "v0.23"), new Date(2026, 10, 5))).toBe(true);
    expect(startsTooLate(t, s.settings)).toBe(false);
    expect(beingWorkedOn(t, s.settings, NOW)).toBe(true);
  });

  it("is reported when the span runs off the front of the board", () => {
    const s = moveTicketToSprint(readyStore(9), 1, "v0.25", NOW);
    expect(startsTooLate(s.tickets.find((x) => x.id === 1)!, s.settings)).toBe(true);
  });

  it("carrying over does not make work late", () => {
    const shipped = new Date(2026, 10, 2);                         // v0.23 has shipped
    let s = moveTicketToSprint(readyStore(2), 1, "v0.23", new Date(2026, 9, 1));
    s = { ...s, tickets: s.tickets.map((t) => (t.id === 1 ? { ...t, planned: "2026-09-01" } : t)) };
    s = applyCloseOut(s, [{ id: 1, choice: "Carry over" }], shipped);
    const t = s.tickets.find((x) => x.id === 1)!;
    expect(t).toMatchObject({ sprint: "v0.24", carryovers: 1, planned: "2026-09-01" });
    expect(startsTooLate(t, s.settings)).toBe(false);
  });
});

describe("a span cut short by the first release", () => {
  it("still spends the whole estimate, in the releases it has", () => {
    const s = freshStore().settings;
    const first = releaseOrder(s.sprints)[0].name;
    expect(loadUnits([mk({ estimate: 3, sprint: first, state: "Committed" })], first, s)).toBe(3);
  });
});

describe("the freeze notice", () => {
  it("is given for a frozen release only, with how long ago", () => {
    const sp = { name: "v0.30", freeze: "2026-10-16", release: null, capacity: null };
    expect(freezeNotice(sp, NOW)).toBe("v0.30 froze on 2026-10-16, 2 days ago. This is scope after freeze.");
    expect(freezeNotice({ ...sp, freeze: "2026-11-01" }, NOW)).toBeNull();
    expect(freezeNotice(undefined, NOW)).toBeNull();
  });
});

describe("a load that lands on half a hundredth", () => {
  it("rounds the same whatever order its shares are added in", () => {
    expect(settleLoad(0.3 + 0.205 + 0.5)).toBe(settleLoad(0.5 + 0.3 + 0.205));
    expect(roomFor(0.998, 1)).toBe(0);
  });
});
