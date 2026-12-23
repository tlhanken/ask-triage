# Measure effort in FTE-sprints

## Why

Estimates were whole sprints and capacity was "units", one per ticket per release
it spanned. A half-sprint fix cost as much capacity as a full sprint, and there
was no way to say "two days" or "a sprint and a half". Effort needs a real unit.

## What Changes

- **Unit: the FTE-sprint**, one person for one sprint. Estimates are any number
  above zero (0.5, 1, 2.5). Capacity per release is in FTE-sprints too, and may be
  a fraction; it is roughly the people on the release.
- **Load is effort.** A ticket spends its estimate evenly across the releases it
  spans, so two 0.5 tickets fill a release of capacity 1.
- **Span rounds up.** One person is assumed, so 2.5 FTE-sprints takes three
  releases of calendar time, at 0.83 in each.
- **Auto-optimize** packs by effort; work needing more per release than capacity
  is reported as too big. The room line in Prioritize sums effort.
- The small-work score bonus applies in full up to 1 FTE-sprint, half up to 2.
- Every label says "FTE-sprints"; sums are kept to two decimal places, so
  fractions compare exactly against capacity.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: estimates, capacity, spans and the room line move to
  FTE-sprints.

## Impact

`domain/schema.ts` (`isEstimate`, `roundUnits`, `formatUnits`, labels),
`domain/releases.ts` (`spanLength`, `costPerRelease`, load), `optimize.ts`,
`prioritize.ts`, `assess.ts`, `settings.ts` (a "positive" rule), `pipeline.ts`;
the estimate field and board labels; tests beside each.

Data: none. The stored estimate was already a number, and a whole number means
what it did: N FTE-sprints spans N releases at 1 each, exactly the old cost, so
whole estimates plan identically. No
`STORE_VERSION` bump.
