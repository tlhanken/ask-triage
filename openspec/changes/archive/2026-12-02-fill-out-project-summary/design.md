# Design: fill-out-project-summary

## What the card offers

The fields shown are fixed when the card opens, from what was missing then. So
picking a first project does not remove the picker before a second can be added,
and a summary does not vanish while it is being written. The section is keyed by
ticket, so the next card starts fresh.

The summary writes when the field is left, not on each keystroke, because the
card records every write in History. Project picks write at once, one entry each.

Both go through `editTicket`, like the required fields. Neither is in
`REQUIRED_FIELDS`, so neither can accept a ticket or hold one back.

## No project is a view

`unassignedTickets` is the open tickets with an empty project list, sorted as a
project's are. The Projects page selects it with a symbol rather than a name, so
no project in the list can collide with it, and it is never offered by the
picker. It has no rename or remove, because there is nothing to rename.
