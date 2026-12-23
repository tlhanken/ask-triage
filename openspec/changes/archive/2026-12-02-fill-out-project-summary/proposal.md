# Project and summary in Fill out, and a No project section

## Why

Fill out lists "No project" and "No summary" as details that would still help,
but setting either means leaving the card for the full editor. Tickets
imported in bulk often lack both, so every card takes a detour.

Tickets on no project appear in no project view. The Projects page has no way to
find them; they are reachable only by searching the Register.

## What Changes

- The Fill out card shows a project picker when the ticket had no project, and a
  summary field when it had no summary. Both sit under "Would still help" and
  neither holds a ticket back. Each write is recorded in History.
- The project picker is one shared control, used by the editor and the card.
- The Projects page lists a **No project** entry above the projects, with its open
  and critical counts. Selecting it shows the open tickets on no project, in the
  same table as a project. It is a view, not a project: it is not in the list, so it
  cannot be attached, renamed or removed.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: Fill out gains the two fields; the Projects page gains the
  No project section.

## Impact

Code: `unassignedTickets` in `domain/store.ts`; `ProjectPicker` and
`SummaryField` in `ui/fields.tsx`; `ui/Plan.tsx`, `ui/Projects.tsx`,
`ui/TicketForm.tsx`. Tests beside each.

Data: none. The stored version is unchanged.
