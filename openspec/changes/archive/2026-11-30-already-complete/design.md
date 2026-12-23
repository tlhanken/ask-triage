# Design: already-complete

## Reusing Done

"Already complete" records the existing `Done` decision through
`recordDecision`, with the reason "already complete". `applyToTicket` already
closes a ticket as Done with today's date and leaves its release alone, so a
ticket with no release stays without one. No new decision, state or field.

It is offered on every Fill out card, including returned work: finding out a
deferred ticket was finished meanwhile is the same answer.

## The column is derived

"Complete, no release" is `state === "Done" && sprint === null`. That is
exactly the work that closed without shipping in a release: close-out's Done
keeps the ticket's release, so shipped work never appears here. Nothing is
stored to mark it, per the field discipline.

It sits after the releases because it is history, not plan. It is not a drop
target: moving a closed ticket is refused by `moveTicketToSprint`, and offering
a target that does nothing would mislead. Reopening is a revert from History,
as for any decision.

## The link

A plain anchor with `target="_blank"`, its label from `externalLabel`. It stops
the click from reaching the card and is not draggable, so following it never
opens the editor or starts a drag.
