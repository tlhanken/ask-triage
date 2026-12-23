# Export from the header

## Why

The CSV and JSON downloads sat on the Decisions tab, though they hold every
ticket, not the decisions. Nothing said which file was a backup: the JSON there
cannot be loaded back, and the one that can was on History as "Download JSON".

## What Changes

- One Export menu in the header, on every tab: decision summary (.md), tickets
  by project (.md), all tickets (.csv), a readable report (.json) and the full
  backup (.json). Each item says what it holds and whether it loads back.
- Decisions keeps copy and print; its download buttons go.
- History's "Download JSON" is named "Download backup".
- The JSON report names each ticket (`key`: CUST-9006 or TKT-90) and says at its
  top that it is a report, not a backup.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: exports from the header.

## Impact

`domain/exporters.ts`; `ui/ExportMenu.tsx` (new), `App.tsx`, `Decisions.tsx`,
`History.tsx`, `styles.css`. Tests beside each; README. No data format change.