# Let a server be opened by its name

## Why

A server opened by a host name was refused: only localhost, IP addresses and the
listen address were answered.

## What Changes

- `ASK_TRIAGE_ALLOWED_HOSTS` lists the names a server is opened by. It applies to
  the pages and to the register endpoint alike.

## Capabilities

### Modified Capabilities

- `ticket-tracking`: which host names are answered.

## Impact

`vite.config.ts`, `server/localData.ts`, `.env.example`, README.
