# One type filter for Fill out, Prioritize and Schedule

## Why

Vetting is quicker type by type: all the drivers, then all the front-end. Only
Prioritize could filter, so Fill out (where most of the vetting happens) still
mixed every type together.

## What Changes

- The type filter moves up to the Plan page and applies to steps 1 to 3. It is
  one choice, kept as you move between steps. Check stays unfiltered.
- Fill out also offers "no type", for tickets whose type has not been set yet.
- Fill out's "n of m" and j / k follow the filtered queue, and it says how many
  tickets the filter hides, including when the chosen type has none left.
- Schedule narrows only the ready column; releases show everything, as all
  types share their capacity.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: Fill out and Schedule gain the type filter.

## Impact

`domain/pipeline.ts` (`TypeChoice`, `typeMatches`, `countByType`), `ui/Plan.tsx`
(`TypeFilter`), `ui/Prioritize.tsx`, `ui/Schedule.tsx`; tests beside each. No data
change.
