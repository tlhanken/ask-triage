# Safe restore, and the report's places

## Why

History offered "Reset to demo data", one click from replacing the real register.
"Load from file", with the server running, only re-read the register file, so it
looked like it did nothing; there was no way to restore a downloaded backup. And
the JSON report's `rank` was the stored rank, which also counts scheduled work:
a ticket shown 1st in the app could read 3 in the file.

## What Changes

- Reset to demo data is gone, from the UI and the domain.
- History's "Restore a backup" opens a picker (a plain file input where the
  browser has no open picker), refuses anything but a Full backup, asks first,
  and restores its tickets, releases and settings as one revertible History
  entry. History is kept; the backup's missing decisions join the log, so a
  deferred ticket keeps its revisit day; ids are never reused. It refuses an
  empty backup, one from a different register, and a restore while the file is
  being read or in conflict. Loading now rejects duplicate or out-of-range ticket
  ids and a non-text due date.
- The JSON report gives each ticket `place` (a release, Ready to schedule, To
  rank, Fill out, or its state) and `rank`, its number there as the app shows
  it, or null where that place has no order. The stored rank is left out.
- History's backup download is dated, like Export's.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: restore from a backup; no reset; report places.

## Impact

`domain/store.ts` (`restoreBackup` replaces `resetToSeed`), `domain/pipeline.ts`
(`releaseColumn`, `places`), `domain/exporters.ts`; `ui/App.tsx`, `History.tsx`,
`Schedule.tsx`, `persist.ts`. Tests beside each; README. No data format change.