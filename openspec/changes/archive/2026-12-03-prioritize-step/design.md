# Design: prioritize-step

## Rank is stored, and why

A hand ranking cannot be derived from anything else, so it is stored: `rank`, a
background field (set by ranking, never typed into the editor). 1 is most
important; null is not ranked.

Ranks are kept as 1..n over every open ranked ticket, including scheduled ones.
So work placed in a release keeps its rank, and if it is sent back it returns to
its place among the work still waiting, rather than to the bottom. Positions on
screen count only the visible list (ranked work not yet scheduled); `rankTicket`
maps a screen position to a place in the full order.

Renumbering writes only ranks that change. A move to the same place returns the
store unchanged, so History records nothing for it.

## What decides membership

    Prioritize  ready, New, no release, rank null
    Schedule    ready, New, no release, rank set     (rankedQueue)

A ticket that stops being ready (an estimate cleared) falls back to Fill out and
keeps its rank; once ready again it returns to Schedule in its place. Deferring or
blocking clears the release but not the rank, so taken-on work also returns to its
place.

## The room line

`roomFor` sums the free units in releases that are neither shipped nor frozen, and
walks the ranking adding each ticket's estimate (one unit per sprint it spans).
The line falls at the first ticket that pushes the total past the free units. It
ignores which releases those units are in, so it is a guide to where to stop, not
a schedule; auto-optimize does the real placement and may fit a little more or
less.

## Auto-optimize

Candidates are now the ranked queue, in rank order. The old order (dated first,
then by due date, then by draft score) is gone: the ranking is the human
decision, and the due-date preference still applies per ticket when choosing
which release to ship in.

## Conversion of the live register

The register is real, so v5 is converted once rather than refused. A script
reads `data/register.json`, adds `rank: null` to every ticket and to every
ticket snapshot in history, sets `version: 6`, checks it round-trips through the
v6 `readStore`, and writes it back after a byte-for-byte backup of the v5 file.
No conversion code is added to the app; ARCHITECTURE's "no migrations yet" rule
stands.
