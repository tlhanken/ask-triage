# Release capacity per release, default 3, and shipped work kept on its release

## Why

- The default of 8 FTE-sprints per release was too high for a small team.
- Releases do not all have the same people. One number for every release made a
  short-staffed release look roomy, and a well-staffed one look full.
- When a release shipped and close-out marked its work done, that work vanished
  from the board. The release column showed only open work, so there was no way
  to see afterwards what a release had delivered.

## What Changes

- The **default capacity** is 3 FTE-sprints per release (Settings, as before).
- **Each release can set its own capacity** in its editor (click its name on
  Schedule). Blank means the default, so changing the default still reaches it.
  Used by the board, Check, Prioritize's room line and auto-optimize.
- **Done work stays on its release's column**, read-only, after the open work,
  with a count, and does not count as load.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: per-release capacity; shipped work kept on its release.

## Impact

`domain/schema.ts` (`Sprint.capacity`, default 3), `releases.ts` (`capacityOf`),
`optimize.ts`, `pipeline.ts`, `store.ts`; `SprintForm`, `Schedule`, `App`. Tests
beside each.

Data: releases gain `capacity`, so `STORE_VERSION` goes 7 → 8. The live register
is converted once: `capacity: null` on every release, in settings and in History's
settings copies, then the default set to 3 as an ordinary recorded "edit
settings", so it can be reverted from History.
