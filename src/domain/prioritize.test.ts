import { describe, expect, it } from "vitest";
import { markAlreadyComplete, recordDecision } from "./decisions";
import { revertTo, withHistory } from "./history";
import { prioritizeQueue, pipeline, projectReach, scheduleQueue } from "./pipeline";
import { isUnranked, rankedQueue, rankTicket, roomFor, unrankTicket } from "./prioritize";
import { isOpen } from "./schema";
import { deleteTicket, freshStore, moveTicketToSprint, type Store, updateTicket } from "./store";
import { NOW, freezeClock, readyStore, unrankedStore } from "./test-fixtures";

freezeClock();

const ids = (ts: { id: number }[]) => ts.map((t) => t.id);
const ranks = (s: ReturnType<typeof readyStore>) =>
  s.tickets.filter((t) => t.rank !== null).map((t) => t.rank!).sort((a, b) => a - b);

describe("Prioritize: what waits to be ranked", () => {
  it("holds ready, unscheduled work nobody has ranked, and only that", () => {
    const s = unrankedStore();
    expect(prioritizeQueue(s, "size", NOW)).toHaveLength(s.tickets.length);
    expect(scheduleQueue(s)).toEqual([]);
    expect(pipeline(s, NOW)).toMatchObject({ fillOut: 0, prioritize: s.tickets.length, schedule: 0 });
    expect(prioritizeQueue(freshStore(), "size", NOW)).toEqual([]);   // not filled out: still in Fill out
  });

  it("sorts biggest effort first by default, and by priority, score or due date on request", () => {
    let s = unrankedStore();
    s = updateTicket(s, 3, { estimate: 4 }, NOW);
    s = updateTicket(s, 5, { estimate: 3 }, NOW);
    expect(ids(prioritizeQueue(s, "size", NOW)).slice(0, 2)).toEqual([3, 5]);
    const pri = prioritizeQueue(s, "priority", NOW).map((t) => t.priority);
    expect(pri.indexOf("Critical")).toBeLessThan(Math.max(pri.lastIndexOf("Should"), 0) + 1);
    const due = prioritizeQueue(s, "due", NOW).map((t) => t.dueDate ?? "9999");
    expect([...due].sort()).toEqual(due);
  });

  it("sorts cross-functional work first: the asks touching the most projects", () => {
    let s = unrankedStore();
    s = updateTicket(s, 7, { projects: ["Atlas", "Borealis", "Cinder", "Delta"] }, NOW);
    s = updateTicket(s, 2, { projects: ["Atlas", "Borealis", "Cinder"] }, NOW);
    const q = prioritizeQueue(s, "reach", NOW);
    expect(ids(q).slice(0, 2)).toEqual([7, 2]);
    const reach = q.map(projectReach);
    expect([...reach].sort((a, b) => b - a)).toEqual(reach);
  });

  it("counts each project once, however a ticket lists it", () => {
    expect(projectReach({ ...unrankedStore().tickets[0], projects: ["Atlas", "Atlas"] })).toBe(1);
    expect(projectReach({ ...unrankedStore().tickets[0], projects: [] })).toBe(0);
  });

  it("unranked work stays put: nothing ages it out of the step", () => {
    const s = unrankedStore();
    const later = new Date(NOW.getTime() + 60 * 86_400_000);
    expect(prioritizeQueue(s, "size", later)).toHaveLength(s.tickets.length);
  });
});

describe("Prioritize: ranking", () => {
  it("ranking moves work to Schedule, in the order given", () => {
    let s = unrankedStore();
    s = rankTicket(s, 4, 0, NOW);
    s = rankTicket(s, 2, 1, NOW);
    s = rankTicket(s, 7, 0, NOW);                                   // to the top
    expect(ids(rankedQueue(s))).toEqual([7, 4, 2]);
    expect(ranks(s)).toEqual([1, 2, 3]);
    expect(ids(scheduleQueue(s))).toEqual([7, 4, 2]);
    expect(prioritizeQueue(s, "size", NOW).map((t) => t.id)).not.toContain(7);
  });

  it("re-ranking moves within the list, and a position past the end puts it last", () => {
    let s = unrankedStore();
    for (const [i, id] of [1, 2, 3, 4].entries()) s = rankTicket(s, id, i, NOW);
    s = rankTicket(s, 1, 2, NOW);                                   // 1 down to third
    expect(ids(rankedQueue(s))).toEqual([2, 3, 1, 4]);
    s = rankTicket(s, 2, 99, NOW);
    expect(ids(rankedQueue(s))).toEqual([3, 1, 4, 2]);
    expect(ranks(s)).toEqual([1, 2, 3, 4]);
  });

  it("an unchanged position changes nothing, so History records nothing", () => {
    let s = unrankedStore();
    s = rankTicket(s, 1, 0, NOW);
    s = rankTicket(s, 2, 1, NOW);
    expect(rankTicket(s, 2, 1, NOW)).toBe(s);
    expect(withHistory(s, "rank", (c) => rankTicket(c, 2, 1, NOW), NOW).history).toHaveLength(s.history.length);
  });

  it("unranking sends work back to Prioritize and closes the gap", () => {
    let s = unrankedStore();
    for (const [i, id] of [1, 2, 3].entries()) s = rankTicket(s, id, i, NOW);
    s = unrankTicket(s, 2, NOW);
    expect(ids(rankedQueue(s))).toEqual([1, 3]);
    expect(ranks(s)).toEqual([1, 2]);
    expect(isUnranked(s.tickets.find((t) => t.id === 2)!)).toBe(true);
  });

  it("refuses work that is not filled out, scheduled, or closed", () => {
    const fresh = freshStore();
    expect(rankTicket(fresh, 1, 0, NOW)).toBe(fresh);               // not ready
    let s = moveTicketToSprint(unrankedStore(), 1, "v0.24", NOW);
    expect(rankTicket(s, 1, 0, NOW)).toBe(s);                       // in a release
    s = recordDecision(s, 2, "Done", "already complete", null, NOW);
    expect(rankTicket(s, 2, 0, NOW)).toBe(s);                       // closed
  });

  it("a scheduled ticket keeps its rank, and returns to its place when sent back", () => {
    let s = unrankedStore();
    for (const [i, id] of [1, 2, 3].entries()) s = rankTicket(s, id, i, NOW);
    s = moveTicketToSprint(s, 2, "v0.24", NOW);
    expect(ids(rankedQueue(s))).toEqual([1, 3]);
    s = rankTicket(s, 4, 1, NOW);                                   // between 1 and 3 on screen
    expect(ids(rankedQueue(s))).toEqual([1, 4, 3]);
    s = moveTicketToSprint(s, 2, null, NOW);                        // back from the release
    expect(rankedQueue(s).map((t) => t.id)).toContain(2);
    expect(ids(rankedQueue(s)).indexOf(2)).toBeLessThan(ids(rankedQueue(s)).indexOf(3));
  });

  it("is one revertible change in History", () => {
    const s0 = unrankedStore();
    const s1 = withHistory(s0, "rank 5", (c) => rankTicket(c, 5, 0, NOW), NOW);
    expect(rankedQueue(s1).map((t) => t.id)).toEqual([5]);
    expect(rankedQueue(revertTo(s1, s1.history.length - 1, NOW))).toEqual([]);
  });

  it("a ticket that drops out of ready is no longer offered, and comes back ranked once ready again", () => {
    let s = rankTicket(unrankedStore(), 1, 0, NOW);
    s = updateTicket(s, 1, { estimate: null }, NOW);
    expect(rankedQueue(s)).toEqual([]);
    s = updateTicket(s, 1, { estimate: 2 }, NOW);
    expect(ids(rankedQueue(s))).toEqual([1]);
  });
});

describe("Prioritize: room in the open releases", () => {
  it("draws the line at the first ranked ticket that no longer fits", () => {
    let s = unrankedStore(2);
    s = { ...s, settings: { ...s.settings, commitTargetPerSprint: 1 } };
    for (const [i, id] of [1, 2, 3].entries()) s = rankTicket(s, id, i, NOW);
    const room = roomFor(s, rankedQueue(s), NOW);
    expect(room.units).toBe(room.releases.length);                  // one free unit per open release
    expect(room.asked).toBe(6);
    expect(room.cutAt).toBe(Math.floor(room.units / 2));
  });

  it("has no line when everything ranked fits", () => {
    const s = rankTicket(unrankedStore(), 1, 0, NOW);
    expect(roomFor(s, rankedQueue(s), NOW).cutAt).toBeNull();
  });

  it("counts only releases that can still take scope", () => {
    const s = unrankedStore();
    const shipped = { ...s, settings: { ...s.settings, sprints: s.settings.sprints.map((sp) => ({ ...sp, freeze: "2019-12-01", release: "2020-01-01" })) } };
    expect(roomFor(shipped, [], NOW)).toMatchObject({ units: 0, releases: [] });
  });
});

describe("ranks stay 1..n", () => {
  const ranks = (s: Store) => s.tickets.filter((t) => isOpen(t) && t.rank !== null).map((t) => t.rank!).sort((a, b) => a - b);
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

  it("when ranked work is deleted or closed, without counting as work on the others", () => {
    const s = readyStore();
    const n = s.tickets.length;
    const deleted = deleteTicket(s, 2);
    expect(ranks(deleted)).toEqual(upTo(n - 1));
    expect(deleted.tickets.find((t) => t.id === 3)!.lastTouched).toBe(s.tickets.find((t) => t.id === 3)!.lastTouched);
    expect(ranks(recordDecision(s, 2, "Decline", "no", null, NOW))).toEqual(upTo(n - 1));
    expect(ranks(markAlreadyComplete(s, 2, NOW))).toEqual(upTo(n - 1));
  });

  it("and work dropped where it already is moves nothing", () => {
    const s = moveTicketToSprint(readyStore(), 2, "v0.24", NOW);
    expect(rankTicket(s, 1, 0, NOW)).toBe(s);
  });
});
