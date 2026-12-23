## MODIFIED Requirements

### Requirement: One planning workflow

The application SHALL offer one Plan page with four steps, in order: Fill out,
Prioritize, Schedule and Check. Fill out, Schedule and Check SHALL each be a
queue that empties as its work is done. Prioritize SHALL hold unranked work until
it is ranked or set aside. The Plan page SHALL replace the separate triage, review
and release-board screens. The header SHALL count what each step holds.

#### Scenario: Five tabs

- WHEN the application is opened
- THEN the tabs are Plan, Projects, Register, Decisions and History
- AND Plan opens on the Fill out step

#### Scenario: Four steps

- WHEN the Plan page is open
- THEN its steps are 1 Fill out, 2 Prioritize, 3 Schedule and 4 Check, in that order

#### Scenario: The header counts the pipeline

- WHEN the application is open on any tab
- THEN the header states how many tickets are to fill out, to rank, to schedule and
  to check, and how many would still benefit from more detail

#### Scenario: Stepping changes nothing

- WHEN a ticket is stepped past in Fill out, Prioritize or Check
- THEN nothing about it is modified
- AND only an explicit key or button writes

#### Scenario: Shortcuts do not collide

- WHEN the Plan page is open
- THEN j and k step through the current queue in every step
- AND the decision keys (decline, defer, block, take on) work only in Fill out
- AND the ranking keys work only in Prioritize

### Requirement: Fill out

The Fill out step SHALL hold every open ticket that is not ready to schedule,
and every deferred or blocked ticket whose revisit day has come, ahead of the
rest. Each ticket's missing required fields SHALL be editable on its card.
Completing them SHALL accept the ticket and move it to Prioritize. A ticket SHALL
also be closable from its card as already complete, with no reason or revisit
day to give.

#### Scenario: Editing in place

- WHEN a ticket in Fill out is missing its estimate
- THEN the estimate can be entered on the card itself
- AND once every required field is set the ticket leaves Fill out for Prioritize
- AND an accept is recorded in the decision log

#### Scenario: Deciding not to schedule

- WHEN a ticket in Fill out is declined, deferred or blocked
- THEN the decision is recorded with its reason
- AND a deferral or a block is given a weekly revisit day

#### Scenario: Returned work leads

- WHEN deferred or blocked work has come back on its revisit day
- THEN it is shown ahead of tickets that are merely incomplete
- AND it can be taken on, deferred again, declined or blocked again

#### Scenario: Undoing a decision

- WHEN a decision made in Fill out needs undoing
- THEN it is reverted from History, like any other change
- AND there is no separate undo key

#### Scenario: Already complete

- WHEN a ticket in Fill out is marked already complete
- THEN it closes as done with today's date, at once, with no prompt
- AND it keeps no release
- AND a done decision is recorded with the reason "already complete"
- AND it leaves Fill out

### Requirement: A ticket that becomes ready is accepted

Whenever an edit answers a ticket's last missing required field, from any screen,
an accept SHALL be recorded in the decision log and the ticket SHALL move to
Prioritize, or to Schedule if it was already ranked.

#### Scenario: Ready from the project table

- WHEN the last required field of a ticket is its due date, and it is set in the
  project table
- THEN an accept is recorded and the ticket is ready to schedule

### Requirement: Auto-optimize proposes, never imposes

Auto-optimize SHALL produce a proposal for assigning releases, SHALL show the
proposal before anything changes, and SHALL apply it only on explicit
confirmation. It SHALL place only tickets that are ready to schedule and ranked,
SHALL NOT move a ticket that already has a release, SHALL NOT propose work that
would take any release it spans over capacity, SHALL NOT propose a span that
includes a release that has shipped, and SHALL place work in rank order.

#### Scenario: Preview before applying

- WHEN auto-optimize is requested
- THEN the proposed moves are shown with a reason for each
- AND no ticket has changed release yet

#### Scenario: Apply

- WHEN the proposal is applied
- THEN every proposed ticket is assigned to its proposed release and committed
- AND the whole batch is one revertible action

#### Scenario: Discard

- WHEN the proposal is discarded
- THEN no ticket has changed release

#### Scenario: Manual arrangements survive

- WHEN a ticket is already assigned to a release
- THEN auto-optimize does not move it

#### Scenario: The whole estimate has to fit

- WHEN a ticket's span would take any release it covers over capacity
- THEN the ticket is not proposed to ship there
- AND it is proposed for the earliest release whose whole span has room

#### Scenario: Nothing is soaked up silently

- WHEN no eligible release can absorb a ticket
- THEN it is left unplaced
- AND the count of unplaced tickets is stated

#### Scenario: Work too large for any release

- WHEN a ticket's estimate is longer than the run of unshipped releases
- THEN it is reported as too large to place
- AND it is not silently dropped from the report

#### Scenario: Only ready work is placed

- WHEN a ticket is not ready to schedule
- THEN auto-optimize does not propose it

#### Scenario: Only ranked work is placed

- WHEN a ready ticket has not been ranked in Prioritize
- THEN auto-optimize does not propose it
- AND when nothing ranked is waiting, the proposal says so

#### Scenario: The ranking decides who gets room first

- WHEN two ranked tickets compete for the last room in a release
- THEN the one ranked higher is placed there

## ADDED Requirements

### Requirement: Prioritize holds ready work in a rough sort

The Prioritize step SHALL hold every ready, open, unscheduled ticket. Unranked
tickets SHALL be listed in a rough order the user chooses: largest estimate first
by default, or by priority, draft score or due date. They SHALL stay in the step
until ranked or set aside.

#### Scenario: Biggest efforts first

- WHEN unranked work is shown with the default sort
- THEN the ticket with the largest estimate is listed first

#### Scenario: Unranked work stays

- WHEN unranked work is neither ranked nor set aside
- THEN it stays in Prioritize, however long it waits

#### Scenario: Setting aside from Prioritize

- WHEN an unranked ticket is deferred or marked already complete in Prioritize
- THEN the decision is recorded as in Fill out, and the ticket leaves Prioritize

### Requirement: Prioritize ranks ready work by hand

Ranked tickets SHALL be listed in one order, most important first, set by
dragging, by buttons, or by keys. Only ranked tickets SHALL be offered on the
Schedule board. Each ranking change SHALL be one revertible action.

#### Scenario: Ranking by dragging

- WHEN an unranked ticket is dragged onto a place in the ranking
- THEN it is ranked at that place, and the tickets below it move down one
- AND it is offered on the Schedule board in that order

#### Scenario: Reordering

- WHEN a ranked ticket is dragged to a new place, or moved up or down
- THEN the ranking reflects the new order with no gaps
- AND an unchanged position records nothing

#### Scenario: Without a pointer

- WHEN a ticket is highlighted in Prioritize
- THEN keys rank it, move it to the top, up or down, or unrank it

#### Scenario: Unranking

- WHEN a ranked ticket is unranked
- THEN it returns to the unranked list and leaves the Schedule board

#### Scenario: A scheduled ticket keeps its place

- WHEN a ranked ticket is placed in a release and later sent back
- THEN it returns to the ranking at the place it had among the work still ranked

### Requirement: Prioritize shows where room runs out

Prioritize SHALL state how much work the ranking asks for and how much room the
releases that can still take scope have free, in units. When the ranking asks for
more than that room, a line SHALL mark the first ranked ticket that would not fit.

#### Scenario: The line

- WHEN the ranked work asks for more units than the open releases have free
- THEN a line is shown above the first ranked ticket that would not fit

#### Scenario: Everything fits

- WHEN the ranked work fits in the free room
- THEN no line is shown

#### Scenario: Only open releases count

- WHEN every release has shipped or frozen
- THEN no room is counted
