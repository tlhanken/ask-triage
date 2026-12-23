# Close as already complete in a chosen release

## Why

A deferred ticket can turn out to have been finished in an earlier release.
There was no way to record that: a deferred ticket offers no release in the
editor, and "already complete" closed it where it was, which was no release. It
belongs on the column of the release it was finished in, counted against its
capacity.

## What Changes

- The ticket editor, opened from anywhere including the Register, offers
  **already complete in [release]**: the ticket's own release by default, or none,
  or any other. Pressing it closes the ticket done in that release at once.
- One domain path: `markAlreadyComplete` takes the release to close in (`undefined`
  where it is, a name, or `null` for none), replacing the `outOfRelease` flag. The
  Complete, no release drop passes `null`. An unknown release changes nothing.
- The decision records the release it closed in; History reads
  "already complete CUST-9007 in v0.24".

## Capabilities

### Modified Capabilities

- `ticket-tracking`: already complete in a chosen release.

## Impact

`domain/decisions.ts`; `ui/TicketForm.tsx`, `App.tsx`, `Plan.tsx`, `Schedule.tsx`,
`styles.css`. Tests beside each. No data format change.
