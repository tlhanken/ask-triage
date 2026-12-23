import { describe, expect, it } from "vitest";
import { lastSetAside, recordDecision, revisitDue } from "./decisions";
import { decisionsToMarkdown } from "./exporters";
import { HISTORY_CAP, planRevert, revertTo, withHistory } from "./history";
import { addSprint, blankTicket, checkRestore, createTicket, deleteTicket, freshStore, moveTicketToSprint, readStore, restoreBackup, serialize, STORE_VERSION, updateTicket } from "./store";
import { NOW, freezeClock } from "./test-fixtures";

freezeClock();

describe("history and revert", () => {
  it("records the state before a change, under a label", () => {
    const s = freshStore();
    const s1 = withHistory(s, "move 1 to v0.24", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    expect(s1.history).toHaveLength(1);
    expect(s1.history[0].label).toBe("move 1 to v0.24");
    expect(s1.tickets.find((t) => t.id === 1)!.sprint).toBe("v0.24");
  });

  it("a mutation that changes nothing leaves no snapshot behind", () => {
    const s = freshStore();
    expect(withHistory(s, "no-op", (cur) => cur, NOW).history).toHaveLength(0);
  });

  it("reverts tickets and settings to before a change", () => {
    const s = freshStore();
    const s1 = withHistory(s, "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    expect(revertTo(s1, 0, NOW).tickets.find((t) => t.id === 1)!.sprint).toBeNull();
  });

  it("a revert is itself recorded, so it can be undone", () => {
    const s = freshStore();
    const s1 = withHistory(s, "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    const s2 = revertTo(s1, 0, NOW);
    expect(s2.history).toHaveLength(2);
    expect(s2.history[1].label).toContain("revert");
    expect(revertTo(s2, 1, NOW).tickets.find((t) => t.id === 1)!.sprint).toBe("v0.24");
  });

  it("keeps the history bounded", () => {
    let s = freshStore();
    for (let i = 0; i < HISTORY_CAP + 5; i++) {
      s = withHistory(s, `change ${i}`, (cur) => updateTicket(cur, 1, { carryovers: i }, NOW), NOW);
    }
    expect(s.history).toHaveLength(HISTORY_CAP);
    expect(s.history[s.history.length - 1].label).toBe(`change ${HISTORY_CAP + 4}`);
  });

  it("reverting a delete restores the ticket without reusing its id", () => {
    const s = freshStore();
    const nextId = s.nextTicketId;
    const s1 = withHistory(s, "delete 1", (cur) => deleteTicket(cur, 1), NOW);
    const s2 = revertTo(s1, 0, NOW);
    expect(s2.tickets.some((t) => t.id === 1)).toBe(true);
    expect(s2.nextTicketId).toBe(nextId);
  });

  it("restoring a backup replaces the register whole, so nothing of the old one mixes in", () => {
    const backup = recordDecision(freshStore(), 1, "Defer", "later", "2026-11-02", NOW);
    const s = withHistory(createTicket(freshStore(), { ...blankTicket(), name: "real work" }), "move 1",
      (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    const s1 = restoreBackup(s, backup);
    expect(s1.tickets).toEqual(backup.tickets);
    expect(s1.decisions).toEqual(backup.decisions);
    expect(s1.history).toEqual(backup.history);
    expect(s1.settings).toEqual(backup.settings);
  });

  // ------------------------------------------------- change records, not states

  it("records only the tickets a change touched", () => {
    const s1 = withHistory(freshStore(), "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    expect(Object.keys(s1.history[0].tickets)).toEqual(["1"]);
    expect(s1.history[0].tickets["1"]!.sprint).toBeNull();           // the before-state
    expect(s1.history[0].settings).toBeUndefined();                   // settings untouched
    expect(s1.history[0].order).toBeUndefined();                      // nothing added or removed
  });

  it("records settings only when a change alters them", () => {
    const s1 = withHistory(freshStore(), "add release", (cur) => addSprint(cur, "v0.30"), NOW);
    expect(s1.history[0].tickets).toEqual({});
    expect(s1.history[0].settings!.sprints.some((x) => x.name === "v0.30")).toBe(false);
  });

  it("history does not grow with the number of tickets", () => {
    const fill = (extra: number) => {
      let s = freshStore();
      for (let i = 0; i < extra; i++) s = createTicket(s, { ...blankTicket(), name: `filler ${i}` });
      for (let i = 0; i < HISTORY_CAP; i++) {
        s = withHistory(s, `change ${i}`, (cur) => updateTicket(cur, 1, { carryovers: i }, NOW), NOW);
      }
      return JSON.stringify(s.history).length;
    };
    const small = fill(0);
    const large = fill(200);
    expect(large).toBe(small);
    // and no entry is a copy of the register
    let s = freshStore();
    for (let i = 0; i < HISTORY_CAP; i++) {
      s = withHistory(s, `change ${i}`, (cur) => updateTicket(cur, 1, { carryovers: i }, NOW), NOW);
    }
    for (const h of s.history) expect(Object.keys(h.tickets).length).toBe(1);
  });

  it("reverts across several changes by stepping back from the current state", () => {
    let s = freshStore();
    const original = structuredClone(s.tickets);
    s = withHistory(s, "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    s = withHistory(s, "new", (cur) => createTicket(cur, { ...blankTicket(), name: "added" }), NOW);
    s = withHistory(s, "delete 3", (cur) => deleteTicket(cur, 3), NOW);
    s = withHistory(s, "rename 2", (cur) => updateTicket(cur, 2, { name: "renamed" }, NOW), NOW);
    const back = revertTo(s, 0, NOW);
    expect(back.tickets).toEqual(original);                          // same tickets, same order

    const mid = revertTo(s, 2, NOW);                                  // before "delete 3"
    expect(mid.tickets.map((t) => t.id)).toEqual([...original.map((t) => t.id), s.nextTicketId - 1]);
    expect(mid.tickets.find((t) => t.id === 2)!.name).toBe(original.find((t) => t.id === 2)!.name);
  });

  it("puts a restored ticket back where it was", () => {
    const s = freshStore();
    const ids = s.tickets.map((t) => t.id);
    const s1 = withHistory(s, "delete", (cur) => deleteTicket(cur, ids[2]), NOW);
    expect(revertTo(s1, 0, NOW).tickets.map((t) => t.id)).toEqual(ids);
  });

  it("refuses a revert through a damaged entry, and changes nothing", () => {
    let s = freshStore();
    s = withHistory(s, "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    s = withHistory(s, "move 2", (cur) => moveTicketToSprint(cur, 2, "v0.24", NOW), NOW);
    const damaged = { ...s, history: [s.history[0], { ...s.history[1], tickets: { 2: { id: 99 } } } as never] };
    const plan = planRevert(damaged, 0);
    expect(plan.ok).toBe(false);
    expect(revertTo(damaged, 0, NOW)).toBe(damaged);
  });

  it("says when a revert reaches the oldest state the history holds", () => {
    let s = freshStore();
    s = withHistory(s, "a", (cur) => updateTicket(cur, 1, { carryovers: 1 }, NOW), NOW);
    s = withHistory(s, "b", (cur) => updateTicket(cur, 1, { carryovers: 2 }, NOW), NOW);
    expect(planRevert(s, 0)).toMatchObject({ ok: true, oldest: true });
    expect(planRevert(s, 1)).toMatchObject({ ok: true, oldest: false });
    expect(planRevert(s, 5).ok).toBe(false);
  });

  it("dropping the oldest entries at the cap keeps every later revert exact", () => {
    let s = freshStore();
    for (let i = 0; i < HISTORY_CAP + 5; i++) {
      s = withHistory(s, `change ${i}`, (cur) => updateTicket(cur, (i % 3) + 1, { carryovers: i }, NOW), NOW);
    }
    // index 0 now holds "change 5"; reverting to it gives the state after "change 4"
    const back = revertTo(s, 0, NOW);
    expect(back.tickets.find((t) => t.id === 2)!.carryovers).toBe(4);
    expect(back.tickets.find((t) => t.id === 3)!.carryovers).toBe(2);
    expect(back.tickets.find((t) => t.id === 1)!.carryovers).toBe(3);
  });

  it("writes history as structured records, not escaped strings, in one file", () => {
    let s = freshStore();
    s = withHistory(s, "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    const text = serialize(s);
    expect(text).not.toContain('\\"tickets\\"');                   // no JSON-in-a-string
    const again = readStore(text)!;
    expect(again.history).toEqual(s.history);                         // tickets, decisions and history together
    expect(revertTo(again, 0, NOW).tickets.find((t) => t.id === 1)!.sprint).toBeNull();
  });

  it("refuses a save in the full-copy history format whole", () => {
    const old = { ...freshStore(), version: 3 };
    expect(STORE_VERSION).toBe(8);
    expect(readStore(JSON.stringify(old))).toBeNull();
  });

  it("a restore never reuses an id the replaced register had given out", () => {
    let s = createTicket(freshStore(), { ...blankTicket(), name: "newer" });
    s = recordDecision(s, 1, "Defer", "later", "2026-11-02", NOW);
    const s1 = restoreBackup(s, freshStore());
    expect(s1.nextTicketId).toBe(s.nextTicketId);
    expect(s1.nextDecisionId).toBe(s.nextDecisionId);
  });

  it("a restored deferral comes back on the backup's day, not on a later one from the replaced register", () => {
    const backup = recordDecision(freshStore(), 2, "Defer", "waiting on the partner", "2026-11-02", NOW);
    const mine = recordDecision(freshStore(), 2, "Defer", "pushed again", "2026-11-30", NOW);
    const s1 = restoreBackup(mine, backup);
    expect(lastSetAside(s1, 2)).toMatchObject({ revisit: "2026-11-02", reason: "waiting on the partner" });
    expect(revisitDue(s1, new Date("2026-11-02T12:00:00Z")).map((r) => r.ticket.id)).toEqual([2]);
  });

  it("refuses a backup with no tickets, or one that matches the register already", () => {
    const s = freshStore();
    expect(checkRestore(s, { ...s, tickets: [] })).toMatchObject({ ok: false, reason: expect.stringMatching(/no tickets/) });
    expect(checkRestore(s, readStore(serialize(s))!)).toMatchObject({ ok: false, reason: expect.stringMatching(/matches/) });
    expect(checkRestore(s, recordDecision(s, 1, "Defer", "later", "2026-11-02", NOW))).toEqual({ ok: true });
  });

  it("refuses a backup with duplicate ids, an id past the counter, or a bad due date", () => {
    const s = freshStore();
    const dup = { ...s, tickets: [s.tickets[0], s.tickets[0]] };
    const past = { ...s, nextTicketId: s.tickets[0].id };
    const badDue = { ...s, tickets: [{ ...s.tickets[0], dueDate: 20261102 }] };
    for (const x of [dup, past, badDue]) expect(readStore(JSON.stringify(x))).toBeNull();
    expect(readStore(serialize(s))).not.toBeNull();
  });

  it("refuses a revert that would put back a ticket no load path would read", () => {
    const s = withHistory(freshStore(), "move 1", (cur) => moveTicketToSprint(cur, 1, "v0.24", NOW), NOW);
    for (const patch of [{ estimate: 0 }, { stakeholders: null }]) {
      const bad = { ...s, history: [{ ...s.history[0], tickets: { 1: { ...s.history[0].tickets[1]!, ...patch } } }] } as typeof s;
      expect(planRevert(bad, 0)).toMatchObject({ ok: false });
    }
    for (const patch of [{ order: [1, 1] }, { settings: { ...s.settings, projects: undefined } }]) {
      const bad = { ...s, history: [{ ...s.history[0], ...patch }] } as typeof s;
      expect(planRevert(bad, 0)).toMatchObject({ ok: false });
    }
    expect(planRevert(s, 0)).toMatchObject({ ok: true });
  });

  it("refuses a register whose decisions, releases, settings or history a screen could not read", () => {
    const s = recordDecision(freshStore(), 1, "Defer", "later", "2026-11-02", NOW);
    const d = s.decisions[0];
    const sp = s.settings.sprints[0];
    const bad = [
      { ...s, decisions: [null] },
      { ...s, decisions: [{ ...d, projects: "Atlas" }] },
      { ...s, decisions: [{ ...d, action: "Shrug" }] },
      { ...s, decisions: [{ ...d, id: s.nextDecisionId }] },
      { ...s, decisions: [d, d] },
      { ...s, settings: { ...s.settings, sprints: [{ ...sp, release: 20261102 }] } },
      { ...s, settings: { ...s.settings, sprints: [sp, sp] } },
      { ...s, settings: { ...s.settings, weights: { ...s.settings.weights, critical: "high" } } },
      { ...s, tickets: [{ ...s.tickets[0], state: "Maybe" }] },
      { ...s, tickets: [{ ...s.tickets[0], estimate: -1 }] },
      { ...s, nextTicketId: Number.MAX_SAFE_INTEGER + 2 },
      { ...s, history: [null] },
    ];
    for (const x of bad) expect(readStore(JSON.stringify(x))).toBeNull();
    expect(readStore(serialize(s))).not.toBeNull();
  });
});

describe("reverting a later deferral", () => {
  const later = new Date("2026-10-25T12:00:00Z");
  const defer = (reason: string, revisit: string, at: Date) => (cur: ReturnType<typeof freshStore>) =>
    recordDecision(cur, 1, "Defer", reason, revisit, at);
  const first = withHistory(freshStore(), "defer", defer("first", "2026-11-02", NOW), NOW);
  const twice = withHistory(first, "defer again", defer("second", "2026-12-07", later), later);

  it("brings back the earlier revisit date, and reverting that brings the later one", () => {
    const back = revertTo(twice, 1, new Date("2026-10-26T12:00:00Z"));
    expect(lastSetAside(back, 1)).toMatchObject({ revisit: "2026-11-02", reason: "first" });
    const again = revertTo(back, 2, new Date("2026-10-27T12:00:00Z"));
    expect(lastSetAside(again, 1)).toMatchObject({ revisit: "2026-12-07", reason: "second" });
  });

  it("does not report it as a third deferral", () => {
    const back = revertTo(twice, 1, new Date("2026-10-26T12:00:00Z"));
    expect(decisionsToMarkdown(back, later)).toContain("## Deferred (2)");
    expect(readStore(serialize(back))).not.toBeNull();
  });
});

describe("a decision that changes no ticket", () => {
  const deferred = () => recordDecision(freshStore(NOW), 1, "Defer", "first", "2026-10-19", NOW);
  const again = () => withHistory(deferred(), "defer again",
    (cur) => recordDecision(cur, 1, "Defer", "second", "2026-11-02", NOW), NOW);

  it("is still recorded", () => {
    const s = again();
    expect(s.history).toHaveLength(1);
    expect(lastSetAside(s, 1)).toMatchObject({ reason: "second" });
  });

  it("is undone by a revert, even when both were logged in the same instant", () => {
    const back = revertTo(again(), 0, NOW);
    expect(lastSetAside(back, 1)).toMatchObject({ revisit: "2026-10-19", reason: "first", restated: true });
  });
});
