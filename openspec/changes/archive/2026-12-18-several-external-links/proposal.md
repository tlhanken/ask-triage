# Several external links on one ticket

## Why

Several external tickets are sometimes filed for one issue. The extra ones could
only be noted in the ticket's notes, so nothing on screen said they were one
issue, or linked to them.

## What Changes

- The external link field holds **several links, one per line**, its own first.
  The ticket is named by the first (CUST-9003); every card, Register row and detail
  shows them all, each linking to its own ticket.
- Each link is cleaned as before (Safe Links unwrapped, Revel links cut at the
  key); repeats are dropped, and links pasted on one line are split.
- The Outlook import counts a key as tracked when any of a ticket's links ends in
  it, or its notes name it exactly (`CUST-9003` no longer matches `CUST-90030`).

## Capabilities

### Modified Capabilities

- `ticket-tracking`: several external links per ticket.

## Impact

`domain/schema.ts` (`cleanLink`, `externalLinks`, labels), `exporters.ts`; new
`ui/ExternalLinks.tsx`, used by `Plan`, `Prioritize`, `Register`, `Schedule`;
`TicketForm` takes a multi-line field. The scan's import script. No data format
change: the field stays one string, so nothing needs converting.
