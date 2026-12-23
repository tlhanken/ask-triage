# A Prioritize step between Fill out and Schedule

## Why

Filled-out work goes straight to Schedule, where the Ready column is sorted by
priority and draft score and auto-optimize places it by due date. Nobody decides
what matters most. On a long register, that order is the
real decision, and it is made by a formula rather than a person.

## What Changes

- **New step 2, Prioritize.** Plan becomes 1 Fill out → 2 Prioritize → 3 Schedule
  → 4 Check.
- Unranked filled-out work comes in a rough sort: biggest estimate first by
  default, or by priority, draft score or due date. It stays until ranked or set
  aside, so the backlog stays visible.
- Ranking is by hand: drag into place, move up or down, rank to the top or the end,
  unrank. Keys do the same without a pointer. Each change is one History entry.
- A line marks where room in the open releases runs out, with the units the ranking
  asks for and the units free, so the top of the ranking is what to schedule.
- Defer and "already complete" are offered on unranked work.
- **Schedule** offers only ranked work, in rank order. **Auto-optimize** places
  only ranked work, in rank order, instead of by due date then score.
- The header counts "to rank".

## Capabilities

### Modified Capabilities

- `ticket-tracking`: the planning workflow gains a step; Fill out hands off to
  Prioritize; auto-optimize places ranked work in rank order.

## Impact

Code: new `domain/prioritize.ts` and `ui/Prioritize.tsx`; `pipeline.ts`
(`prioritizeQueue`, header count); `optimize.ts` (candidates); `Plan.tsx`,
`App.tsx`, `Schedule.tsx`; the CSV export. Tests beside each.

Data: a new background field, `rank`, on every ticket. `STORE_VERSION` goes from
5 to 6. The live register is real, so it is converted by a one-off script rather
than refused: every ticket gets `rank: null`, history entries' ticket snapshots
too, so a revert never restores a ticket without the field. Nothing else changes.
The v5 file is backed up first.
