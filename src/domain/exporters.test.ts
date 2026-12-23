import { describe, expect, it } from "vitest";
import { markAlreadyComplete, recordDecision } from "./decisions";
import { freshStore, moveTicketToSprint, readStore, updateTicket } from "./store";
import { decisionsToMarkdown, projectsToMarkdown, registerToCsv, toJson } from "./exporters";
import { NOW, freezeClock, readyStore } from "./test-fixtures";

freezeClock();

describe("exports", () => {
  it("csv carries the ticket fields you named, plus derived score and flags", () => {
    const s = freshStore();
    const lines = registerToCsv(s, NOW).trim().split("\n");
    expect(lines[0]).toContain("id,name,summary,projects");
    expect(lines[0]).toContain("dueDate");
    expect(lines[0]).toContain("externalUrl");
    expect(lines[0]).toContain("notes");
    expect(lines[0]).toContain("estimate");
    for (const gone of ["owner", "size", "nextAction"]) expect(lines[0]).not.toContain(gone);
    expect(lines).toHaveLength(s.tickets.length + 1);
  });

  it("csv quotes values containing carriage returns", () => {
    const s = updateTicket(freshStore(), 1, { notes: "line1\r\nline2" }, NOW);
    expect(registerToCsv(s, NOW)).toContain('"line1\r\nline2"');
  });

  it("decisions markdown includes unscheduled close-out decisions", () => {
    let s = moveTicketToSprint(freshStore(), 1, "v0.22", NOW);
    s = recordDecision(s, 1, "Unschedule", "back to backlog", null, NOW);
    const md = decisionsToMarkdown(s, NOW);
    expect(md).toContain("1 unscheduled");
    expect(md).toContain("## Back to backlog (1)");
    expect(md).toContain("TKT-01");
  });

  it("decisions markdown tells already complete apart from shipped", () => {
    let s = moveTicketToSprint(freshStore(), 1, "v0.24", NOW);
    s = markAlreadyComplete(s, 1, NOW);
    s = moveTicketToSprint(s, 2, "v0.22", NOW);
    s = recordDecision(s, 2, "Done", "shipped", null, NOW);
    const md = decisionsToMarkdown(s, NOW);
    expect(md).toMatch(/TKT-01.*already complete in v0\.24/);
    expect(md).not.toMatch(/TKT-01.*shipped in/);
    expect(md).toMatch(/TKT-02.*shipped in v0\.22/);
  });

  it("project export groups open tickets under each project", () => {
    const md = projectsToMarkdown(freshStore(), NOW);
    expect(md).toContain("## Atlas (");
    expect(md).toContain("## Cinder (");
  });

  it("json round-trips and carries derived fields", () => {
    const s = freshStore();
    const parsed = JSON.parse(toJson(s, NOW));
    expect(parsed.tickets).toHaveLength(s.tickets.length);
    expect(parsed.tickets[0]).toHaveProperty("score");
    expect(parsed.tickets[0]).toHaveProperty("flags");
  });

  it("json report names each ticket and says it is not a backup", () => {
    let s = freshStore();
    s = updateTicket(s, 1, { externalUrl: "https://partnerco.atlassian.net/servicedesk/customer/portal/1/CUST-9006" }, NOW);
    const parsed = JSON.parse(toJson(s, NOW));
    expect(parsed.about).toMatch(/cannot load/);
    expect(parsed.tickets.find((t: { id: number }) => t.id === 1).key).toBe("CUST-9006");
    expect(parsed.tickets.find((t: { id: number }) => t.id === 2).key).toBe("TKT-02");
    expect(readStore(toJson(s, NOW))).toBeNull();
  });

  it("json report gives each ticket its place and number as the app shows them", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.24", NOW);
    s = moveTicketToSprint(s, 2, "v0.24", NOW);
    const t3 = JSON.parse(toJson(s, NOW)).tickets.find((t: { id: number }) => t.id === 3);
    expect(t3).toMatchObject({ place: "Ready to schedule", rank: 1 });   // stored rank is 3
  });

  it("csv numbers each ticket as the json report does, not by its stored rank", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.24", NOW);
    s = moveTicketToSprint(s, 2, "v0.24", NOW);
    const [head, ...rows] = registerToCsv(s, NOW).split("\n").map((l) => l.split(","));
    const row3 = Object.fromEntries(head.map((c, i) => [c, rows.find((r) => r[0] === "3")![i]]));
    expect(row3).toMatchObject({ place: "Ready to schedule", rank: "1" });
  });
});

describe("CSV cells a spreadsheet would run", () => {
  it("are kept as text", () => {
    const s = freshStore();
    const csv = registerToCsv({ ...s, tickets: [{ ...s.tickets[0], name: "=HYPERLINK(1)", notes: "+1", summary: "a=b" }] }, NOW);
    expect(csv).toContain("'=HYPERLINK(1)");
    expect(csv).toContain("'+1");
    expect(csv).toContain(",a=b,");
  });
});
