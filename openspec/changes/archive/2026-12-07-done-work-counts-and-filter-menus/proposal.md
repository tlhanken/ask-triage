# Done work counts toward its release; filters as compact menus

## Why

- A release that had shipped finished work showed no load on its column. The
  people were spent on it, so a release's load must count work done there, not
  only work still open.
- The Plan filters were a row of type chips plus a native project select. The
  chips took a full row, and the select ignored the dark theme.

## What Changes

- **Load counts done work**: open and done tickets spend their estimate across
  their span. Declined work still counts nothing. Check's over-capacity, the
  room line and auto-optimize follow, since they all read the same load.
- **Filters are two compact menus** (Type, Project) in the step bar. Each shows the
  current choice ("all types", "Driver +1"), opens a short list with counts, and
  Project's list is searchable once it is long. One reset clears both.
- **Dark native controls**: `color-scheme: dark`, so any remaining select,
  checkbox or scrollbar follows the theme.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: done work counts as load; filter menus.

## Impact

`domain/releases.ts` (`loadUnits`); `ui/FilterMenu.tsx` (new), `Plan.tsx`,
`styles.css`. Tests beside each. No data change.
