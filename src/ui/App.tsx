import { useEffect, useRef, useState } from "react";
import { queueHealth } from "../domain/assess";
import { type DecisionAction, editableFields, label, type Ticket, ticketLabel } from "../domain/schema";
import { applyCloseOut, type CloseOutChoice, editTicket, markAlreadyComplete, recordDecision } from "../domain/decisions";
import { planRevert, revertTo, withHistory } from "../domain/history";
import { applyPlan, fillReleaseDates, type Move } from "../domain/optimize";
import { pipeline } from "../domain/pipeline";
import { rankTicket, unrankTicket } from "../domain/prioritize";
import { addProject, addSprint, blankTicket, createTicket, deleteTicket, moveTicketToSprint, readStore, removeProject, removeSprint, renameProject, checkRestore, restoreBackup, serialize, shiftSprint, type Snapshot, type Store, updateSprint } from "../domain/store";
import {
  currentEtag, fileEndpointAvailable, load, save, loadFromEndpoint, loadFromPicker, saveOnExit, saveToFile, storageHeld,
} from "./persist";
import { iso } from "../domain/dates";
import { stamp } from "../domain/exporters";
import { download } from "./download";
import Plan, { type Step } from "./Plan";
import Projects from "./Projects";
import Register from "./Register";
import DecisionLog from "./Decisions";
import ExportMenu from "./ExportMenu";
import History from "./History";
import TicketForm from "./TicketForm";
import SprintForm from "./SprintForm";
import SettingsForm from "./SettingsForm";
import { settingValues, updateSettings } from "../domain/settings";

const TABS = [
  ["plan", "Plan"], ["projects", "Projects"], ["register", "Register"], ["decisions", "Decisions"],
  ["history", "History"],
] as const;
type Tab = (typeof TABS)[number][0];

export default function App() {
  const [store, setStore] = useState<Store>(() => load());
  const [tab, setTab] = useState<Tab>("plan");
  const [step, setStep] = useState<Step>("fill");
  const [editing, setEditing] = useState<{ ticket: Ticket } | null>(null);
  const [creating, setCreating] = useState(false);
  const [editingSettings, setEditingSettings] = useState(false);
  const [editingSprint, setEditingSprint] = useState<string | null>(null);
  /** True once the register file has been read (or found absent): autosave runs only then. */
  const [fileMode, setFileMode] = useState(false);
  const [status, setStatus] = useState("checking for the register file…");
  /** Set when the server refused a write as stale. Autosave stops until it is resolved. */
  const [conflict, setConflict] = useState<string | null>(null);
  /** Set while the register on screen is about to be replaced, by a restore or a
   *  reload. Nothing can be edited meanwhile. */
  const [busy, setBusy] = useState<string | null>(null);
  /** The same, readable by a restore whose picker was open when another one started. */
  const busyRef = useRef(false);

  // The file's version this tab's copy is based on, and the text last written or
  // read, so an unchanged register is not written again. Refs, because the save
  // queue reads them after earlier saves finish, not when they were scheduled.
  const server = useRef(false);
  const etag = useRef<string | null>(null);
  const lastText = useRef<string | null>(null);
  const conflictRef = useRef<string | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  /** Reads of the register file in flight, at startup or on a reload. A count, so one
   *  finishing does not clear another. Startup is the first. */
  const reads = useRef(1);
  /** The register as last rendered, for work that finishes after an await. */
  const latest = useRef(store);

  const markConflict = (why: string | null) => { conflictRef.current = why; setConflict(why); };

  /** Every mutation goes through here, so every change is labelled and revertible.
   *  `op` describes the action in a form the board can query later. */
  const act = (label: string, mutate: (s: Store) => Store, op?: Snapshot["op"]) =>
    setStore((cur) => withHistory(cur, label, mutate, new Date(), op));
  /** A ticket's name for a History label: CUST-9001, or TKT-90 when it has no Revel ticket. */
  const tl = (id: number): string => {
    const t = store.tickets.find((x) => x.id === id);
    return t ? ticketLabel(t) : label(id);
  };

  useEffect(() => { latest.current = store; save(store); }, [store]);
  // Both depend on today's date, so render again when it changes under an open tab.
  const [, setDay] = useState(() => iso(new Date()));
  useEffect(() => {
    const look = () => setDay(iso(new Date()));
    const timer = window.setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", look); };
  }, []);

  // Not memoised: both depend on today's date as well as the store.
  const p = pipeline(store);
  const wait = queueHealth(store.tickets, store.settings).avgWaitWeeks;

  /**
   * Write this tab's register to the file, one save at a time.
   *
   * Saves are chained so each one sends the version the previous one produced. Two
   * in flight at once would race, and the second would be refused as stale by the
   * first. `overwrite` bases the write on whatever the file holds now, so it
   * replaces it on purpose: the user chose that, in the face of a conflict.
   */
  const writeFile = (text: string, overwrite = false) => {
    queue.current = queue.current.then(async () => {
      if (conflictRef.current && !overwrite) return;
      // Superseded by a later change, which writes itself. Writing this one anyway
      // could put an older register back over a restore that landed in between.
      if (!overwrite && text !== serialize(latest.current)) return;
      let base = etag.current;
      if (overwrite) {
        const now = await currentEtag();
        if (now === undefined) { setStatus("⚠ could not reach the register file"); return; }
        base = now;
      }
      const r = await saveToFile(text, base, overwrite);      // an overwrite keeps the file it replaces
      if (r.where === "file") {
        etag.current = r.etag ?? null;
        lastText.current = text;
        if (overwrite) { markConflict(null); setFileMode(true); }
        setStatus(r.kept ? `${r.message}; the file it replaced was kept at ${r.kept}` : r.message);
      } else if (r.where === "stale") {
        markConflict(r.message);
        setStatus(`⚠ ${r.message}`);
      } else {
        setStatus(r.where === "refused" ? `⚠ ${r.message}` : r.message);
      }
    });
  };

  /** Block editing and close any open form: its ticket or release belongs to the
   *  register being replaced, and the same id may name something else after. */
  const replacing = (why: string) => {
    setEditing(null);
    setCreating(false);
    setEditingSettings(false);
    setEditingSprint(null);
    busyRef.current = true;
    setBusy(why);
  };
  const replaced = () => { busyRef.current = false; setBusy(null); };

  /** Replace this tab's register with the file. The file is the source of truth, so
   *  its history comes with it: this tab's copy is not on that history, which is why
   *  the conflict banner offers to download it first. */
  const reloadFromFile = () => {
    replacing("Reading the register file…");
    reads.current++;
    // In the write queue, so it cannot read the file while an overwrite is on its way.
    queue.current = queue.current.then(async () => {
      try { await readFileIn(); } finally { reads.current--; replaced(); }
    });
  };
  const readFileIn = async () => {
    const got = await loadFromEndpoint();
    if (!got) { setStatus(got === null ? "there is no register file yet" : "⚠ could not reach the register file"); return; }
    const loaded = readStore(got.text);
    if (!loaded) { setStatus("that is not a register this version can read"); return; }
    etag.current = got.etag;
    lastText.current = got.text;
    latest.current = loaded;                       // a queued write must not see the old one
    setStore(loaded);
    markConflict(null);
    setFileMode(true);
    setStatus("loaded from the register file");
  };

  // Startup: is there a server? Then read the file, and only then start writing.
  // Switching autosave on before the read lets a fresh browser's seed data reach
  // the file first.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try { await startup(); } finally { if (!cancelled) reads.current--; }
    })();
    async function startup() {
      const available = await fileEndpointAvailable();
      if (cancelled) return;
      server.current = available;
      if (!available) {
        setStatus("this browser only — no file endpoint, so nothing is written to disk");
        return;
      }
      const got = await loadFromEndpoint();
      if (cancelled) return;
      if (got === undefined) {
        setStatus("⚠ could not read the register file, so nothing is written to it");
        return;
      }
      if (got === null) {                       // no file yet: this browser establishes it
        etag.current = null;
        setFileMode(true);
        setStatus("writing to a new register file");
        return;
      }
      etag.current = got.etag;
      const fromFile = readStore(got.text);
      if (!fromFile) {
        // Never autosave over a file this version cannot read. Saving from History
        // replaces it deliberately, and the server keeps the old one beside it.
        setStatus("⚠ the register file is not one this version can read, so nothing is written to it");
        return;
      }
      // An empty register is never adopted: fresh state always carries the seed,
      // so an empty file can only be an accident. This browser's register replaces it.
      if (fromFile.tickets.length > 0) {
        lastText.current = got.text;
        setStore(fromFile);
        setStatus("loaded from the register file");
      } else {
        setStatus("the register file was empty; writing this browser's register to it");
      }
      setFileMode(true);
    }
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!fileMode || conflict) return;
    const text = serialize(store);
    if (text === lastText.current) return;
    const t = window.setTimeout(() => writeFile(text), 600);
    return () => window.clearTimeout(t);
    // writeFile only reads refs and setters, so it is safe to leave out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, fileMode, conflict]);

  // A change made in the last moments before the tab closes would otherwise wait
  // for a debounce that never fires. On pagehide, send it with keepalive instead.
  useEffect(() => {
    if (!fileMode || conflict) return;
    const onHide = () => {
      // The latest register, not this render's: a restore moves the version on before React re-renders.
      const text = serialize(latest.current);
      if (text !== lastText.current) saveOnExit(text, etag.current);
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [store, fileMode, conflict]);

  /** History's "Save to file". In a conflict, or over a file this version cannot
   *  read, it overwrites — but only once the user says so. */
  const saveNow = () => {
    const text = serialize(store);
    // Until startup has looked, there may be a server and a file this tab has not seen.
    if (reads.current > 0) { setStatus("⚠ the register file is still being read; try again in a moment"); return; }
    if (!server.current) {
      void saveToFile(text).then((r) => setStatus(r.where === "refused" ? `⚠ ${r.message}` : r.message));
      return;
    }
    if (conflict || !fileMode) {
      if (!window.confirm(
        "Replace the register file with this tab's copy? The file as it is now is kept beside it.",
      )) return;
      writeFile(text, true);
      return;
    }
    writeFile(text);
  };

  const downloadCopy = () =>
    download(`register-${stamp()}.json`, serialize(store), "application/json");

  const decide = (ticketId: number, action: DecisionAction, reason: string, revisit: string | null) =>
    act(`${action.toLowerCase()} ${tl(ticketId)}`, (cur) => recordDecision(cur, ticketId, action, reason, revisit));

  const complete = (id: number, release?: string | null) =>
    act(`already complete ${tl(id)}${release ? ` in ${release}` : ""}`, (cur) => markAlreadyComplete(cur, id, new Date(), release));

  const closeOut = (choices: { id: number; choice: CloseOutChoice }[]) =>
    act(`close out ${choices.length} ticket${choices.length === 1 ? "" : "s"}`, (cur) => applyCloseOut(cur, choices));

  const move = (id: number, sp: string | null) =>
    act(`move ${tl(id)} to ${sp ?? "unscheduled"}`, (cur) => moveTicketToSprint(cur, id, sp), {
      kind: "move", ticketId: id, sprint: sp,
    });

  const confirmRemoveSprint = (name: string): boolean => {
    if (!window.confirm(`Delete ${name}? Its tickets go back to the backlog — nothing is deleted.`)) return false;
    act(`remove release ${name}`, (cur) => removeSprint(cur, name));
    return true;
  };

  /**
   * Replace the whole register with a Full backup the user picks: tickets, releases,
   * settings, decisions and history. History cannot undo that, so the register it
   * replaces is kept as a file first: the server keeps it beside the register in
   * the same write, and without a server it is downloaded. With the server, the
   * screen changes only once the write has landed, so a restore shown is a restore saved.
   */
  const restoreFromFile = async () => {
    const blocked = (): string | null =>
      reads.current > 0 ? "the register file is still being read; try again in a moment"
      : conflictRef.current ? "another tab changed the register file; reload from it first, then restore"
      // The server keeps the file it replaces, so the file must hold this register.
      : server.current && serialize(latest.current) !== lastText.current
        ? "this register is not in the register file yet, so it could not be kept; wait for it to save, or save it from History"
      : null;
    const why = blocked();
    if (why) { setStatus(`⚠ ${why}`); return; }
    const raw = await loadFromPicker();
    if (!raw) { setStatus("no file chosen"); return; }
    // One replacement at a time: the one under way would unlock editing under this one.
    if (busyRef.current) return;
    const backup = readStore(raw);
    if (!backup) {
      setStatus("⚠ that is not a backup this version can load (the JSON report cannot be loaded; use a Full backup)");
      return;
    }
    const check = checkRestore(latest.current, backup);
    if (!check.ok) { setStatus(`⚠ not restored: ${check.reason}`); return; }
    const n = backup.tickets.length;
    const keptName = `register-before-restore-${stamp()}.json`;
    if (!window.confirm(
      `Replace the whole register with this backup (${n} tickets)? Its tickets, decisions and history replace this ` +
      "register's, and History cannot undo it. The register as it is now is kept " +
      (server.current ? "as a file beside the register file" : `as a download, ${keptName}`) +
      "; restoring that file is the way back.",
    )) { setStatus("restore cancelled"); return; }

    if (!server.current) {
      download(keptName, serialize(latest.current), "application/json");
      replacing("Restoring the backup…");
      setStore(restoreBackup(latest.current, backup));
      replaced();
      setStatus(`restored a backup of ${n} tickets; this browser's register was downloaded first as ${keptName}`);
      return;
    }
    replacing("Restoring the backup…");
    queue.current = queue.current.then(async () => {
      try { await writeRestore(); } finally { replaced(); }
    });
    async function writeRestore() {
      if (!backup) return;
      const late = blocked();                      // the picker and the dialog took time
      if (late) { setStatus(`⚠ not restored: ${late}`); return; }
      const next = restoreBackup(latest.current, backup);
      const text = serialize(next);
      const r = await saveToFile(text, etag.current, true);
      if (r.where === "file") {
        etag.current = r.etag ?? null;
        lastText.current = text;
        latest.current = next;
        setStore(next);
        setStatus(`restored a backup of ${n} tickets; the register it replaced was kept at ${r.kept ?? "a file beside it"}`);
        return;
      }
      if (r.where === "stale") markConflict(r.message);
      setStatus(`⚠ not restored: ${r.message}`);
    }
  };

  if (busy) return <div className="card empty" role="status">{busy}</div>;

  return (
    <>
      <header className="top">
        <h1>Priority tracker</h1>
        <nav className="tabs">
          {TABS.map(([id, name]) => (
            <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{name}</button>
          ))}
        </nav>
        <div className="spacer" />
        <div className="dim small pipeline" aria-label="Pipeline">
          {p.fillOut} to fill out · {p.prioritize} to rank · {p.schedule} to schedule · {p.check} to check
          {p.nudges > 0 && <> · {p.nudges} would still help</>}
          {Number.isFinite(wait) && <> · queued {Math.round(wait)}w</>}
        </div>
        <ExportMenu store={store} />
        <button className="dim" onClick={() => setEditingSettings(true)}>Settings</button>
        <button className="pick" onClick={() => setCreating(true)}>+ New ticket</button>
      </header>

      {storageHeld() && (
        <div className="conflict" role="alert">
          This browser holds a register this version cannot read, and there is no room to set it
          aside, so no change is kept in this browser.
          <button className="pick" onClick={downloadCopy}>Download my copy</button>
        </div>
      )}

      {conflict && (
        <div className="conflict" role="alert">
          <b>Another tab or machine changed the register file.</b>{" "}
          This tab has stopped saving to it, so nothing is overwritten. Download this tab's copy
          first if it has changes you want to keep.
          <span className="conflict-actions">
            <button onClick={downloadCopy}>Download my copy</button>
            <button className="pick" onClick={reloadFromFile}>Reload from file</button>
          </span>
        </div>
      )}

      <main>
        {tab === "plan" && (
          <Plan
            store={store}
            counts={p}
            step={step}
            onStep={setStep}
            onEdit={(t) => setEditing({ ticket: t })}
            onFill={(id, patch) => act(`fill out ${tl(id)}`, (cur) => editTicket(cur, id, patch))}
            onAddProject={(n) => act(`add project ${n}`, (cur) => addProject(cur, n))}
            onDecide={decide}
            onComplete={complete}
            onRank={(id, position) => act(`rank ${tl(id)} at ${position + 1}`, (cur) => rankTicket(cur, id, position))}
            onUnrank={(id) => act(`unrank ${tl(id)}`, (cur) => unrankTicket(cur, id))}
            onCloseOut={closeOut}
            onMove={move}
            onAddSprint={(n) => act(`add release ${n}`, (cur) => addSprint(cur, n))}
            onRemoveSprint={confirmRemoveSprint}
            onShiftSprint={(n, d) => act(`reorder ${n}`, (cur) => shiftSprint(cur, n, d))}
            onApplyPlan={(moves: Move[]) =>
              act(`auto-optimize (${moves.length} moves)`, (cur) => applyPlan(cur, moves))}
            onEditSprint={setEditingSprint}
            onFillDates={() => act("fill in release dates", fillReleaseDates)}
          />
        )}
        {tab === "projects" && (
          <Projects
            store={store}
            onEdit={(t) => setEditing({ ticket: t })}
            onEditTicket={(id, patch) => act(`due date for ${tl(id)}`, (cur) => editTicket(cur, id, patch))}
            onAddProject={(n) => act(`add project ${n}`, (cur) => addProject(cur, n))}
            onRenameProject={(from, to) => act(`rename project ${from} to ${to}`, (cur) => renameProject(cur, from, to))}
            onRemoveProject={(n) => act(`remove project ${n}`, (cur) => removeProject(cur, n))}
          />
        )}
        {tab === "register" && <Register store={store} onEdit={(t) => setEditing({ ticket: t })} />}
        {tab === "decisions" && <DecisionLog store={store} />}
        {tab === "history" && (
          <History
            store={store}
            onRevert={(i) => {
              const plan = planRevert(store, i);
              if (!plan.ok) { setStatus(`⚠ ${plan.reason}`); return; }
              setStore((cur) => revertTo(cur, i));
              setStatus(plan.oldest
                ? `reverted to before "${plan.label}" — the oldest state the history still holds`
                : `reverted to before "${plan.label}"`);
            }}
            onSaveFile={saveNow}
            onLoadFile={restoreFromFile}
            onDownload={() => download(`register-${stamp()}.json`, serialize(store), "application/json")}
            fileMode={fileMode}
            status={status}
          />
        )}
      </main>

      {editingSettings && (
        <SettingsForm
          values={settingValues(store.settings)}
          onCancel={() => setEditingSettings(false)}
          onSave={(values) => { act("edit settings", (cur) => updateSettings(cur, values)); setEditingSettings(false); }}
        />
      )}

      {creating && (
        <TicketForm
          initial={blankTicket()}
          projects={store.settings.projects}
          onAddProject={(n) => act(`add project ${n}`, (cur) => addProject(cur, n))}
          onCancel={() => setCreating(false)}
          onSave={(draft) => { act("new ticket", (cur) => createTicket(cur, draft)); setCreating(false); }}
        />
      )}

      {editing && (
        <TicketForm
          key={editing.ticket.id}
          initial={editing.ticket}
          editingId={editing.ticket.id}
          current={store.tickets.find((t) => t.id === editing.ticket.id)}
          projects={store.settings.projects}
          sprints={store.settings.sprints}
          onMove={move}
          onComplete={complete}
          onAddProject={(n) => act(`add project ${n}`, (cur) => addProject(cur, n))}
          onCancel={() => setEditing(null)}
          onSave={(draft, id) => {
            // Only what a person edits: a release move or close made in the dialog stays.
            if (id) act(`edit ${tl(id)}`, (cur) => editTicket(cur, id, editableFields(draft)));
            setEditing(null);
          }}
          onDelete={(id) => {
            if (window.confirm("Delete this ticket? This can be undone from History.")) {
              act(`delete ${tl(id)}`, (cur) => deleteTicket(cur, id));
              setEditing(null);
            }
          }}
        />
      )}

      {editingSprint && (() => {
        const sp = store.settings.sprints.find((x) => x.name === editingSprint);
        if (!sp) return null;
        return (
          <SprintForm
            key={sp.name}
            sprint={sp}
            defaultCapacity={store.settings.commitTargetPerSprint}
            onCancel={() => setEditingSprint(null)}
            onSave={(patch) => {
              act(`edit release ${sp.name}`, (cur) => updateSprint(cur, sp.name, patch));
              setEditingSprint(null);
            }}
            onDelete={() => {
              if (confirmRemoveSprint(sp.name)) setEditingSprint(null);
            }}
          />
        );
      })()}
    </>
  );
}
