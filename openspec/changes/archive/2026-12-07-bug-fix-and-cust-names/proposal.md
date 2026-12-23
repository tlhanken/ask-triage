# Bug fix priority, and naming tickets by their Revel key

## Why

A broken thing already in use beats any new ask, but the top priority was
Critical, shared with important new work. And every ticket was shown as TKT-##,
the app's own id, even when it had a Revel key: TKT-92 is CUST-9001, which reads
as a coincidence or a typo. A TKT name should instead mean something: no Revel
ticket exists yet, so one needs filing.

## What Changes

- **Bug fix** priority, above Critical. It sorts first, is urgent like Critical
  (UNPLANNED when unscheduled, highlighted, counted as urgent on Projects), and has
  its own draft-score weight: 150 by default, editable in Settings.
- **Tickets are named by their CUST key** wherever they have one, on every screen
  and in new History entries and decisions. Tickets without one keep TKT-##.
- Register: the first column is the ticket's name, and a **"needs a CUST ticket"**
  filter lists the open asks still to file.
- Prioritize's rough sort now **defaults to priority** (biggest first within each),
  so bug fixes and critical work lead; "biggest first" is still one click away.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: a fourth priority; tickets named by Revel key.

## Impact

`domain/schema.ts` (`PRIORITIES`, `isUrgent`, `ticketLabel`, `needsCustTicket`,
the `bugFix` weight), `assess.ts`, `settings.ts`, `optimize.ts`, `decisions.ts`;
`App.tsx` History labels; Plan, Prioritize, Schedule, Projects, Register,
TicketForm. Tests beside each.

Data: settings gain `weights.bugFix`, so `STORE_VERSION` goes 6 → 7. The live
register is converted once: `version: 7` and `bugFix: 150` in settings, including
the settings copies held in History so a revert never restores settings without
it. Tickets are untouched; the id stays every ticket's identity. Existing History
and decision text keeps its old wording; only new entries use CUST names.
