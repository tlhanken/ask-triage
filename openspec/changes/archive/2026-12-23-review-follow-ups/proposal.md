# Follow-ups from the second review

## Why

Deferring a ticket again on its revisit day changed no ticket, so History did not
record it and it could not be undone. A tab left open overnight kept yesterday's
date in the header. A proposal could gain a warning between being shown and applied.

## What Changes

- History records a change that only adds to the decision log.
- The header follows the date.
- Apply shows the proposal again when a reason or warning in it has changed.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: History, dates and proposals.

## Impact

`domain/history.ts`, `optimize.ts`, `releases.ts`, `store.ts`, `ui/App.tsx`.
History entries gain an optional field; the stored format does not change.
