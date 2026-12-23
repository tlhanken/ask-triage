import { promises as fs } from "node:fs";
import os from "node:os";
import nodePath from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { freshStore, serialize, STORE_VERSION } from "../domain/store";
import { backupPath, decideVersion, decideWrite, etagOf, hostList, isWithin, knownHost, localDataFile, MAX_BYTES } from "./localData";

/** A real register with n tickets, so the server's validator (the app's own) accepts it. */
const register = (n: number, version: number = STORE_VERSION): string => {
  const s = freshStore(new Date("2026-10-18T12:00:00Z"));
  const tickets = Array.from({ length: n }, (_, i) => ({ ...s.tickets[i % s.tickets.length], id: i + 1 }));
  return JSON.stringify({ ...s, version, tickets, nextTicketId: n + 1 });
};

describe("decideWrite", () => {
  it("allows an ordinary write", () => {
    expect(decideWrite(register(3), register(4)).allow).toBe(true);
  });

  it("is not fooled by indentation", () => {
    const pretty = `${JSON.stringify(JSON.parse(register(1)), null, 2)}\n`;
    expect(decideWrite(pretty, register(2)).allow).toBe(true);
    expect(decideWrite(register(2), JSON.stringify({ tickets: [] }, null, 2)).allow).toBe(false);
  });

  it("refuses to replace a register that has tickets with one that does not", () => {
    const v = decideWrite(register(14), register(0));
    expect(v.allow).toBe(false);
    expect(v.reason).toMatch(/replace 14 tickets with none/);
  });

  it("allows an empty write when there is nothing to lose", () => {
    expect(decideWrite(null, register(0)).allow).toBe(true);   // establishing the file
    expect(decideWrite(register(0), register(0)).allow).toBe(true);
  });

  it("refuses anything that is not a register", () => {
    expect(decideWrite(register(3), "not json").allow).toBe(false);
    expect(decideWrite(register(3), JSON.stringify({ tickets: "nope" })).allow).toBe(false);
    expect(decideWrite(register(3), JSON.stringify({})).allow).toBe(false);
  });

  it("refuses a register the app could not load, however many tickets it has", () => {
    const s = JSON.parse(register(3));
    const bad = [
      { ...s, decisions: [null] },
      { ...s, tickets: [{ id: 1 }, { id: 2 }] },
      { ...s, version: 3 },
    ];
    for (const x of bad) expect(decideWrite(register(3), JSON.stringify(x))).toMatchObject({ allow: false, reason: expect.stringMatching(/cannot read|can read/) });
  });
});

// ------------------------------------------------------------------ the wiring

class FakeReq {
  private handlers: Record<string, ((chunk?: unknown) => void)[]> = {};
  constructor(
    public url: string,
    public method: string,
    private body = "",
    public headers: Record<string, string> = { "content-type": "application/json", host: "localhost:5173" },
  ) {}
  on(event: string, cb: (chunk?: unknown) => void) {
    (this.handlers[event] ??= []).push(cb);
    return this;
  }
  /** Fire the body, then end — after the handler has registered its listeners. */
  send() {
    if (this.body) for (const h of this.handlers.data ?? []) h(this.body);
    for (const h of this.handlers.end ?? []) h();
  }
}

/** A response that can be awaited until the handler has answered. Waiting on the
 *  answer, not on a timer, keeps these tests reliable on a slow or busy machine:
 *  the handler finishes its file writes before it calls end(). */
class FakeRes {
  statusCode = 200;
  body = "";
  headers: Record<string, string> = {};
  private finish: () => void = () => {};
  readonly done = new Promise<void>((r) => { this.finish = r; });
  setHeader(k: string, v: string) { this.headers[k] = v; }
  end(body?: string) { this.body = body ?? ""; this.finish(); }
}

describe("the data endpoint", () => {
  let dir: string;
  let file: string;
  let handler: (req: FakeReq, res: FakeRes, next: () => void) => void;

  beforeEach(async () => {
    dir = await fs.mkdtemp(nodePath.join(os.tmpdir(), "ask-triage-data-"));
    file = nodePath.join(dir, "register.json");
    const plugin = localDataFile(file);
    plugin.configureServer({ middlewares: { use(fn: unknown) { handler = fn as typeof handler; } } });
  });

  afterEach(async () => { await fs.rm(dir, { recursive: true, force: true }); });

  /** A write from a tab that has read the file it is writing over, as the app does.
   *  `ifMatch` overrides that: null sends none, a string sends that version. */
  const post = async (body: string, headers?: Record<string, string>, ifMatch?: string | null) => {
    const res = new FakeRes();
    const current = await fs.readFile(file, "utf8").catch(() => null);
    const base = ifMatch === undefined ? (current === null ? null : etagOf(current)) : ifMatch;
    const all = { ...(headers ?? { "content-type": "application/json", host: "localhost:5173" }), ...(base ? { "if-match": base } : {}) };
    const req = new FakeReq("/__data", "POST", body, all);
    handler(req, res, () => { throw new Error("should not fall through"); });
    req.send();
    await res.done;
    return res;
  };

  it("writes a register to the file", async () => {
    const res = await post(register(14));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(14);
  });

  it("refuses an empty write over a real register, and leaves the file alone", async () => {
    await post(register(14));
    const res = await post(register(0));
    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body).reason).toMatch(/replace 14 tickets with none/);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(14);   // untouched
  });

  it("refuses a request by a name another site could point here, reading and writing", async () => {
    await post(register(2));
    for (const method of ["GET", "HEAD", "POST"]) {
      const res = new FakeRes();
      handler(new FakeReq("/__data", method, "", { host: "evil.example:5173", "content-type": "application/json" }), res,
        () => { throw new Error("should not fall through"); });
      await res.done;
      expect(res.statusCode).toBe(403);
      expect(res.body).not.toContain("tickets");
    }
  });

  it("refuses a body too large to be a register, and writes nothing", async () => {
    await post(register(2));
    const res = await post("x".repeat(MAX_BYTES + 1));
    expect(res.statusCode).toBe(413);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(2);
  });

  it("serves the file back, and reports 204 when there is none", async () => {
    const empty = new FakeRes();
    handler(new FakeReq("/__data", "GET"), empty, () => { throw new Error("fell through"); });
    await empty.done;
    expect(empty.statusCode).toBe(204);

    await post(register(2));
    const res = new FakeRes();
    handler(new FakeReq("/__data", "GET"), res, () => { throw new Error("fell through"); });
    await res.done;
    expect(JSON.parse(res.body).tickets).toHaveLength(2);
  });

  it("passes anything that is not the endpoint along", () => {
    let passed = false;
    handler(new FakeReq("/index.html", "GET"), new FakeRes(), () => { passed = true; });
    expect(passed).toBe(true);
    passed = false;
    handler(new FakeReq("/__database", "GET"), new FakeRes(), () => { passed = true; });
    expect(passed).toBe(true);                                // a prefix is not the endpoint
  });

  it("leaves no temporary file behind after a write", async () => {
    await post(register(3));
    await post(register(4));
    expect(await fs.readdir(dir)).toEqual(["register.json"]);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(4);
  });

  // A page on any other site can send a "simple" cross-origin POST with no
  // preflight — a form or a text/plain fetch. Neither may reach the file.
  it("refuses a write that is not sent as JSON, and leaves the file alone", async () => {
    await post(register(14));
    const res = await post(register(1), { "content-type": "text/plain", host: "localhost:5173" });
    expect(res.statusCode).toBe(415);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(14);
  });

  it("refuses a write from another origin, and allows one from its own", async () => {
    await post(register(14));
    const foreign = await post(register(1), {
      "content-type": "application/json", host: "localhost:5173", origin: "https://evil.example",
    });
    expect(foreign.statusCode).toBe(403);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(14);

    const own = await post(register(2), {
      "content-type": "application/json", host: "100.64.0.1:5173", origin: "http://100.64.0.1:5173",
    });
    expect(own.statusCode).toBe(200);
  });

  // -------------------------------------------------------------- stale writes

  const get = async (method = "GET") => {
    const res = new FakeRes();
    handler(new FakeReq("/__data", method), res, () => { throw new Error("fell through"); });
    await res.done;
    return res;
  };

  it("serves the file's version as an ETag, and HEAD sends no body", async () => {
    await post(register(2));
    const raw = await fs.readFile(file, "utf8");
    const res = await get();
    expect(res.headers.etag).toBe(etagOf(raw));
    const head = await get("HEAD");
    expect(head.headers.etag).toBe(etagOf(raw));
    expect(head.body).toBe("");
  });

  it("refuses a write based on a version that is no longer current, and leaves the file alone", async () => {
    await post(register(3));
    const tabB = (await get()).headers.etag;             // a second tab loads the file
    const tabA = await post(register(4));                  // the first tab saves
    expect(tabA.statusCode).toBe(200);

    const stale = await post(register(5), undefined, tabB);
    expect(stale.statusCode).toBe(409);
    expect(JSON.parse(stale.body).stale).toBe(true);
    expect(JSON.parse(stale.body).reason).toMatch(/another tab or machine/);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(4);   // A's change kept
  });

  it("accepts a write based on the current version, and returns the next one", async () => {
    await post(register(3));
    const etag = (await get()).headers.etag;
    const res = await post(register(4), undefined, etag);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).etag).toBe(etagOf(await fs.readFile(file, "utf8")));
    expect(res.headers.etag).toBe(JSON.parse(res.body).etag);
  });

  it("refuses a write with no version over an existing file, but establishes a new one", async () => {
    expect((await post(register(3), undefined, null)).statusCode).toBe(200);    // no file yet
    const res = await post(register(4), undefined, null);
    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body).stale).toBe(true);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(3);
  });

  it("treats a hand edit as a new version", async () => {
    await post(register(3));
    const before = (await get()).headers.etag;
    await fs.writeFile(file, register(3).replace("{", "{ "), "utf8");             // same data, edited by hand
    expect((await get()).headers.etag).not.toBe(before);
    expect((await post(register(4), undefined, before)).statusCode).toBe(409);
  });

  it("marks an empty-write refusal as not stale, so the app can tell the two apart", async () => {
    await post(register(14));
    const res = await post(register(0));
    expect(JSON.parse(res.body).stale).toBe(false);
  });

  // -------------------------------------------------------------- format changes

  it("keeps a copy of the old file when a write changes the format version", async () => {
    const old = register(3, STORE_VERSION - 1);                    // an older register, left on disk
    await fs.writeFile(file, old, "utf8");
    const next = register(1);
    const res = await post(next);
    expect(res.statusCode).toBe(200);
    const backup = JSON.parse(res.body).backup as string;
    expect(nodePath.basename(backup)).toMatch(new RegExp(`^register\\.v${STORE_VERSION - 1}\\..+\\.json$`));
    expect(await fs.readFile(backup, "utf8")).toBe(old);
    expect(await fs.readFile(file, "utf8")).toBe(next);
  });

  it("keeps no copy when the format version is unchanged", async () => {
    await post(register(3));
    const res = await post(register(4));
    expect(JSON.parse(res.body).backup).toBeUndefined();
    expect(await fs.readdir(dir)).toEqual(["register.json"]);
  });

  it("keeps the replaced register beside it when a restore or overwrite asks, and says where", async () => {
    await post(register(3));
    const before = await fs.readFile(file, "utf8");
    const res = await post(register(5), { "content-type": "application/json", host: "localhost:5173", "x-keep-current": "1" });
    expect(res.statusCode).toBe(200);
    const kept = JSON.parse(res.body).kept as string;
    expect(nodePath.basename(kept)).toMatch(/^register\.replaced\..+\.json$/);
    expect(await fs.readFile(kept, "utf8")).toBe(before);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(5);
  });

  it("does not replace a file it cannot read", async () => {
    await fs.mkdir(file, { recursive: true });                // reading a directory fails, and not with ENOENT
    const res = await post(register(3));
    expect(res.statusCode).toBe(500);
    expect((await fs.stat(file)).isDirectory()).toBe(true);
  });

  it("keeps nothing for a refused restore", async () => {
    await post(register(3));
    const res = await post(register(5), { "content-type": "application/json", host: "localhost:5173", "x-keep-current": "1" }, '"stale"');
    expect(res.statusCode).toBe(409);
    expect(await fs.readdir(dir)).toEqual(["register.json"]);
  });

  it("serializes concurrent writes so only one wins on the same ETag", async () => {
    await post(register(2));
    const etag = (await get()).headers.etag;
    const headers = { "content-type": "application/json", host: "localhost:5173", "if-match": etag };
    const reqA = new FakeReq("/__data", "POST", register(3), headers);
    const reqB = new FakeReq("/__data", "POST", register(4), headers);
    const resA = new FakeRes();
    const resB = new FakeRes();
    handler(reqA, resA, () => { throw new Error("should not fall through"); });
    handler(reqB, resB, () => { throw new Error("should not fall through"); });
    reqA.send();
    reqB.send();
    await Promise.all([resA.done, resB.done]);
    expect([resA.statusCode, resB.statusCode].sort()).toEqual([200, 409]);
    expect(JSON.parse(await fs.readFile(file, "utf8")).tickets).toHaveLength(3);
    expect(await fs.readdir(dir)).toEqual(["register.json"]);
  });

  it("preserves multi-byte UTF-8 characters split across chunks", async () => {
    const s = JSON.parse(register(1));
    const payload = serialize({ ...s, tickets: [{ ...s.tickets[0], name: "TKT-01 — em-dash" }] });
    const bytes = Buffer.from(payload, "utf8");
    const split = bytes.indexOf(0xe2) + 1;                        // mid-character inside "—"
    const req = new FakeReq("/__data", "POST", "", { "content-type": "application/json", host: "localhost:5173" });
    const res = new FakeRes();
    handler(req, res, () => { throw new Error("should not fall through"); });
    // Feed two Buffer chunks directly to the registered listeners.
    const rawReq = req as unknown as { handlers: Record<string, ((c?: unknown) => void)[]> };
    for (const h of rawReq.handlers.data ?? []) h(bytes.subarray(0, split));
    for (const h of rawReq.handlers.data ?? []) h(bytes.subarray(split));
    for (const h of rawReq.handlers.end ?? []) h();
    await res.done;
    expect(res.statusCode).toBe(200);
    expect(await fs.readFile(file, "utf8")).toBe(payload);
  });

  it("reports 500 instead of 204 when reading the file fails for a reason other than ENOENT", async () => {
    await fs.mkdir(file);                                         // EISDIR on readFile
    const res = await get();
    expect(res.statusCode).toBe(500);
  });
});

describe("decideVersion", () => {
  it("allows establishing a file only without a version", () => {
    expect(decideVersion(null, "").allow).toBe(true);
    expect(decideVersion(null, '"abc"').allow).toBe(false);   // the file was removed under us
  });

  it("requires the current version over an existing file", () => {
    const raw = register(2);
    expect(decideVersion(raw, "").allow).toBe(false);
    expect(decideVersion(raw, '"nope"').allow).toBe(false);
    expect(decideVersion(raw, etagOf(raw)).allow).toBe(true);
  });
});

describe("backupPath", () => {
  it("names the copy for its format and the moment it was replaced, beside the file", () => {
    const p = backupPath("/data/register.json", 3, new Date("2026-11-01T20:15:00.123Z"));
    expect(p).toBe(nodePath.join("/data", "register.v3.2026-11-01T20-15-00-123Z.json"));
    expect(nodePath.basename(backupPath("/d/r.json", null))).toMatch(/^r\.vunknown\./);
    expect(nodePath.basename(backupPath("/d/r.json", "replaced"))).toMatch(/^r\.replaced\./);
  });
});

describe("who the endpoint answers", () => {
  it("reads a list of names, and refuses one that would allow any", () => {
    expect(hostList(" a.example, ,.team.example ")).toEqual(["a.example", ".team.example"]);
    expect(hostList()).toEqual([]);
    for (const bad of [".", "a.example,.."]) expect(() => hostList(bad)).toThrow(/would allow any/);
  });

  it("knows localhost, IP addresses and the configured host, and no other name", () => {
    for (const h of ["localhost:5173", "127.0.0.1:5173", "[::1]:5173", "100.64.0.1:5173", "app.localhost"]) {
      expect(knownHost(h)).toBe(true);
    }
    expect(knownHost("evil.example:5173")).toBe(false);
    expect(knownHost("")).toBe(false);
    expect(knownHost("box.example:5173", ["box.example"])).toBe(true);
    expect(knownHost("a.team.example", [".team.example"])).toBe(true);
    expect(knownHost("team.example:80", [".team.example"])).toBe(true);
    expect(knownHost("evilteam.example", [".team.example"])).toBe(false);
    expect(knownHost("a.box.example", ["box.example"])).toBe(false);
  });
});

describe("a register inside a served folder", () => {
  it("is recognised through a linked folder", async () => {
    const dir = await fs.mkdtemp(nodePath.join(os.tmpdir(), "ask-triage-link-"));
    try {
      const served = nodePath.join(dir, "public");
      await fs.mkdir(served);
      const link = nodePath.join(dir, "elsewhere");
      await fs.symlink(served, link, "junction");     // the type matters on Windows only
      expect(isWithin(served, nodePath.join(link, "r.json"))).toBe(true);
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("is recognised, even in a folder whose name starts with two dots", () => {
    expect(isWithin("public", "public/r.json")).toBe(true);
    expect(isWithin("public", "public/..old/r.json")).toBe(true);
    expect(isWithin("public", "data/register.json")).toBe(false);
    expect(isWithin("public", "public/../r.json")).toBe(false);
  });
});
