import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { loadEnv } from "vite";
import { describe, expect, it } from "vitest";

/**
 * The repo is public and the register holds real work, so nothing from it may be in a
 * file git would publish. This can only check a machine that has a register: CI has
 * none and skips it.
 */
const LIVE = loadEnv("development", process.cwd(), "ASK_TRIAGE_").ASK_TRIAGE_DATA_FILE || "data/register.json";

interface Live {
  tickets: { id: number; name: string; summary: string; notes: string; externalUrl: string | null }[];
  decisions: { ticketId: number; reason: string }[];
}

describe("live register content stays out of the repo", () => {
  it.skipIf(!existsSync(LIVE))("is in no file git would publish", () => {
    const live = JSON.parse(readFileSync(LIVE, "utf8")) as Live;
    const keys = new Map<string, number>();
    // Short names and reasons are ordinary phrases, which would match by chance.
    const texts: [string, number][] = [];
    for (const t of live.tickets) {
      for (const m of (t.externalUrl ?? "").matchAll(/CUST-\d+/g)) keys.set(m[0], t.id);
      if (t.name.length >= 14) texts.push([t.name, t.id]);
      for (const x of [t.summary, t.notes]) if (x.length >= 25) texts.push([x.slice(0, 60), t.id]);
    }
    // Reasons are typed in a few words, so check shorter ones, but not the app's own.
    for (const d of live.decisions)
      if (d.reason.length >= 12 && d.reason !== "already complete") texts.push([d.reason.slice(0, 60), d.ticketId]);

    const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
      .split("\n").filter((f) => f && existsSync(f) && statSync(f).isFile());
    // Report where, never what: test output gets pasted around.
    const found = new Set<string>();
    for (const f of files) {
      const body = readFileSync(f, "utf8");
      for (const m of body.matchAll(/CUST-\d+/g)) if (keys.has(m[0])) found.add(`${f}: key of TKT-${keys.get(m[0])}`);
      for (const [text, id] of texts) if (body.includes(text)) found.add(`${f}: text of TKT-${id}`);
    }
    expect([...found]).toEqual([]);
  });
});
