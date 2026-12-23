# Already complete stays in its release; pasted links are cleaned

## Why

Two bugs found in review:

- Marking a ticket already complete on a release card took it out of that
  release, though the release is where its effort went.
- Pasting a CUST link copied from an Outlook notification stored the Safe Links
  wrapper around it. The ticket showed the raw URL and kept its TKT name.

## What Changes

- **Already complete keeps the release.** On a release card, in the editor, in
  Fill out or Prioritize, the ticket closes as done where it is: in a release it
  stays there, listed as done, and its effort counts. In no release it goes to
  Complete, no release, as before. Dropping a card on that column still takes it
  out of its release, as the column's name says. The decision summary now reads
  "already complete in v0.24".
- **Links are cleaned when stored.** `cleanLink` unwraps Outlook Safe Links and
  cuts a Revel link at its CUST key, on create and on every edit. Labels go
  through it too, so a link stored before this change is still named by its key.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: already complete in a release; clean external links.

## Impact

`domain/decisions.ts` (`markAlreadyComplete`), `schema.ts` (`cleanLink`,
`externalLabel`, `ticketLabel`), `store.ts` (`patchTicket`, `createTicket`),
`exporters.ts`; `ui/App.tsx`, `Plan.tsx`, `Schedule.tsx`. Tests beside each. No data
format change.
