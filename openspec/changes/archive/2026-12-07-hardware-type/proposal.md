# Hardware type

## Why

Some asks are physical hardware work: boards, wiring, fixtures. None of Front-end,
Back-end, Driver or Server fits them, so they were left untyped or forced into
the wrong one, which would miscount them once per-team capacity arrives.

## What Changes

- **Hardware** joins the ticket types. It is offered wherever a type is chosen or
  filtered: the ticket form, Fill out, the type filter on steps 1 to 3, and the
  Register.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: a fifth ticket type.

## Impact

`domain/schema.ts` (`CATEGORIES`), the Fill out hint in `assess.ts`; every screen
reads the list, so none changes. No stored-format change: type values are not
checked on load, and adding one reinterprets no existing data.
