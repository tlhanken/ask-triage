// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import { derive } from "../domain/assess";
import { revisitInWeeks } from "../domain/dates";
import { DEFAULT_PROJECTS, ticketLabel } from "../domain/schema";
import { fillOutQueue } from "../domain/pipeline";
import { toJson } from "../domain/exporters";
import { freshStore, moveTicketToSprint, readStore, serialize, type Store } from "../domain/store";
import { readyStore, unrankedStore } from "../domain/test-fixtures";
import { load, STORAGE_KEY } from "./persist";

// Freeze the date so the seed, the release dates and "today" never drift apart.
// Only Date is faked; timers stay real so React and the autosave debounce run.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-18T12:00:00Z") }); });
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

const cols = () => Array.from(document.querySelectorAll<HTMLElement>(".col"));
/** Release columns title themselves with a button; the backlog uses a <b>. */
const colTitle = (c: Element) =>
  (c.querySelector(".col-name") ?? c.querySelector(".col-head b"))?.textContent;
const colByTitle = (title: string) => cols().find((c) => colTitle(c) === title);
const READY = "Ready to schedule";
const COMPLETE = "Complete, no release";

/** Start the app from a given register, as if it had been saved in this browser. */
const startWith = (s: Store) => { localStorage.setItem(STORAGE_KEY, serialize(s)); render(<App />); };
const toStep = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));
/** The Schedule step, starting from a filled-out register. */
const openSchedule = (s: Store = readyStore()) => { startWith(s); toStep(/Schedule/); };

/** Plan's filter menus: open one by its name, then pick an option by its label. */
const filterButton = (name: "Type" | "Project") => screen.getByRole("button", { name: new RegExp(`^${name} filter:`) });
function pickFilter(name: "Type" | "Project", option: RegExp) {
  if (!screen.queryByRole("group", { name: `Filter by ${name.toLowerCase()}` })) fireEvent.click(filterButton(name));
  const menu = screen.getByRole("group", { name: `Filter by ${name.toLowerCase()}` });
  fireEvent.click(within(menu).getByLabelText(option));
}
const pickType = (option: RegExp) => pickFilter("Type", option);
const pickProject = (option: RegExp) => pickFilter("Project", option);
describe("plan: fill out", () => {
  it("opens on Plan, and the header counts the pipeline", () => {
    render(<App />);
    expect(screen.getByText("Priority tracker")).toBeTruthy();
    expect(screen.getAllByRole("button").filter((b) => b.closest("nav.tabs")).map((b) => b.textContent))
      .toEqual(["Plan", "Projects", "Register", "Decisions", "History"]);
    const n = freshStore().tickets.length;
    expect(screen.getByLabelText("Pipeline").textContent).toContain(`${n} to fill out · 0 to rank · 0 to schedule`);
  });

  it("shows the top ticket with what it still needs, and why", () => {
    const store = freshStore();
    const top = fillOutQueue(store)[0].ticket;
    expect(derive(top, store.settings).score)
      .toBe(Math.max(...fillOutQueue(store).map((x) => derive(x.ticket, store.settings).score)));
    render(<App />);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain(`TKT-${String(top.id).padStart(2, "0")}`);
    expect(screen.getByText(/Needed before it can be scheduled/)).toBeTruthy();
    expect(screen.getByLabelText(/Estimate/)).toBeTruthy();
    expect(screen.getByText(/cannot be given a span/)).toBeTruthy();
  });

  it("filling the last field on the card moves the ticket to Prioritize, and ranking it to Schedule", () => {
    const s = freshStore();
    // one ticket missing only its estimate
    const t = { ...s.tickets[0], priority: "Critical" as const, type: "Server" as const, noHardDate: true, dueDate: null };
    startWith({ ...s, tickets: [t] });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain(t.name);
    const est = screen.getByLabelText(/Estimate/);
    fireEvent.change(est, { target: { value: "2" } });
    fireEvent.keyDown(est, { key: "Enter" });
    expect(screen.getByText(/Nothing to fill out/)).toBeTruthy();
    expect(screen.getByLabelText("Pipeline").textContent).toContain("0 to fill out · 1 to rank · 0 to schedule");
    toStep(/Prioritize/);
    fireEvent.click(within(screen.getByRole("region", { name: "Not ranked yet" })).getByRole("button", { name: /^rank$/ }));
    expect(screen.getByLabelText("Pipeline").textContent).toContain("0 to rank · 1 to schedule");
    toStep(/Schedule/);
    expect(colByTitle(READY)!.textContent).toContain(t.name);
  });

  it("deferring captures a reason and a weekly revisit date", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /defer/i }));
    fireEvent.change(screen.getByPlaceholderText(/one line/), { target: { value: "behind SSO work" } });
    // revisits are chosen in weeks and always land on the weekly revisit day
    fireEvent.click(screen.getByRole("button", { name: /^next week/ }));
    fireEvent.click(screen.getByRole("button", { name: /record defer/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Decisions$/ }));
    expect(screen.getAllByText(/behind SSO work/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(new RegExp(`revisit ${revisitInWeeks(1)}`)).length).toBeGreaterThan(0);
  });

  it("has no undo key: a decision is undone from History", () => {
    render(<App />);
    const first = screen.getByRole("heading", { level: 2 }).textContent;
    expect(screen.queryByRole("button", { name: /undo/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /decline/i }));
    fireEvent.click(screen.getByRole("button", { name: /record decline/i }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).not.toBe(first);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    fireEvent.click(screen.getAllByRole("button", { name: /revert to here/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Plan$/ }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(first);
  });

  it("j and k step through the queue without changing anything", () => {
    render(<App />);
    expect(screen.getByText(/^1 of \d+/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "j" });
    expect(screen.getByText(/^2 of \d+/)).toBeTruthy();
    fireEvent.keyDown(window, { key: "k" });
    expect(screen.getByText(/^1 of \d+/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText(/Nothing recorded yet/)).toBeTruthy();
  });

  it("prompt submits on Enter, cancels on Escape from the reason input, and pauses j/k", () => {
    render(<App />);
    const first = screen.getByRole("heading", { level: 2 }).textContent;
    fireEvent.keyDown(window, { key: "d" });
    const reason = screen.getByLabelText("Reason");
    fireEvent.keyDown(window, { key: "j" });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(first);
    fireEvent.keyDown(reason, { key: "Escape" });
    expect(screen.queryByLabelText("Reason")).toBeNull();

    fireEvent.keyDown(window, { key: "x" });
    const declineReason = screen.getByLabelText("Reason");
    fireEvent.change(declineReason, { target: { value: "out of scope" } });
    fireEvent.submit(declineReason.closest("form")!);
    expect(screen.getByRole("heading", { level: 2 }).textContent).not.toBe(first);
  });

  it("ignores Plan shortcuts while a modal dialog is open", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Settings$/ }));
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "j" });
    fireEvent.keyDown(window, { key: "d" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText(/^1 of \d+/)).toBeTruthy();
    expect(screen.queryByLabelText("Reason")).toBeNull();
  });

  it("already complete closes the ticket at once and lists it on Schedule as done without a release", () => {
    render(<App />);
    const first = screen.getByRole("heading", { level: 2 }).textContent!;
    const name = first.split(" · ")[1];
    const n = freshStore().tickets.length;
    fireEvent.click(screen.getByRole("button", { name: /already complete/i }));
    expect(screen.queryByLabelText("Reason")).toBeNull();               // nothing to explain
    expect(screen.getByRole("heading", { level: 2 }).textContent).not.toBe(first);
    expect(screen.getByLabelText("Pipeline").textContent).toContain(`${n - 1} to fill out`);
    toStep(/Schedule/);
    expect(screen.getByLabelText("Complete, no release").textContent).toContain(name);
    fireEvent.click(screen.getByRole("button", { name: /^Decisions$/ }));
    expect(screen.getAllByText(/already complete/).length).toBeGreaterThan(0);
  });

  it("c is the already-complete key", () => {
    render(<App />);
    const first = screen.getByRole("heading", { level: 2 }).textContent;
    fireEvent.keyDown(window, { key: "c" });
    expect(screen.getByRole("heading", { level: 2 }).textContent).not.toBe(first);
  });

  it("sets project and summary on the card, without holding the ticket back", () => {
    const s = freshStore();
    const t = { ...s.tickets[0], projects: [], summary: "" };
    startWith({ ...s, tickets: [t] });
    const picker = screen.getByRole("combobox", { name: "Relevant projects" });
    fireEvent.focus(picker);
    fireEvent.click(within(screen.getByRole("listbox")).getAllByRole("option")[0]);       // Atlas
    fireEvent.focus(picker);
    fireEvent.click(within(screen.getByRole("listbox")).getAllByRole("option")[0]);       // Borealis: a second one
    expect(screen.getByRole("button", { name: /Atlas ✕/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Borealis ✕/ })).toBeTruthy();
    const summary = screen.getByLabelText("Summary");
    fireEvent.change(summary, { target: { value: "  why it exists  " } });
    fireEvent.blur(summary);
    // still in Fill out: project and summary never gate scheduling
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain(t.name);
    fireEvent.click(screen.getByRole("button", { name: /^Projects$/ }));
    const detail = screen.getByRole("region", { name: "Project detail" });
    expect(within(detail).getAllByText(new RegExp(t.name)).length).toBeGreaterThan(0);  // on Atlas now
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    fireEvent.click(screen.getByText(t.name));
    expect((screen.getByLabelText("Summary") as HTMLTextAreaElement).value).toBe("why it exists");
  });

  it("offers no project or summary fields once both are set", () => {
    const s = freshStore();
    startWith({ ...s, tickets: [{ ...s.tickets[0], projects: ["Atlas"], summary: "known", stakeholders: ["S"] }] });
    expect(screen.queryByRole("combobox", { name: "Relevant projects" })).toBeNull();
    expect(screen.queryByLabelText("Summary")).toBeNull();
  });
});

describe("plan: prioritize", () => {
  const ranked = () => screen.getByRole("region", { name: "Ranked" });
  const unranked = () => screen.getByRole("region", { name: "Not ranked yet" });
  const rows = (r: HTMLElement) => Array.from(r.querySelectorAll(".rank-row .tname")).map((b) => b.textContent ?? "");
  const openPrioritize = (s: Store = unrankedStore()) => { startWith(s); toStep(/Prioritize/); };

  it("is step 2 of four, between Fill out and Schedule", () => {
    render(<App />);
    expect(within(screen.getByLabelText("Plan steps")).getAllByRole("button").map((b) => b.textContent?.replace(/\s*\d+$/, "")))
      .toEqual(["1 · Fill out", "2 · Prioritize", "3 · Schedule", "4 · Check"]);
  });

  it("lists unranked work by priority first, and re-sorts on request", () => {
    let s = unrankedStore();
    // Ticket 4 is the biggest; ticket 6 the only bug fix, so the default puts 6 first.
    s = { ...s, tickets: s.tickets.map((t) => (t.id === 4 ? { ...t, estimate: 5 } : t.id === 6 ? { ...t, priority: "Bug fix" as const } : t)) };
    openPrioritize(s);
    expect(within(unranked()).getByRole("button", { name: "priority" }).getAttribute("aria-pressed")).toBe("true");
    expect(rows(unranked())[0]).toContain(s.tickets.find((t) => t.id === 6)!.name);
    fireEvent.click(within(unranked()).getByRole("button", { name: "biggest first" }));
    expect(rows(unranked())[0]).toContain(s.tickets.find((t) => t.id === 4)!.name);
    fireEvent.click(within(unranked()).getByRole("button", { name: "due date" }));
    expect(within(unranked()).getByRole("button", { name: "due date" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("ranks with the buttons, reorders with the arrows, and each is in History", () => {
    const s = unrankedStore();
    openPrioritize(s);
    const [a, b] = rows(unranked());
    fireEvent.click(within(unranked()).getAllByRole("button", { name: /^rank$/ })[0]);       // a → 1
    fireEvent.click(within(unranked()).getAllByRole("button", { name: /^rank$/ })[0]);       // b → 2
    expect(rows(ranked())).toEqual([a, b]);
    fireEvent.click(within(ranked()).getAllByRole("button", { name: /move .* up/ })[1]);     // b up
    expect(rows(ranked())).toEqual([b, a]);
    fireEvent.click(within(ranked()).getAllByRole("button", { name: "unrank" })[0]);
    expect(rows(ranked())).toEqual([a]);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getAllByText(/^(rank|unrank) (CUST|TKT)-\d+/).length).toBeGreaterThanOrEqual(4);
  });

  it("drags an unranked ticket into place in the ranking", () => {
    let s = unrankedStore();
    for (const id of [1, 2]) s = { ...s, tickets: s.tickets.map((t) => (t.id === id ? { ...t, rank: id } : t)) };
    openPrioritize(s);
    const name = rows(unranked())[0];
    const src = unranked().querySelector(".rank-row")!;
    const target = ranked().querySelectorAll(".rank-row")[0];
    fireEvent.dragStart(src);
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    expect(rows(ranked())[0]).toBe(name);
    expect(rows(ranked())).toHaveLength(3);
  });

  it("drags a ranked ticket down, landing where it was dropped", () => {
    let s = unrankedStore();
    for (const id of [1, 2, 3]) s = { ...s, tickets: s.tickets.map((t) => (t.id === id ? { ...t, rank: id } : t)) };
    openPrioritize(s);
    const [first, second, third] = rows(ranked());
    const items = ranked().querySelectorAll(".rank-row");
    fireEvent.dragStart(items[0]);
    fireEvent.dragOver(items[2]);
    fireEvent.drop(items[2]);                                         // before the third
    expect(rows(ranked())).toEqual([second, first, third]);
  });

  it("draws a line where the open releases run out of room", () => {
    let s = unrankedStore(3);
    s = { ...s, settings: { ...s.settings, commitTargetPerSprint: 1 } };
    s = { ...s, tickets: s.tickets.map((t, i) => ({ ...t, rank: i + 1 })) };
    openPrioritize(s);
    expect(within(ranked()).getByRole("separator", { name: /Room runs out here/ })).toBeTruthy();
  });

  it("ranks the highlighted ticket with the keyboard", () => {
    openPrioritize();
    expect(rows(ranked())).toEqual([]);
    fireEvent.keyDown(window, { key: "r" });
    expect(rows(ranked())).toHaveLength(1);
  });

  it("filters by type, keeping each ticket's place in the whole ranking", () => {
    let s = unrankedStore();
    const types = ["Driver", "Front-end"] as const;
    s = { ...s, tickets: s.tickets.map((t, i) => ({ ...t, type: types[i % 2], rank: i < 4 ? i + 1 : null })) };
    openPrioritize(s);
    pickType(/^Driver/);
    const drivers = s.tickets.filter((t) => t.type === "Driver");
    expect([...rows(ranked()), ...rows(unranked())]).toHaveLength(drivers.length);
    expect(Array.from(ranked().querySelectorAll(".rank-no")).map((n) => n.textContent)).toEqual(["1", "3"]);
    expect(screen.getByText(/hidden by the filter/)).toBeTruthy();
    // ▼ on the first Driver moves it past the next Driver, not just past the hidden Front-end
    fireEvent.click(within(ranked()).getAllByRole("button", { name: /move .* down/ })[0]);
    expect(rows(ranked())[0]).toContain(drivers[1].name);
    fireEvent.click(screen.getByRole("button", { name: "reset" }));
    expect(rows(ranked())).toHaveLength(4);
  });

  it("can defer or close work from the unranked list", () => {
    const s = unrankedStore();
    openPrioritize(s);
    const n = rows(unranked()).length;
    fireEvent.click(within(unranked()).getAllByRole("button", { name: "defer" })[0]);
    fireEvent.click(within(unranked()).getAllByRole("button", { name: "already complete" })[0]);
    expect(rows(unranked())).toHaveLength(n - 2);
  });
});

describe("plan: one type filter for steps 1 to 3", () => {
  const pick = pickType;

  it("narrows Fill out to one type, and offers 'no type' for work not typed yet", () => {
    const s = freshStore();
    startWith(s);
    const q = fillOutQueue(s);
    const drivers = q.filter((x) => x.ticket.type === "Driver");
    expect(drivers.length).toBeGreaterThan(0);
    pick(/^Driver/);
    expect(screen.getByText(new RegExp(`^1 of ${drivers.length}`))).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toContain(drivers[0].ticket.name);
    expect(screen.getByText(/hidden by the filter/)).toBeTruthy();
    pick(/^Driver/);                                  // off again: back to everything
    pick(/^no type/);
    expect(screen.getByRole("heading", { level: 2 }).textContent)
      .toContain(q.find((x) => x.ticket.type === null)!.ticket.name);
  });

  it("shows each filter as one menu, summarising several types, with one reset", () => {
    startWith(readyStore());
    toStep(/Prioritize/);
    expect(filterButton("Type").textContent).toMatch(/all types/);
    expect(filterButton("Project").textContent).toMatch(/all projects/);
    expect(screen.queryByRole("group", { name: "Filter by type" })).toBeNull();      // closed until asked
    pick(/^Driver/);
    pick(/^Server/);
    expect(filterButton("Type").textContent).toMatch(/Driver \+1/);
    fireEvent.keyDown(screen.getByRole("group", { name: "Filter by type" }), { key: "Escape" });
    expect(screen.queryByRole("group", { name: "Filter by type" })).toBeNull();
    expect(screen.getByRole("navigation", { name: "Plan steps" })).toBeTruthy();     // Escape closed only the menu
    fireEvent.click(screen.getByRole("button", { name: "reset" }));
    expect(filterButton("Type").textContent).toMatch(/all types/);
  });

  it("says when a type has nothing to fill out", () => {
    const s = freshStore();
    startWith({ ...s, tickets: s.tickets.map((t) => (t.type === "Driver" ? { ...t, type: "Server" as const } : t)) });
    pick(/^Driver/);
    expect(screen.getByText(/Nothing matching the filter to fill out/)).toBeTruthy();
  });

  it("keeps the choice from step to step, and narrows only Schedule's ready column", () => {
    const s = readyStore();
    const types = ["Driver", "Front-end"] as const;
    const typed = { ...s, tickets: s.tickets.map((t, i) => ({ ...t, type: types[i % 2] })) };
    startWith(typed);
    toStep(/Prioritize/);
    pick(/^Driver/);
    toStep(/Schedule/);
    expect(filterButton("Type").textContent).toMatch(/Driver/);
    const ready = colByTitle(READY)!;
    const fe = typed.tickets.filter((t) => t.type === "Front-end");
    for (const t of fe) expect(ready.textContent).not.toContain(t.name);
    expect(ready.querySelectorAll(".tcard")).toHaveLength(typed.tickets.length - fe.length);
  });

  it("is not shown on Check", () => {
    startWith(readyStore());
    toStep(/Check/);
    expect(screen.queryByRole("button", { name: /^Type filter/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Project filter/ })).toBeNull();
  });

  it("filters by project too, kept from step to step, with 'no project' for work on none", () => {
    const s = readyStore();
    const loose = s.tickets[0];
    startWith({ ...s, tickets: s.tickets.map((t) => (t.id === loose.id ? { ...t, projects: [] } : t)) });
    toStep(/Schedule/);
    pickProject(/^Cinder/);
    const cinder = s.tickets.filter((t) => t.id !== loose.id && t.projects.includes("Cinder"));
    expect(colByTitle(READY)!.querySelectorAll(".tcard")).toHaveLength(cinder.length);
    expect(screen.getByText(/hidden by the filter/)).toBeTruthy();
    toStep(/Prioritize/);
    expect(filterButton("Project").textContent).toMatch(/Cinder/);
    pickProject(/^no project/);
    toStep(/Schedule/);
    expect(colByTitle(READY)!.querySelectorAll(".tcard")).toHaveLength(1);
    expect(colByTitle(READY)!.textContent).toContain(loose.name);
    pickProject(/^all projects/);
    expect(colByTitle(READY)!.querySelectorAll(".tcard")).toHaveLength(s.tickets.length);
  });
});

describe("plan: schedule", () => {
  it("shows ready work, then releases newest first", () => {
    openSchedule();
    expect(cols().map(colTitle)).toEqual([READY, "v0.25", "v0.24", "v0.23", "v0.22", "v0.21", COMPLETE]);
  });

  it("release columns can be reordered with the arrows", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: "move v0.23 left" }));
    expect(cols().map(colTitle)).toEqual([READY, "v0.25", "v0.23", "v0.24", "v0.22", "v0.21", COMPLETE]);
    fireEvent.click(screen.getByRole("button", { name: "move v0.23 right" }));
    expect(cols().map(colTitle)).toEqual([READY, "v0.25", "v0.24", "v0.23", "v0.22", "v0.21", COMPLETE]);
  });

  it("moving a ticket with the column selector moves it between releases", () => {
    openSchedule();
    const card = colByTitle(READY)!.querySelector(".tcard")!;
    const name = card.querySelector(".tname")!.textContent!;
    fireEvent.change(card.querySelector("select")!, { target: { value: "v0.24" } });
    expect(colByTitle("v0.24")!.textContent).toContain(name);
    expect(colByTitle(READY)!.textContent).not.toContain(name);
  });

  it("shows a multi-sprint ticket in every release it spans", () => {
    const s = moveTicketToSprint(readyStore(2), 1, "v0.25");
    openSchedule(s);
    const name = s.tickets.find((t) => t.id === 1)!.name;
    expect(colByTitle("v0.25")!.querySelector(".tcard")!.textContent).toContain(name);
    expect(colByTitle("v0.24")!.querySelector(".tcont")!.textContent).toMatch(/continuing → v0.25/);
    expect(colByTitle("v0.24")!.textContent).toMatch(/1\/3 FTE-sprints/);
    expect(colByTitle("v0.24")!.querySelector(".empty-mini")).toBeNull();
  });

  it("adding a release adds its column", () => {
    openSchedule();
    fireEvent.change(screen.getByPlaceholderText(/add release/i), { target: { value: "v0.26" } });
    fireEvent.submit(screen.getByPlaceholderText(/add release/i).closest("form")!);
    expect(colByTitle("v0.26")).toBeTruthy();
  });

  it("a card's external ticket is a link that opens in a new tab, not the editor", () => {
    const s = readyStore();
    const url = s.tickets.find((t) => t.externalUrl)!.externalUrl!;
    openSchedule(s);
    const link = colByTitle(READY)!.querySelector<HTMLAnchorElement>(`a[href="${url}"]`)!;
    expect(link.textContent).toContain(url.split("/").pop());
    expect(link.target).toBe("_blank");
    fireEvent.click(link);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a card shows every external ticket it holds, each a link", () => {
    const s = readyStore();
    const portal = "https://partnerco.atlassian.net/servicedesk/customer/portal/1/";
    const both = { ...s, tickets: s.tickets.map((t) => (t.id === 2 ? { ...t, externalUrl: `${portal}CUST-9003\n${portal}CUST-9004` } : t)) };
    openSchedule(both);
    const card = Array.from(colByTitle(READY)!.querySelectorAll(".tcard")).find((c) => c.textContent!.includes("CUST-9004"))!;
    const links = Array.from(card.querySelectorAll<HTMLAnchorElement>("a.ext"));
    expect(links.map((a) => a.href)).toEqual([`${portal}CUST-9003`, `${portal}CUST-9004`]);
    expect(links.map((a) => a.textContent)).toEqual(["CUST-9003 ↗", "CUST-9004 ↗"]);
  });

  it("shows the complete column empty, ready to drop on, until something is complete without a release", () => {
    openSchedule();
    expect(screen.getByLabelText("Complete, no release").textContent).toContain("nothing yet");
  });

  it("closes a card as already complete with its button: in a release it stays there, done", () => {
    let s = readyStore();
    s = moveTicketToSprint(s, 2, "v0.24");
    openSchedule(s);
    const inRelease = s.tickets.find((t) => t.id === 2)!;
    fireEvent.click(within(colByTitle("v0.24")!).getByRole("button", { name: /already complete/ }));
    expect(colByTitle("v0.24")!.textContent).toContain(inRelease.name);
    expect(colByTitle("v0.24")!.textContent).toMatch(/1 done/);
    expect(within(colByTitle("v0.24")!).queryByRole("button", { name: /already complete/ })).toBeNull();
    expect(screen.getByLabelText("Complete, no release").textContent).not.toContain(inRelease.name);
    const ready = colByTitle(READY)!;
    const name = ready.querySelector(".tname")!.textContent!;
    fireEvent.click(within(ready).getAllByRole("button", { name: /already complete/ })[0]);
    expect(screen.getByLabelText("Complete, no release").textContent).toContain(name);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getAllByText(/^already complete (CUST|TKT)-\d+$/)).toHaveLength(2);
  });

  it("closes a card as already complete when it is dropped on the complete column", () => {
    openSchedule();
    const card = colByTitle(READY)!.querySelector(".tcard")!;
    const name = card.querySelector(".tname")!.textContent!;
    fireEvent.dragStart(card);
    fireEvent.drop(screen.getByLabelText("Complete, no release").querySelector(".col-body")!);
    expect(colByTitle(READY)!.textContent).not.toContain(name);
    expect(screen.getByLabelText("Complete, no release").textContent).toContain(name);
  });

  it("takes a card out of its release when it is dropped on the complete column", () => {
    const s = moveTicketToSprint(readyStore(), 2, "v0.24");
    openSchedule(s);
    const name = s.tickets.find((t) => t.id === 2)!.name;
    fireEvent.dragStart(colByTitle("v0.24")!.querySelector(".tcard")!);
    fireEvent.drop(screen.getByLabelText("Complete, no release").querySelector(".col-body")!);
    expect(colByTitle("v0.24")!.textContent).not.toContain(name);
    expect(screen.getByLabelText("Complete, no release").textContent).toContain(name);
  });
});

describe("ticket dialog: release and close", () => {
  const dialog = () => screen.getByRole("dialog");

  it("moves the ticket between releases at once, and Save keeps the move", () => {
    const s = readyStore();
    openSchedule(s);
    const t = s.tickets[0];
    fireEvent.click(within(colByTitle(READY)!).getByRole("button", { name: t.name }));
    fireEvent.change(within(dialog()).getByLabelText("Ships in"), { target: { value: "v0.24" } });
    expect(colByTitle("v0.24")!.textContent).toContain(t.name);           // already moved, dialog still open
    fireEvent.change(within(dialog()).getByLabelText(/^Name/), { target: { value: `${t.name} (edited)` } });
    fireEvent.click(within(dialog()).getByRole("button", { name: /save ticket/i }));
    expect(colByTitle("v0.24")!.textContent).toContain(`${t.name} (edited)`); // the save did not undo the move
  });

  it("closes the ticket as already complete, and then shows it closed", () => {
    const s = readyStore();
    openSchedule(s);
    const t = s.tickets[0];
    fireEvent.click(within(colByTitle(READY)!).getByRole("button", { name: t.name }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "already complete" }));
    expect(within(dialog()).queryByLabelText("Ships in")).toBeNull();
    expect(dialog().textContent).toMatch(/done/);
    fireEvent.click(within(dialog()).getByRole("button", { name: /save ticket/i }));
    expect(screen.getByLabelText("Complete, no release").textContent).toContain(t.name);
  });

  it("offers no release choice for set-aside work, only closing it", () => {
    const s = readyStore();
    startWith({ ...s, tickets: s.tickets.map((t, i) => (i === 0 ? { ...t, state: "Deferred" as const } : t)) });
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    fireEvent.click(screen.getByText(s.tickets[0].name));
    expect(within(dialog()).queryByLabelText("Ships in")).toBeNull();
    expect(within(dialog()).getByRole("button", { name: "already complete" })).toBeTruthy();
  });

  it("closes deferred work from the Register as complete in the release it was finished in", () => {
    const s = readyStore();
    const t = s.tickets[0];
    startWith({ ...s, tickets: s.tickets.map((x) => (x.id === t.id ? { ...x, state: "Deferred" as const } : x)) });
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    fireEvent.click(screen.getByText(t.name));
    const pick = within(dialog()).getByLabelText("Complete in") as HTMLSelectElement;
    expect(pick.value).toBe("");                                             // no release of its own
    fireEvent.change(pick, { target: { value: "v0.24" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "already complete" }));
    expect(dialog().textContent).toMatch(/in v0\.24/);
    fireEvent.click(within(dialog()).getByRole("button", { name: /save ticket/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Plan$/ }));
    toStep(/Schedule/);
    expect(colByTitle("v0.24")!.textContent).toContain(t.name);
    expect(colByTitle("v0.24")!.textContent).toMatch(/1 done/);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getAllByText(new RegExp(`^already complete ${ticketLabel(t)} in v0\\.24$`))).toHaveLength(1);
  });

  it("offers the ticket's own release first when closing it", () => {
    const s = moveTicketToSprint(readyStore(), 2, "v0.24");
    openSchedule(s);
    fireEvent.click(within(colByTitle("v0.24")!).getByRole("button", { name: s.tickets.find((t) => t.id === 2)!.name }));
    expect((within(dialog()).getByLabelText("Complete in") as HTMLSelectElement).value).toBe("v0.24");
  });
});

describe("plan: check", () => {
  /** Three tickets shipping in v0.22, which shipped the day the clock is frozen at. */
  const shipped = () => {
    let s = readyStore();
    for (const id of [1, 2, 3]) s = moveTicketToSprint(s, id, "v0.22");
    return s;
  };

  it("asks about each ticket left in a shipped release, with nothing pre-selected", () => {
    startWith(shipped());
    toStep(/Check/);
    const region = screen.getByRole("region", { name: "Release close-out" });
    const radios = within(region).getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(9);
    expect(radios.some((r) => r.checked)).toBe(false);
    expect(within(region).getByRole("button", { name: /Apply 0 choices/ })).toHaveProperty("disabled", true);
  });

  it("applies the choices made and keeps the undecided", () => {
    startWith(shipped());
    toStep(/Check/);
    const region = () => screen.getByRole("region", { name: "Release close-out" });
    const [first, second] = within(region()).getAllByRole("group");
    fireEvent.click(within(first).getByLabelText("Done"));
    fireEvent.click(within(second).getByLabelText(/Carry over to v0.23/));
    fireEvent.click(within(region()).getByRole("button", { name: /Apply 2 choices/ }));
    expect(within(region()).getAllByRole("group")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText("close out 2 tickets")).toBeTruthy();
  });

  it("drops a close-out choice if that ticket leaves the close-out list", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    startWith(shipped());
    toStep(/Check/);
    const region = () => screen.getByRole("region", { name: "Release close-out" });
    const first = within(region()).getAllByRole("group")[0];
    fireEvent.click(within(first).getByLabelText("Done"));
    expect(within(region()).getByRole("button", { name: /Apply 1 choice/ })).toHaveProperty("disabled", false);
    // Open the ticket from close-out and delete it
    fireEvent.click(within(first).getByRole("button"));
    fireEvent.click(screen.getByRole("button", { name: "Delete ticket" }));
    expect(within(region()).getByRole("button", { name: /Apply 0 choices/ })).toHaveProperty("disabled", true);
    confirmSpy.mockRestore();
  });

  it("reports risks with the reason they matter", () => {
    const s = moveTicketToSprint(readyStore(3), 1, "v0.23");      // would have had to start in v0.21
    startWith(s);
    toStep(/Check/);
    expect(screen.getByText("Starts too late")).toBeTruthy();
    expect(screen.getByText(/would have had to start in v0.21/)).toBeTruthy();
  });
});

describe("project picker", () => {
  const openNewTicket = () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /New ticket/ }));
    return screen.getByRole("combobox", { name: "Relevant projects" });
  };

  /** Scoped to the picker: a <select> also exposes role "option" for its entries. */
  const pickerOption = () => within(screen.getByRole("listbox")).getAllByRole("option");

  it("offers a dropdown only when asked, and no chips for what is not chosen", () => {
    const input = openNewTicket();
    expect(screen.queryByRole("listbox")).toBeNull();          // closed until asked for
    fireEvent.focus(input);
    expect(pickerOption().length).toBe(DEFAULT_PROJECTS.length);
  });

  it("filters as you type and attaches the one you pick", () => {
    const input = openNewTicket();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "cind" } });
    expect(pickerOption().map((o) => o.textContent)).toEqual(["Cinder"]);

    fireEvent.click(pickerOption()[0]);
    expect(screen.getByRole("button", { name: /Cinder ✕/ })).toBeTruthy();   // now a chip
    expect(screen.queryByRole("listbox")).toBeNull();                       // and closed again
  });

  it("drops an attached project from the offers", () => {
    const input = openNewTicket();
    fireEvent.focus(input);
    fireEvent.click(pickerOption()[0]);                        // Atlas
    fireEvent.focus(input);
    expect(pickerOption().map((o) => o.textContent)).not.toContain("Atlas");
  });

  it("picks with the keyboard", () => {
    const input = openNewTicket();
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: "ArrowDown" });           // first offer, Atlas
    fireEvent.keyDown(input, { key: "Enter" });
    expect(screen.getByRole("button", { name: /Atlas ✕/ })).toBeTruthy();
  });

  it("removes an attached project when its chip is clicked", () => {
    const input = openNewTicket();
    fireEvent.focus(input);
    fireEvent.click(pickerOption()[0]);
    fireEvent.click(screen.getByRole("button", { name: /Atlas ✕/ }));
    expect(screen.queryByRole("button", { name: /Atlas ✕/ })).toBeNull();
  });

  it("says the list is fixed when nothing matches", () => {
    const input = openNewTicket();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByText(/No project matches/)).toBeTruthy();
  });
});

describe("projects page", () => {
  const openProjects = () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Projects$/ }));
  };
  const list = () => screen.getByRole("complementary", { name: "Project list" });
  const detail = () => screen.getByRole("region", { name: "Project detail" });
  const pick = (name: string) => fireEvent.click(within(list()).getByRole("button", { name: new RegExp(`^${name}`) }));

  it("lists the projects with counts, and shows the first", () => {
    openProjects();
    expect(within(list()).getAllByRole("listitem")).toHaveLength(DEFAULT_PROJECTS.length);
    expect(within(detail()).getByRole("heading", { level: 2 }).textContent).toBe("Atlas");
    expect(within(detail()).getAllByText(/SSO for the partner portal/).length).toBeGreaterThan(0);
  });

  it("has a No project section for open tickets on no project, which cannot be renamed or removed", () => {
    const s = freshStore();
    const loose = s.tickets[0];
    startWith({ ...s, tickets: s.tickets.map((t) => (t.id === loose.id ? { ...t, projects: [] } : t)) });
    fireEvent.click(screen.getByRole("button", { name: /^Projects$/ }));
    const entry = within(list()).getByRole("button", { name: /^No project/ });
    expect(entry.textContent).toMatch(/No project\s*1/);
    expect(within(list()).getAllByRole("listitem")).toHaveLength(DEFAULT_PROJECTS.length);   // not a project
    fireEvent.click(entry);
    expect(within(detail()).getByRole("heading", { level: 2 }).textContent).toBe("No project");
    expect(within(detail()).getAllByText(new RegExp(loose.name)).length).toBeGreaterThan(0);
    expect(within(detail()).queryByRole("button", { name: "Rename" })).toBeNull();
    expect(within(detail()).queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("says so when every open ticket has a project", () => {
    openProjects();
    fireEvent.click(within(list()).getByRole("button", { name: /^No project/ }));
    expect(within(detail()).getByText(/Every open ticket belongs to a project/)).toBeTruthy();
  });

  it("switching project switches the tickets", () => {
    openProjects();
    pick("Cinder");
    expect(within(detail()).getByRole("heading", { level: 2 }).textContent).toBe("Cinder");
    expect(within(detail()).getAllByText(/Webhook retries/).length).toBeGreaterThan(0);
  });

  it("searches the list", () => {
    openProjects();
    fireEvent.change(screen.getByLabelText("Search projects"), { target: { value: "bor" } });
    expect(within(list()).getAllByRole("listitem").map((li) => li.textContent)).toEqual([expect.stringMatching(/^Borealis/)]);
  });

  it("creates a project from the top of the list and selects it", () => {
    openProjects();
    fireEvent.change(screen.getByLabelText("New project name"), { target: { value: "Aurora" } });
    fireEvent.click(screen.getByRole("button", { name: /New project/ }));
    expect(within(detail()).getByRole("heading", { level: 2 }).textContent).toBe("Aurora");
  });

  it("renames in place, carrying the name to its tickets, and refuses a name in use", () => {
    openProjects();
    fireEvent.click(within(detail()).getByRole("button", { name: "Rename" }));
    const input = screen.getByLabelText("New name");
    fireEvent.change(input, { target: { value: "Cinder" } });
    expect(screen.getByText(/already a project/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Save name" })).toHaveProperty("disabled", true);
    fireEvent.change(input, { target: { value: "Atlas 2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save name" }));
    expect(within(detail()).getByRole("heading", { level: 2 }).textContent).toBe("Atlas 2");
    expect(within(detail()).getAllByText(/SSO for the partner portal/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText("rename project Atlas to Atlas 2")).toBeTruthy();
  });

  it("names how many tickets a removal detaches, then detaches them", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    openProjects();
    const used = freshStore().tickets.filter((t) => t.projects.includes("Atlas")).length;
    expect(used).toBeGreaterThan(0);
    fireEvent.click(within(detail()).getByRole("button", { name: "Remove" }));
    expect(confirmSpy.mock.calls[0][0]).toContain(`${used} ticket`);
    expect(within(list()).queryByRole("button", { name: /^Atlas/ })).toBeNull();
    confirmSpy.mockRestore();
  });

  it("edits a due date in the row, recorded in History", () => {
    openProjects();
    const row = within(detail()).getAllByRole("row").find((r) => r.textContent?.includes("SSO for the partner portal"))!;
    fireEvent.change(within(row).getByLabelText("Due date"), { target: { value: "2027-02-01" } });
    expect((within(row).getByLabelText("Due date") as HTMLInputElement).value).toBe("2027-02-01");
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText(/^due date for (CUST|TKT)-\d+$/)).toBeTruthy();
  });

  it("shows a fit warning in Check's words", () => {
    let s = readyStore();
    const id = s.tickets.find((t) => t.projects.includes("Atlas"))!.id;
    s = moveTicketToSprint(s, id, "v0.25");
    s = { ...s, tickets: s.tickets.map((t) => (t.id === id ? { ...t, dueDate: "2026-11-20", noHardDate: false } : t)) };
    startWith(s);
    fireEvent.click(screen.getByRole("button", { name: /^Projects$/ }));
    expect(within(detail()).getByText("Ships late")).toBeTruthy();
  });

  it("offers to add a project the picker cannot find, and attaches it", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /New ticket/ }));
    const input = screen.getByRole("combobox", { name: "Relevant projects" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "Aurora" } });
    expect(within(screen.getByRole("listbox")).queryAllByRole("option")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /add .Aurora. to the list/ }));
    expect(screen.getByRole("button", { name: /Aurora ✕/ })).toBeTruthy();
  });

  it("refuses a register in an older format whole, starting from the seed", () => {
    const s = freshStore();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...s, version: 4, tickets: [{ ...s.tickets[0], name: "From an old save" }] }));
    expect(load().tickets.some((t) => t.name === "From an old save")).toBe(false);
    expect(load().tickets).toHaveLength(s.tickets.length);
  });

  it("keeps a project name the tickets still carry when the list has forgotten it", () => {
    const s = freshStore();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...s, settings: { ...s.settings, projects: ["Atlas"] } }));
    const loaded = load();
    expect(loaded.settings.projects).toContain("Atlas");
    expect(loaded.settings.projects).toContain("Platform");   // reclaimed from the tickets
  });
});

describe("editing in the browser", () => {
  it("creates a ticket through the form", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /new ticket/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Audit the audit log" } });
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "because compliance" } });
    const picker = screen.getByRole("combobox", { name: "Relevant projects" });
    fireEvent.focus(picker);
    fireEvent.change(picker, { target: { value: "cind" } });
    fireEvent.click(within(screen.getByRole("listbox")).getByRole("option"));
    fireEvent.click(screen.getByRole("button", { name: /save ticket/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    expect(screen.getAllByText(/Audit the audit log/).length).toBeGreaterThan(0);
  });

  it("opens a ticket from the register and saves the edit", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    const row = screen.getAllByRole("row").find((r) => r.textContent?.includes("Timezone bug"))!;
    fireEvent.click(row);
    expect(screen.getByRole("dialog")).toBeTruthy();
    const name = screen.getByLabelText("Name") as HTMLInputElement;
    expect(name.value).toBe("Timezone bug in scheduled jobs");
    fireEvent.change(name, { target: { value: "Timezone bug in cron jobs" } });
    fireEvent.click(screen.getByRole("button", { name: /save ticket/i }));
    expect(screen.getAllByText(/Timezone bug in cron jobs/).length).toBeGreaterThan(0);
  });

  it("the register shows the fields you asked for", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    const head = screen.getAllByRole("row")[0].textContent ?? "";
    for (const col of ["Ticket", "Name", "Projects", "State", "Ships in", "Due", "Score", "Link"]) {
      expect(head).toContain(col);
    }
  });

  it("names a ticket by its CUST key, and finds the asks that still need one filed", () => {
    const s = freshStore();
    const linked = { ...s.tickets[0], externalUrl: "https://partnerco.atlassian.net/servicedesk/customer/portal/1/CUST-9001" };
    const bare = { ...s.tickets[1], externalUrl: null };
    startWith({ ...s, tickets: [linked, bare] });
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    const first = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("td")!.textContent);
    expect(first()).toEqual(expect.arrayContaining(["CUST-9001", `TKT-${String(bare.id).padStart(2, "0")}`]));
    fireEvent.click(screen.getByLabelText(/needs a CUST ticket \(1\)/));
    expect(first()).toEqual([`TKT-${String(bare.id).padStart(2, "0")}`]);
  });

  it("sorts the register by how many projects a ticket touches", () => {
    const s = freshStore();
    const wide = { ...s.tickets[0], name: "Widest ask", projects: ["Atlas", "Borealis", "Cinder", "Delta"] };
    startWith({ ...s, tickets: [...s.tickets.slice(1), wide] });
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    fireEvent.click(screen.getByRole("columnheader", { name: "Projects" }));
    expect(screen.getAllByRole("row")[1].textContent).toContain("Widest ask");
  });

  it("allows spaces in stakeholder names and blocks saving an invalid estimate", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /new ticket/i }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Space test" } });
    const stakeholders = screen.getByLabelText(/Stakeholders/i) as HTMLInputElement;
    fireEvent.change(stakeholders, { target: { value: "Dana R., Sam T." } });
    expect(stakeholders.value).toBe("Dana R., Sam T.");

    const est = screen.getByLabelText(/Effort \(FTE-sprints\)/i);
    fireEvent.change(est, { target: { value: "0" } });
    expect(screen.getByRole("button", { name: /save ticket/i })).toHaveProperty("disabled", true);
    fireEvent.change(est, { target: { value: "0.5" } });
    expect(screen.getByRole("button", { name: /save ticket/i })).toHaveProperty("disabled", false);
    fireEvent.click(screen.getByRole("button", { name: /save ticket/i }));

    const saved = load().tickets.find((t) => t.name === "Space test");
    expect(saved?.stakeholders).toEqual(["Dana R.", "Sam T."]);
    expect(saved?.estimate).toBe(0.5);
  });

  it("sorts Register by Due with dated tickets before undated ones", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    fireEvent.click(screen.getByRole("columnheader", { name: "Due" }));
    const rows = screen.getAllByRole("row").slice(1);
    const hasDate = rows.map((r) => /^\d{4}-\d{2}-\d{2}/.test(r.children[7].textContent ?? ""));
    const firstUndated = hasDate.indexOf(false);
    const lastDated = hasDate.lastIndexOf(true);
    expect(firstUndated).toBeGreaterThan(lastDated);
  });
});

describe("export path for updates", () => {
  it("offers summary, project, and print on Decisions", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /decline/i }));
    fireEvent.click(screen.getByRole("button", { name: /record decline/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Decisions$/ }));
    expect(screen.getByRole("button", { name: /copy summary/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /by project/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /save as pdf/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /download \.csv/i })).toBeNull();
    expect(screen.getAllByText(/Declined — won't do/).length).toBeGreaterThan(0);
  });

  it("offers every download from the header on any tab, each saying what it holds", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    const header = within(document.querySelector("header")!);
    fireEvent.click(header.getByRole("button", { name: /^Export/ }));
    const menu = within(screen.getByRole("group", { name: "Export" }));
    for (const name of [/decision summary \(\.md\)/i, /tickets by project \(\.md\)/i, /all tickets \(\.csv\)/i,
      /all tickets \(\.json\).*cannot be loaded/i, /full backup \(\.json\).*loads back/i]) {
      expect(menu.getByRole("button", { name })).toBeTruthy();
    }
  });
});

describe("board interaction", () => {
  it("drags a ticket between release columns", () => {
    openSchedule();
    const card = colByTitle(READY)!.querySelector(".tcard")!;
    const name = card.querySelector(".tname")!.textContent!;
    fireEvent.dragStart(card);
    const target = colByTitle("v0.24")!.querySelector(".col-body")!;
    fireEvent.dragOver(target);
    fireEvent.drop(target);
    expect(colByTitle("v0.24")!.textContent).toContain(name);
    expect(colByTitle(READY)!.textContent).not.toContain(name);
  });

  it("drags a ticket back to the backlog", () => {
    openSchedule();
    const card = colByTitle(READY)!.querySelector(".tcard")!;
    const name = card.querySelector(".tname")!.textContent!;
    fireEvent.dragStart(card);
    fireEvent.drop(colByTitle("v0.25")!.querySelector(".col-body")!);
    expect(colByTitle("v0.25")!.textContent).toContain(name);
    const moved = colByTitle("v0.25")!.querySelector(".tcard")!;
    fireEvent.dragStart(moved);
    fireEvent.drop(colByTitle(READY)!.querySelector(".col-body")!);
    expect(colByTitle(READY)!.textContent).toContain(name);
  });

  it("auto-optimize previews the moves and only applies on Apply", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: /auto-optimize/i }));
    expect(screen.getByText(/Proposed releases/)).toBeTruthy();
    // nothing has moved yet
    expect(colByTitle("v0.23")!.querySelectorAll(".tcard")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /^Apply$/ }));
    expect(screen.queryByText(/Proposed releases/)).toBeNull();
    expect(colByTitle("v0.23")!.querySelectorAll(".tcard").length).toBeGreaterThan(0);
  });

  it("discarding the preview changes nothing", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: /auto-optimize/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Discard$/ }));
    expect(colByTitle("v0.23")!.querySelectorAll(".tcard")).toHaveLength(0);
  });
});

describe("release dates and freeze", () => {
  it("shows each release's freeze and ship dates on the board", () => {
    openSchedule();
    const col = colByTitle("v0.23")!.textContent ?? "";
    expect(col).toMatch(/freeze \d{4}-\d{2}-\d{2}/);
    expect(col).toMatch(/ships \d{4}-\d{2}-\d{2}/);
  });

  it("edits a release's dates from the column", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: "v0.24" }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Release date"), { target: { value: "2027-03-01" } });
    fireEvent.click(screen.getByRole("button", { name: /save release/i }));
    expect(colByTitle("v0.24")!.textContent).toContain("2027-03-01");
  });

  it("warns about scope after freeze but still allows it", () => {
    openSchedule();

    // freeze v0.24 by hand, then drag something into it
    fireEvent.click(screen.getByRole("button", { name: "v0.24" }));
    fireEvent.change(screen.getByLabelText("Feature freeze"), { target: { value: "2020-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: /save release/i }));
    expect(colByTitle("v0.24")!.textContent).toContain("frozen");

    const card = colByTitle(READY)!.querySelector(".tcard")!;
    const name = card.querySelector(".tname")!.textContent!;
    fireEvent.dragStart(card);
    fireEvent.drop(colByTitle("v0.24")!.querySelector(".col-body")!);

    expect(screen.getByRole("status").textContent).toMatch(/scope after freeze/i);
    expect(colByTitle("v0.24")!.textContent).toContain(name);            // it went in
    expect(colByTitle("v0.24")!.textContent).toMatch(/1 after freeze/);  // and is reported
  });

  it("refuses a freeze date that lands after the release date", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: "v0.24" }));
    fireEvent.change(screen.getByLabelText("Feature freeze"), { target: { value: "2030-01-01" } });
    expect(screen.getByText(/freeze is after the release date/i)).toBeTruthy();
  });

  it("gives one release its own capacity, and blank returns it to the default", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: "v0.24" }));
    const cap = screen.getByLabelText(/^Capacity/) as HTMLInputElement;
    expect(cap.value).toBe("");
    expect(cap.placeholder).toMatch(/3 \(default\)/);
    fireEvent.change(cap, { target: { value: "0" } });
    expect((screen.getByRole("button", { name: /save release/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(cap, { target: { value: "5.5" } });
    fireEvent.click(screen.getByRole("button", { name: /save release/i }));
    expect(colByTitle("v0.24")!.textContent).toMatch(/0\/5\.5 FTE-sprints/);
    expect(colByTitle("v0.23")!.textContent).toMatch(/0\/3 FTE-sprints/);  // others keep the default
    fireEvent.click(screen.getByRole("button", { name: "v0.24" }));
    fireEvent.change(screen.getByLabelText(/^Capacity/), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /save release/i }));
    expect(colByTitle("v0.24")!.textContent).toMatch(/0\/3 FTE-sprints/);
  });

  it("keeps work done in a release on its column, as the record of what it shipped", () => {
    let s = moveTicketToSprint(readyStore(), 1, "v0.22");
    s = { ...s, tickets: s.tickets.map((t) => (t.id === 1 ? { ...t, state: "Done" as const, closed: "2026-10-18" } : t)) };
    openSchedule(s);
    const col = colByTitle("v0.22")!;
    const t = s.tickets.find((x) => x.id === 1)!;
    expect(col.textContent).toContain(t.name);
    expect(col.textContent).toMatch(/1 done/);
    expect(col.textContent).toMatch(/1\/3 FTE-sprints/);                  // its effort still counts there
    expect(col.querySelector(".tcard.done select")).toBeNull();            // nothing to move
  });
});

describe("settings", () => {
  const openSettings = () => fireEvent.click(screen.getByRole("button", { name: /^Settings$/ }));
  const dialog = () => screen.getByRole("dialog", { name: "Settings" });

  it("edits capacity, which every release is measured against, as one revertible change", () => {
    openSchedule();
    expect(colByTitle("v0.24")!.textContent).toMatch(/0\/3 FTE-sprints/);
    openSettings();
    expect(within(dialog()).getByText(/spends its estimate evenly across the releases it spans/)).toBeTruthy();
    fireEvent.change(within(dialog()).getByLabelText("Capacity per release"), { target: { value: "4.5" } });
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save settings" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(colByTitle("v0.24")!.textContent).toMatch(/0\/4\.5 FTE-sprints — 4\.5 left/);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText("edit settings")).toBeTruthy();
  });

  it("names an invalid value and will not save it", () => {
    render(<App />);
    openSettings();
    fireEvent.change(within(dialog()).getByLabelText("Capacity per release"), { target: { value: "0" } });
    expect(within(dialog()).getByText(/More than 0/)).toBeTruthy();
    fireEvent.change(within(dialog()).getByLabelText("Critical"), { target: { value: "-3" } });
    expect(within(dialog()).getByText(/0 or more/)).toBeTruthy();
    expect(within(dialog()).getByRole("button", { name: "Save settings" })).toHaveProperty("disabled", true);
  });

  it("restores defaults into the form without saving them", () => {
    const s = freshStore();
    startWith({ ...s, settings: { ...s.settings, commitTargetPerSprint: 5 } });
    openSettings();
    const cap = within(dialog()).getByLabelText("Capacity per release") as HTMLInputElement;
    expect(cap.value).toBe("5");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Restore defaults" }));
    expect(cap.value).toBe("3");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    openSettings();
    expect((within(dialog()).getByLabelText("Capacity per release") as HTMLInputElement).value).toBe("5");
  });

  it("records nothing when saved unchanged", () => {
    render(<App />);
    openSettings();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save settings" }));
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText(/Nothing recorded yet/)).toBeTruthy();
  });
});

describe("history tab", () => {
  it("records a labelled change and reverts it", () => {
    openSchedule();
    const card = colByTitle(READY)!.querySelector(".tcard")!;
    const name = card.querySelector(".tname")!.textContent!;
    fireEvent.change(card.querySelector("select")!, { target: { value: "v0.22" } });
    expect(colByTitle("v0.22")!.textContent).toContain(name);

    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByText(/move (CUST|TKT)-\d+ to v0\.22/)).toBeTruthy();

    fireEvent.click(screen.getAllByRole("button", { name: /revert to here/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /^Plan$/ }));
    expect(colByTitle(READY)!.textContent).toContain(name);
    expect(colByTitle("v0.22")!.querySelectorAll(".tcard")).toHaveLength(0);
  });

  it("offers a file and download path for version control", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.getByRole("button", { name: /save to file/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /restore a backup/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /download backup/i })).toBeTruthy();
  });

  it("offers no reset to demo data anywhere", () => {
    render(<App />);
    expect(screen.queryByRole("button", { name: /reset to demo/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    expect(screen.queryByRole("button", { name: /reset to demo/i })).toBeNull();
  });

  const pickFile = (text: string) => {
    (window as unknown as { showOpenFilePicker: unknown }).showOpenFilePicker =
      vi.fn(async () => [{ getFile: async () => ({ text: async () => text }) }]);
  };
  afterEach(() => { delete (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker; });

  it("restores a picked backup whole, downloading this browser's register first", async () => {
    const backup = freshStore();
    backup.tickets = backup.tickets.slice(0, 2);
    pickFile(serialize(backup));
    const saved: string[] = [];
    const createObjectURL = vi.fn((b: Blob) => { void b.text().then((t) => saved.push(t)); return "blob:x"; });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    await screen.findByText(/no file endpoint/);                       // startup's file check is done
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    expect(await screen.findByText(/restored a backup of 2 tickets.*downloaded first/)).toBeTruthy();
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(readStore(saved[0])!.tickets).toHaveLength(freshStore().tickets.length);   // the register it replaced
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    expect(document.querySelectorAll("tbody tr").length).toBe(2);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("refuses the JSON report, leaving the register as it was", async () => {
    pickFile(toJson(freshStore()));
    const confirm = vi.spyOn(window, "confirm");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    await screen.findByText(/no file endpoint/);
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    expect(await screen.findByText(/not a backup this version can load/)).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.queryByText("restore backup")).toBeNull();
    vi.restoreAllMocks();
  });
});

describe("acting on a register that has changed", () => {
  const dialog = () => screen.getByRole("dialog");

  it("shows a new proposal instead of applying a stale one", () => {
    openSchedule();
    fireEvent.click(screen.getByRole("button", { name: "Auto-optimize" }));
    const card = colByTitle(READY)!.querySelector(".tcard")!;
    fireEvent.change(card.querySelector("select")!, { target: { value: "v0.24" } });
    const waiting = colByTitle(READY)!.querySelectorAll(".tcard").length;
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.getByText(/this is a new proposal/)).toBeTruthy();
    expect(colByTitle(READY)!.querySelectorAll(".tcard")).toHaveLength(waiting);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.queryByRole("button", { name: "Apply" })).toBeNull();
  });

  it("closes in the release the editor has just moved the ticket to, and reports a freeze", () => {
    const s = readyStore();
    openSchedule(s);
    fireEvent.click(within(colByTitle(READY)!).getByRole("button", { name: s.tickets[0].name }));
    fireEvent.change(within(dialog()).getByLabelText("Ships in"), { target: { value: "v0.23" } });
    expect((within(dialog()).getByLabelText("Complete in") as HTMLSelectElement).value).toBe("v0.23");
    expect(dialog().textContent).not.toMatch(/scope after freeze/);
    fireEvent.change(within(dialog()).getByLabelText("Ships in"), { target: { value: "v0.22" } });
    expect(dialog().textContent).toMatch(/v0\.22 froze on/);
  });
});
