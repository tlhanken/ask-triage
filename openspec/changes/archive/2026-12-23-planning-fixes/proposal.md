# Planning fixes from review

## Why

A review of the branch found ways the plan could be wrong without saying so: a
proposal applied after the register had changed, fractions that added up
differently on different screens, a span that lost effort off the front of the
board, gaps in the ranking, and a revisit date that a revert did not restore.

## What Changes

- Apply works out the proposal again. If it differs, the new one is shown and
  nothing moves. Work never moves into a release that does not exist.
- Loads are added up unrounded and rounded once, the same way everywhere.
- A span cut short by the first release spends the whole estimate in the releases
  it has.
- Closing or deleting ranked work renumbers the ranking. Dropping work where it
  already is changes nothing.
- The editor closes in the release the ticket was just moved to, and reports a
  move into a frozen release.
- A revert that undoes a later deferral logs the earlier one again, so its date
  applies. The summary and the Decisions tab do not count it twice.
- Only a portal or issue link ending in a CUST key names a ticket.
- Today's date is read on every draw, not only when the register changes.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: plan accuracy.

## Impact

`domain/releases.ts`, `optimize.ts`, `prioritize.ts`, `store.ts`, `decisions.ts`,
`history.ts`, `schema.ts`, `exporters.ts`; `ui/Schedule.tsx`, `TicketForm.tsx`,
`Plan.tsx`, `App.tsx`, `Decisions.tsx`. A decision may carry `restated`; older
registers load unchanged, so no format change.
