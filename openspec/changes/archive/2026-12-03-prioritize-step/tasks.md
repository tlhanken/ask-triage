## 1. Domain

- [x] 1.1 `rank` on Ticket (background); `STORE_VERSION` 6; seed, fixtures, CSV
- [x] 1.2 `domain/prioritize.ts`: `rankedQueue`, `rankTicket`, `unrankTicket`, `roomFor`
- [x] 1.3 `pipeline.ts`: `prioritizeQueue` with rough sorts; Schedule = ranked; header count
- [x] 1.4 `optimize.ts`: candidates are ranked work, in rank order
- [x] 1.5 Tests: `prioritize.test.ts`; optimize, pipeline, assess, decisions, history

## 2. Interface

- [x] 2.1 `ui/Prioritize.tsx`: ranked list (drag, arrows, unrank), room line, unranked
      list with rough sort, rank / defer / already complete, keys
- [x] 2.2 Plan: four steps; App: rank and unrank through `act`; header
- [x] 2.3 Schedule: Ready column and auto-optimize wording
- [x] 2.4 Interface tests

## 3. Finish

- [x] 3.1 README and ARCHITECTURE.md
- [x] 3.2 typecheck, lint, test, build, `openspec validate prioritize-step --strict`
- [x] 3.3 Convert the live register v5 → v6, after a backup
- [x] 3.4 Archive
