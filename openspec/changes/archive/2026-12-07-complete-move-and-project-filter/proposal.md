# Already complete from anywhere, release moves in the editor, project filter

## Why

- Work found to be finished could only be closed as already complete from Fill
  out and Prioritize. Once ranked or scheduled there was no way, short of
  reverting history.
- The ticket editor showed the release read-only, so moving a ticket meant
  closing it and going to the board. Saving it also wrote back the release it
  opened with, which would undo a move made since.
- Plan filtered by type only. Working one project's asks through Fill out,
  Prioritize and Schedule meant scanning past everything else.

## What Changes

- **Already complete** is offered on every Schedule card and in the editor, as
  well as Fill out and Prioritize. The Complete, no release column is always
  shown, and dropping a card on it closes it so. Work closed out of a release
  leaves it, and the decision summary says it was planned there, not shipped.
- **The editor** shows where a ticket is and, for planned work, moves it between
  releases at once. Saving writes only the fields a person edits.
- **A project filter** beside the type filter on steps 1 to 3: one project,
  every project, or no project, with counts.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: closing as already complete, moving in the editor, the
  project filter.

## Impact

`domain/decisions.ts` (`markAlreadyComplete`), `schema.ts` (`editableFields`),
`pipeline.ts` (`PlanFilter`, `projectMatches`, `countByProject`, `facets`),
`exporters.ts` (the Done line); `App.tsx`, Plan, Prioritize, Schedule,
TicketForm, styles. Tests beside each. No stored-format change.
