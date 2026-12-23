# Close work that was already complete, and link out from the board

## Why

A register built from an existing backlog brings in tickets that were finished before they arrived. Fill out can
only decline, defer or block them, so finished work has to be filled out and
scheduled to be closed, or declined, which records it as "won't do" when it
was done. Once closed, nothing on the board shows it happened.

The Schedule board also shows no external ticket, so checking the partner's
ticket for a card means opening the editor first.

## What Changes

- Fill out offers **already complete** (key `c`). It closes the ticket as Done
  at once, with no reason or revisit to give, and records a Done decision.
- Schedule shows a **Complete, no release** column after the releases: every
  ticket that is Done without having shipped in a release, newest first. It is
  read-only and not a drop target, and it is absent when empty.
- Every card on Schedule shows its external ticket as a link that opens in a
  new tab.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: Fill out gains a decision; Schedule gains a column and a
  link on each card.

## Impact

Code: `completeWithoutRelease` in `domain/pipeline.ts`; the button and key in
`ui/Plan.tsx`; the column and link in `ui/Schedule.tsx`. Tests beside each.

Data: none. Done is an existing decision and state; the stored version is
unchanged.
