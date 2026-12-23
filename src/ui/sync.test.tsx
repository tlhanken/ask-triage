// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App from "./App";
import { decideWrite, etagOf } from "../server/localData";
import { recordDecision } from "../domain/decisions";
import { freshStore, readStore, serialize } from "../domain/store";

/**
 * A stand-in for the dev server's file endpoint, with the same rules: ETag on read,
 * If-Match on write, 409 for a stale write. It records the order of requests so a
 * test can say what happened before what.
 */
class FakeServer {
  file: string | null = null;
  log: string[] = [];
  /** Files kept beside the register when a restore asked for it. */
  kept: string[] = [];
  /** Hold GETs until released, to widen the startup window on purpose. */
  private gate: Promise<void> = Promise.resolve();
  private release: () => void = () => {};
  /** Hold POSTs until released, to make a change while a write is in flight. */
  private postGate: Promise<void> = Promise.resolve();
  private releasePost: () => void = () => {};

  holdReads() {
    this.gate = new Promise((r) => { this.release = r; });
  }
  releaseReads() { this.release(); }
  holdWrites() {
    this.postGate = new Promise((r) => { this.releasePost = r; });
  }
  releaseWrites() { this.releasePost(); }

  fetch = async (_url: string, init: RequestInit = {}): Promise<Response> => {
    const method = init.method ?? "GET";
    this.log.push(method);
    if (method === "HEAD" || method === "GET") {
      if (method === "GET") await this.gate;
      const tag = this.file === null ? null : etagOf(this.file);
      if (this.file === null) return new Response(null, { status: 204 });
      return new Response(method === "HEAD" ? null : this.file, { status: 200, headers: { etag: tag! } });
    }
    await this.postGate;
    const tag = this.file === null ? null : etagOf(this.file);
    const headers = (init.headers ?? {}) as Record<string, string>;
    const ifMatch = headers["if-match"] ?? "";
    const stale = this.file === null ? ifMatch !== "" : ifMatch !== tag;
    if (stale) {
      return new Response(JSON.stringify({ ok: false, stale: true, reason: "stale: another tab or machine changed the register file since this copy was loaded" }), { status: 409 });
    }
    const verdict = decideWrite(this.file, String(init.body));
    if (!verdict.allow) return new Response(JSON.stringify({ ok: false, stale: false, reason: verdict.reason }), { status: 409 });
    let kept: string | undefined;
    if (this.file !== null && headers["x-keep-current"]) {
      this.kept.push(this.file);
      kept = `data/register.replaced.${this.kept.length}.json`;
    }
    this.file = String(init.body);
    const next = etagOf(this.file);
    return new Response(JSON.stringify({ ok: true, file: "data/register.json", etag: next, ...(kept ? { kept } : {}) }), { status: 200, headers: { etag: next } });
  };
}

let server: FakeServer;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-18T12:00:00Z") });
  server = new FakeServer();
  vi.stubGlobal("fetch", server.fetch);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A register on disk that differs from the seed in one visible way. */
const fileWith = (name: string) => {
  const s = freshStore();
  s.tickets[0] = { ...s.tickets[0], name };
  return serialize(s);
};

const historyStatus = async (text: RegExp) => {
  fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
  await waitFor(() => expect(document.body.textContent).toMatch(text), { timeout: 3000 });
};

describe("the file is the source of truth", () => {
  it("loads the file on startup, whatever browser storage holds", async () => {
    server.file = fileWith("From the file");
    localStorage.setItem("revel-priority-tracker-v1", fileWith("From the browser"));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("From the file")).toBeTruthy());
    expect(screen.queryByText("From the browser")).toBeNull();
  });

  it("writes nothing to the file until the read has finished", async () => {
    server.file = fileWith("Real work");
    server.holdReads();
    render(<App />);
    await new Promise((r) => setTimeout(r, 900));              // longer than the autosave delay
    expect(server.log).not.toContain("POST");
    server.releaseReads();
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("Real work")).toBeTruthy());
    expect(server.file).toContain("Real work");
  });

  it("establishes the file from the browser when there is none", async () => {
    render(<App />);
    await waitFor(() => expect(server.file).not.toBeNull(), { timeout: 3000 });
    expect(JSON.parse(server.file!).tickets.length).toBeGreaterThan(0);
  });

  it("never writes over a file this version cannot read", async () => {
    server.file = JSON.stringify({ version: 1, tickets: [{ id: 1 }] });
    render(<App />);
    await historyStatus(/not one this version can read/);
    await new Promise((r) => setTimeout(r, 900));
    expect(server.log).not.toContain("POST");
  });

  it("keeps saving as long as it is the only writer", async () => {
    render(<App />);
    await waitFor(() => expect(server.file).not.toBeNull(), { timeout: 3000 });
    for (const name of ["first", "second"]) {
      fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
      fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: name } });
      fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
      await waitFor(() => expect(server.file).toContain(`"${name}"`), { timeout: 3000 });
    }
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a stale write is refused", () => {
  it("stops a second tab from overwriting the first, and says why", async () => {
    server.file = fileWith("Shared");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("Shared")).toBeTruthy());

    // Another tab saves in the meantime.
    server.file = fileWith("Changed elsewhere");

    // This tab makes a change, and its write is refused.
    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));

    const alert = await screen.findByRole("alert", {}, { timeout: 3000 });
    expect(alert.textContent).toMatch(/Another tab or machine changed the register file/);
    expect(server.file).toContain("Changed elsewhere");          // the other tab's work stands
    expect(server.file).not.toContain('"Mine"');

    // No further writes are attempted while the conflict stands.
    const posts = server.log.filter((m) => m === "POST").length;
    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Also mine" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await new Promise((r) => setTimeout(r, 900));
    expect(server.log.filter((m) => m === "POST").length).toBe(posts);
  });

  it("offers this tab's copy as a download, holding every change made in it", async () => {
    server.file = fileWith("Shared");
    const saved: string[] = [];
    const createObjectURL = vi.fn((b: Blob) => { void b.text().then((t) => saved.push(t)); return "blob:x"; });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("Shared")).toBeTruthy());
    server.file = fileWith("Changed elsewhere");

    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await screen.findByRole("alert", {}, { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Download my copy" }));
    await waitFor(() => expect(saved.length).toBe(1));
    expect(saved[0]).toContain('"Mine"');
  });

  it("reloads the file on request, and resumes saving", async () => {
    server.file = fileWith("Shared");
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("Shared")).toBeTruthy());
    server.file = fileWith("Changed elsewhere");

    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Mine" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await screen.findByRole("alert", {}, { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Reload from file" }));
    await waitFor(() => expect(screen.getByText("Changed elsewhere")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Mine")).toBeNull();

    // Saving resumes against the reloaded version.
    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "After reload" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    await waitFor(() => expect(server.file).toContain('"After reload"'), { timeout: 3000 });
  });
});

describe("closing the tab", () => {
  it("sends an unsaved change on pagehide, with keepalive and the version it was based on", async () => {
    server.file = fileWith("Shared");
    const sent: RequestInit[] = [];
    const real = server.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
      if (init.keepalive) sent.push(init);
      return real(url, init);
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("Shared")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Last second" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save/ }));
    window.dispatchEvent(new Event("pagehide"));                 // before the 600ms autosave

    expect(sent).toHaveLength(1);
    expect((sent[0].headers as Record<string, string>)["if-match"]).toBe(etagOf(fileWith("Shared")));
    await waitFor(() => expect(server.file).toContain('"Last second"'));
  });

  it("sends nothing when everything is already saved", async () => {
    server.file = fileWith("Shared");
    const sent: RequestInit[] = [];
    const real = server.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
      if (init.keepalive) sent.push(init);
      return real(url, init);
    });
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Register$/ }));
    await waitFor(() => expect(screen.getByText("Shared")).toBeTruthy());
    window.dispatchEvent(new Event("pagehide"));
    expect(sent).toHaveLength(0);
  });
});

describe("browser storage this version cannot read", () => {
  it("is left alone, and says so, when it cannot be set aside", async () => {
    const key = "revel-priority-tracker-v1";
    localStorage.setItem(key, "not a register");
    const real = Storage.prototype.setItem;
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === `${key}-refused`) throw new Error("quota");
      real.call(this, k, v);
    });
    render(<App />);
    expect(screen.getByRole("alert").textContent).toMatch(/no change is kept in this browser/);
    await waitFor(() => expect(server.file).not.toBeNull(), { timeout: 3000 });
    expect(localStorage.getItem(key)).toBe("not a register");
    full.mockRestore();
  });
});

describe("restoring a backup with the file endpoint", () => {
  const pickFile = (text: string) => {
    (window as unknown as { showOpenFilePicker: unknown }).showOpenFilePicker =
      vi.fn(async () => [{ getFile: async () => ({ text: async () => text }) }]);
  };
  afterEach(() => {
    delete (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker;
    vi.restoreAllMocks();
  });

  /** A backup: the file's register with one deferral recorded, so it differs. */
  const backupOf = (raw: string) => recordDecision(readStore(raw)!, 2, "Defer", "waiting on the partner", "2026-11-02");

  const openHistory = async () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^History$/ }));
    await waitFor(() => expect(document.body.textContent).toMatch(/loaded from the register file/), { timeout: 3000 });
  };

  it("writes the backup, keeps the replaced register beside it, and only then shows it", async () => {
    server.file = fileWith("Before restore");
    const before = server.file;
    pickFile(serialize(backupOf(before)));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await openHistory();
    server.holdWrites();
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    await screen.findByText(/Restoring the backup/);
    expect(screen.queryByRole("button")).toBeNull();                          // nothing can be edited meanwhile
    window.dispatchEvent(new Event("pagehide"));                              // and closing now sends nothing old
    server.releaseWrites();
    await waitFor(() => expect(document.body.textContent).toMatch(/restored a backup of .* kept at data\/register\.replaced/), { timeout: 3000 });
    expect(server.log.filter((m) => m === "POST")).toHaveLength(1);
    expect(server.kept).toEqual([before]);
    expect(readStore(server.file!)!.decisions).toHaveLength(1);
    // A fresh page reads the restore back from the file, whatever the browser holds.
    cleanup();
    localStorage.clear();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^Decisions$/ }));
    expect(await screen.findAllByText(/waiting on the partner/)).not.toHaveLength(0);
  });

  it("closes a form opened while the backup was being picked", async () => {
    server.file = fileWith("Shared");
    const text = serialize(backupOf(server.file));
    let choose: () => void = () => {};
    (window as unknown as { showOpenFilePicker: unknown }).showOpenFilePicker = vi.fn(
      () => new Promise((resolve) => { choose = () => resolve([{ getFile: async () => ({ text: async () => text }) }]); }));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    choose();
    await waitFor(() => expect(document.body.textContent).toMatch(/restored a backup of/), { timeout: 3000 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("runs one restore at a time when two pickers were opened", async () => {
    server.file = fileWith("Shared");
    const text = serialize(backupOf(server.file));
    const choose: (() => void)[] = [];
    (window as unknown as { showOpenFilePicker: unknown }).showOpenFilePicker = vi.fn(
      () => new Promise((resolve) => { choose.push(() => resolve([{ getFile: async () => ({ text: async () => text }) }])); }));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    server.holdWrites();
    choose[0]();
    await screen.findByText(/Restoring the backup/);
    choose[1]();
    await new Promise((r) => setTimeout(r, 50));
    server.releaseWrites();
    await waitFor(() => expect(document.body.textContent).toMatch(/restored a backup of/), { timeout: 3000 });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(server.kept).toHaveLength(1);
  });

  it("keeps the file it replaces when a conflict is overwritten", async () => {
    server.file = fileWith("Shared");
    vi.spyOn(window, "confirm").mockReturnValue(true);
    await openHistory();
    server.file = fileWith("Changed elsewhere");
    const theirs = server.file;
    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Mine" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Save/ }));
    await screen.findByRole("alert", {}, { timeout: 3000 });
    fireEvent.click(screen.getByRole("button", { name: "Save to file" }));
    await waitFor(() => expect(server.file).toContain('"Mine"'), { timeout: 3000 });
    expect(server.kept).toEqual([theirs]);
  });

  it("refuses, changing nothing, while this tab has a change not yet written", async () => {
    server.file = fileWith("Shared");
    pickFile(serialize(backupOf(server.file)));
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    await openHistory();
    server.holdWrites();
    fireEvent.click(screen.getByRole("button", { name: "+ New ticket" }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: "Unsaved" } });
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^Save/ }));
    await new Promise((r) => setTimeout(r, 900));                              // the autosave is now in flight, held
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/not in the register file yet/));
    expect(confirm).not.toHaveBeenCalled();
    server.releaseWrites();
    await waitFor(() => expect(server.file).toContain('"Unsaved"'), { timeout: 3000 });
    expect(server.kept).toEqual([]);
  });

  it("refuses a restore whose write is stale, and keeps nothing", async () => {
    server.file = fileWith("Shared");
    pickFile(serialize(backupOf(server.file)));
    vi.spyOn(window, "confirm").mockImplementation(() => {
      server.file = fileWith("Changed elsewhere");                            // another tab saves meanwhile
      return true;
    });
    await openHistory();
    fireEvent.click(screen.getByRole("button", { name: /restore a backup/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/not restored: stale/), { timeout: 3000 });
    expect(server.file).toContain("Changed elsewhere");
    expect(server.kept).toEqual([]);
    expect(screen.getByRole("alert").textContent).toMatch(/Another tab or machine changed/);
  });
});
