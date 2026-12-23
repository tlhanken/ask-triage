## Why

Restore mixed a backup into the current register: the backup's tickets and settings
came in, while the current history and decisions stayed. Ticket ids then meant two
things at once. A backup from a copy that had made its own ticket under the same id was accepted, and
History and decisions pointed at the wrong ticket. A deferral restored from the
backup still came back on the later date the replaced register had recorded,
because Fill out reads the latest one. Undoing the restore from History left the
merged decisions behind.

The restore was also shown before it was saved, so a quick reload could drop it,
and a picker left open during a reload checked the backup against a register that
was no longer current.

Some malformed registers were accepted by every load path, and the file endpoint
accepted any JSON with a tickets array. A bad decision or release then crashed a
screen, or reached the file and was refused by every tab afterwards.

The CSV export called the stored rank `rank`, which does not match the number the
screens and the JSON report show. Declined work was reported in the release it no
longer shows in.

## What changes

- Restore replaces the whole register (tickets, releases, settings, decisions and
  history) with the backup. Nothing of the replaced register is kept but its id
  counters, so no id is reused.
- History cannot undo a restore, so the replaced register is kept as a file first:
  with the file endpoint, beside the register file in the same write; without one,
  as a download. Restoring that file is the way back.
- With the file endpoint, the screen changes only once the write has landed. A
  restore is refused while the register file is being read, while it has a
  conflict, and while this tab has a change not yet written to it.
- Every load path, and the file endpoint, refuse a register whose tickets,
  decisions, releases, settings or history a screen could not read.
- A confirmed overwrite from Save to file keeps the replaced file too.
- A revert refuses a history entry that would put back an unreadable ticket or
  settings.
- Browser storage this version cannot read is set aside before it is overwritten.
- The CSV export has the report's `place` and `rank`. Declined work's place is
  Won't Do.

## Impact

- `src/domain/store.ts`: `restoreBackup`, `checkRestore`, `looksValid`.
- `src/server/localData.ts`: `decideWrite` uses `readStore`; a restore write keeps
  the replaced file.
- `src/ui/App.tsx`, `src/ui/persist.ts`, `src/ui/History.tsx`.
- `src/domain/exporters.ts`, `src/domain/pipeline.ts`.
- No format change.
