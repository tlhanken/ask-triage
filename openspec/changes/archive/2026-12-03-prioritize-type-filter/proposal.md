# Filter Prioritize by type

## Why

Ranking goes faster when like is compared with like: drivers against drivers,
front-end against front-end. With many open tickets in one list, that is hard to do.

## What Changes

- Prioritize gets a type filter (all, Front-end, Back-end, Driver, Server), with
  several types at once and a count for each. It narrows both lists.
- The ranking stays one order across every type. Rank numbers are the true place
  in it, and ▲/▼, `[`/`]` and drag move past the next *shown* ticket, so hidden
  tickets keep their order.
- The room line still counts every type, since all types share release capacity.
- `j`/`k` step through only what is shown.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: Prioritize gains a type filter.

## Impact

`domain/pipeline.ts` (`prioritizeView`), `ui/Prioritize.tsx`, `ui/Plan.tsx`;
tests beside each. No data change.
