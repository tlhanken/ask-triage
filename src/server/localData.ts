import { createHash, randomUUID } from "node:crypto";
import { promises as fs, realpathSync } from "node:fs";
import { isIP } from "node:net";
import nodePath from "node:path";
import { readStore } from "../domain/store";

/**
 * Local-file persistence for the dev and preview servers. A static build has no
 * server; the client falls back to the File System Access API there.
 *
 * Deliberately a file, not a database — see openspec/ for the reasoning. That
 * file is gitignored, and the app rewrites it automatically on every change, so
 * one write that empties it destroys the record outright — there is no commit to
 * fall back on. The guard below exists for exactly that, and lives at the
 * filesystem boundary rather than only in the interface, because the interface
 * is not the only thing that can POST.
 */

export interface WriteDecision {
  allow: boolean;
  reason?: string;
  existingTickets: number;
  incomingTickets: number;
}

const ENDPOINT = "/__data";

/** Far above any real register; stops a request from filling memory or the disk. */
export const MAX_BYTES = 20 * 1024 * 1024;

/** The names in ASK_TRIAGE_ALLOWED_HOSTS. A bare "." is refused: it matches any name
 *  written with a trailing dot, so every site's. */
export function hostList(value = ""): string[] {
  const names = value.split(",").map((h) => h.trim()).filter(Boolean);
  if (names.some((h) => /^\.+$/.test(h))) throw new Error('ASK_TRIAGE_ALLOWED_HOSTS must name hosts; "." would allow any');
  return names;
}

/**
 * Is the request addressed to this machine by a name that cannot be borrowed? A page on
 * another site can point its own domain at this address (DNS rebinding) and then
 * read and write as if it were the app. That needs a domain name, so only an IP
 * address, localhost or a configured name is answered. Vite has this check too,
 * but plugin middleware runs before it. A configured name starting with "."
 * covers its subdomains, as Vite reads it.
 */
export function knownHost(host: string, configured: string[] = []): boolean {
  if (!URL.canParse(`http://${host}`)) return false;
  const name = new URL(`http://${host}`).hostname;
  const bare = name.replace(/^\[|\]$/g, "");
  return isIP(bare) !== 0 || name === "localhost" || name.endsWith(".localhost") ||
    configured.some((c) => {
      const want = c.toLowerCase();
      return name === want || (want.startsWith(".") && (name === want.slice(1) || name.endsWith(want)));
    });
}

/**
 * The version of a register file: a hash of its bytes, quoted as an HTTP entity tag.
 *
 * A hash rather than a counter stored in the register, so there is nothing to
 * migrate, and so a hand edit or a restored backup changes the version too.
 */
export const etagOf = (raw: string): string => `"${createHash("sha256").update(raw, "utf8").digest("hex")}"`;

/** The stored format version of a register, or null when it has none or is not JSON. */
export const formatVersion = (raw: string): number | null => {
  try {
    const v = (JSON.parse(raw) as { version?: unknown })?.version;
    return typeof v === "number" ? v : null;
  } catch {
    return null;
  }
};

const ticketCount = (raw: string): number | null => {
  try {
    const parsed = JSON.parse(raw) as { tickets?: unknown };
    return Array.isArray(parsed?.tickets) ? parsed.tickets.length : null;
  } catch {
    return null;
  }
};

/**
 * Refuse a write that is not a register this version of the app can read, or that
 * would replace a register containing tickets with one containing none.
 *
 * The incoming register is checked by the app's own readStore, so the file can only
 * ever hold what every load path accepts: a malformed write would otherwise land on
 * disk and then be refused by every tab that tried to open it.
 *
 * An empty write can never establish anything: the app's own startup ignores an
 * empty file, and its fresh state always carries the seed. So a zero-ticket
 * write is never something the app does on purpose, and the only thing it can do
 * is lose the record.
 */
export function decideWrite(existingRaw: string | null, incomingRaw: string): WriteDecision {
  const incoming = readStore(incomingRaw)?.tickets.length ?? null;
  const existing = existingRaw === null ? 0 : ticketCount(existingRaw);
  const existingTickets = existing ?? 0;

  if (incoming === null) {
    return { allow: false, reason: "refused: that is not a register this version of the app can read", existingTickets, incomingTickets: 0 };
  }
  if (existing !== null && existing > 0 && incoming === 0) {
    return {
      allow: false,
      reason: `refused: that would replace ${existing} tickets with none`,
      existingTickets,
      incomingTickets: incoming,
    };
  }
  return { allow: true, existingTickets, incomingTickets: incoming };
}

/**
 * Refuse a write that was based on a version of the file that is no longer current.
 *
 * The client sends back the ETag it last saw as If-Match. Without it a write is
 * accepted only to establish a file that does not exist yet, so a plain POST cannot
 * skip the check. A stale write is how a second tab, or a second machine, would
 * otherwise overwrite the first one's work without anyone being told.
 */
export function decideVersion(existingRaw: string | null, ifMatch: string): { allow: true } | { allow: false; reason: string } {
  if (existingRaw === null) {
    return ifMatch
      ? { allow: false, reason: "stale: the register file was removed since this copy was loaded" }
      : { allow: true };
  }
  if (!ifMatch) {
    return { allow: false, reason: "stale: a register file already exists; load it before writing over it" };
  }
  if (ifMatch !== etagOf(existingRaw)) {
    return { allow: false, reason: "stale: another tab or machine changed the register file since this copy was loaded" };
  }
  return { allow: true };
}

/**
 * Where to keep the old file when a write changes the register's format version,
 * or when a restore or an overwrite replaces it.
 *
 * The register is untracked, so a format change that went wrong would have no commit
 * to fall back on, and History cannot undo a restore. The old file is copied beside
 * the register, named for why it was kept (its format, or "replaced") and when it
 * was replaced, and never touched again.
 */
export function backupPath(file: string, version: number | null | "replaced", now = new Date()): string {
  const dir = nodePath.dirname(file);
  const base = nodePath.basename(file, nodePath.extname(file));
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const why = version === "replaced" ? version : `v${version ?? "unknown"}`;
  return nodePath.join(dir, `${base}.${why}.${stamp}.json`);
}

interface Req {
  url?: string;
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
  on(event: string, cb: (chunk?: unknown) => void): void;
}
interface Res {
  statusCode: number;
  setHeader(k: string, v: string): void;
  end(body?: string): void;
}
type Next = () => void;

const header = (req: Req, name: string): string => {
  const v = req.headers?.[name];
  return (Array.isArray(v) ? v[0] : v) ?? "";
};

/**
 * Why a write must be refused before it is even read, or null when it may go on.
 *
 * Any page in the browser can POST here: a form, or a text/plain fetch, is a
 * "simple" request that needs no preflight, so the browser sends it cross-origin
 * without asking. The app always sends JSON from its own origin, so anything else
 * is refused. Origin is absent on some same-origin requests, and that is allowed.
 */
export function refuseRequest(req: Req): { status: number; reason: string } | null {
  if (!header(req, "content-type").toLowerCase().startsWith("application/json")) {
    return { status: 415, reason: "refused: a register is sent as application/json" };
  }
  const origin = header(req, "origin");
  if (origin) {
    let host = "";
    try { host = new URL(origin).host; } catch { /* unparseable: refused below */ }
    if (host !== header(req, "host")) {
      return { status: 403, reason: "refused: that write came from another site" };
    }
  }
  return null;
}

/**
 * Replace the file in one step: write a sibling temp file, then rename it over
 * the original. A crash mid-write then leaves the old register whole instead of
 * a truncated one — and this file is the only copy, with no commit behind it.
 */
async function writeAtomically(file: string, body: string): Promise<void> {
  await fs.mkdir(nodePath.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, body, "utf8");
    await fs.rename(tmp, file);
  } catch (err) {
    await fs.rm(tmp, { force: true });
    throw err;
  }
}

/** Where a path really leads, through links and junctions, though it may not exist yet. */
function realPath(path: string): string {
  const full = nodePath.resolve(path);
  try {
    return realpathSync.native(full);
  } catch {
    const up = nodePath.dirname(full);
    return up === full ? full : nodePath.join(realPath(up), nodePath.basename(full));
  }
}

/** Is `file` somewhere under `dir`? A folder whose name only starts with ".." is under it. */
export function isWithin(dir: string, file: string): boolean {
  const rel = nodePath.relative(realPath(dir), realPath(file));
  // An absolute answer means another drive.
  return rel !== ".." && !rel.startsWith(`..${nodePath.sep}`) && !nodePath.isAbsolute(rel);
}

/** The middleware, exported so it can be driven directly in tests. */
export function localDataFile(file = nodePath.resolve(process.cwd(), "data/register.json"), hosts: string[] = []) {
  // Serialize POST read-check-write cycles so two concurrent saves with the same
  // If-Match ETag cannot both pass decideVersion and overwrite each other.
  let writeQueue: Promise<void> = Promise.resolve();

  const handler = (req: Req, res: Res, next: Next): void => {
    const path = (req.url ?? "").split("?")[0];
    if (path !== ENDPOINT) return next();

    res.setHeader("cache-control", "no-store");
    if (!knownHost(header(req, "host"), hosts)) {
      res.statusCode = 403;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: false, reason: "refused: open the app by localhost or an IP address, or add this name to ASK_TRIAGE_ALLOWED_HOSTS" }));
      return;
    }

    if (req.method === "GET" || req.method === "HEAD") {
      fs.readFile(file, "utf8")
        .then((text) => {
          res.setHeader("content-type", "application/json");
          res.setHeader("etag", etagOf(text));
          res.end(req.method === "HEAD" ? undefined : text);
        })
        .catch((err: unknown) => {
          if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
            res.statusCode = 204;                 // no file yet is not an error
            res.end();
            return;
          }
          res.statusCode = 500;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        });
      return;
    }

    if (req.method !== "POST") return next();

    const refused = refuseRequest(req);
    if (refused) {
      res.statusCode = refused.status;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: false, reason: refused.reason }));
      return;
    }

    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk) => {
      if (chunk === undefined || chunk === null || size > MAX_BYTES) return;
      const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), "utf8");
      size += part.length;
      if (size <= MAX_BYTES) { chunks.push(part); return; }
      chunks.length = 0;
      res.statusCode = 413;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: false, reason: "refused: that is too large to be a register" }));
    });
    req.on("end", () => {
      if (size > MAX_BYTES) return;
      const body = Buffer.concat(chunks).toString("utf8");
      const run = async () => {
        let existing: string | null = null;
        try {
          existing = await fs.readFile(file, "utf8");
        } catch (err: unknown) {
          // Only a missing file may be created. One that cannot be read is not replaced.
          if ((err as { code?: string }).code !== "ENOENT") {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, reason: "the register file could not be read, so nothing was written" }));
            return;
          }
        }
        const refuse = (reason: string, stale: boolean) => {
          res.statusCode = 409;                 // conflict: nothing was written
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ ok: false, stale, reason }));
        };
        const version = decideVersion(existing, header(req, "if-match"));
        if (!version.allow) return refuse(version.reason, true);
        const verdict = decideWrite(existing, body);
        if (!verdict.allow) return refuse(verdict.reason ?? "refused", false);
        try {
          let backup: string | undefined;
          let kept: string | undefined;
          if (existing !== null && formatVersion(existing) !== formatVersion(body)) {
            backup = backupPath(file, formatVersion(existing));
            await writeAtomically(backup, existing);
          }
          // A restore, or a deliberate overwrite, replaces the whole file and History cannot
          // undo it, so the old one is kept first. Without that copy, nothing is written.
          if (existing !== null && header(req, "x-keep-current") && !backup) {
            kept = backupPath(file, "replaced");
            await writeAtomically(kept, existing);
          }
          await writeAtomically(file, body);
          const etag = etagOf(body);
          res.setHeader("content-type", "application/json");
          res.setHeader("etag", etag);
          res.end(JSON.stringify({
            ok: true, file, etag, tickets: verdict.incomingTickets,
            ...(backup ? { backup } : {}), ...(backup || kept ? { kept: kept ?? backup } : {}),
          }));
        } catch (err: unknown) {
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: String(err) }));
        }
      };
      writeQueue = writeQueue.then(run, run);
    });
  };

  return {
    name: "priority-tracker-local-data",
    configureServer(server: { middlewares: { use(fn: unknown): void } }) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server: { middlewares: { use(fn: unknown): void } }) {
      server.middlewares.use(handler);
    },
  };
}
