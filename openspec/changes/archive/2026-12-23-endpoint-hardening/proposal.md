# Harden the file endpoint and exports

## Why

A security review found that the register endpoint answered any host name, so a
page on another site could reach it by DNS rebinding; that the dev server would
serve the register as a file; that a request body had no size limit; that a
`javascript:` address could become a link; and that a spreadsheet would run a CSV
cell as a formula. The build tools also had known vulnerabilities.

## What Changes

- `/__data` answers only localhost, an IP address or the configured host.
- The dev server does not serve the register or its copies.
- A body over 20 MB is refused.
- Only web addresses become links.
- CSV text that starts like a formula is quoted as text.
- Vite 6 and Vitest 4.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: endpoint and export safety.

## Impact

`server/localData.ts`, `vite.config.ts`, `domain/schema.ts`, `exporters.ts`,
`ui/ExternalLinks.tsx`, `package.json`. Opening the app from another machine by a
host name needs that name set as the host; an IP address works as before.
