# Cross-functional sort

## Why

An ask that several projects need pays off once for all of them, and is easy to
miss when work is sorted by size or priority alone. Ranking wants a quick way to
see the asks with the widest reach.

## What Changes

- Prioritize's rough sort gains **cross-functional**: most distinct projects first,
  ties by priority then draft score.
- The Register's **Projects** column becomes sortable, widest first.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: a reach sort in Prioritize and the Register.

## Impact

`domain/pipeline.ts` (`projectReach`, the `reach` rough sort), `ui/Register.tsx`.
Tests beside each. No stored-format change.
