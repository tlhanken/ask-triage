## MODIFIED Requirements

### Requirement: Fill out

The Fill out step SHALL hold every open ticket that is not ready to schedule,
and every deferred or blocked ticket whose revisit day has come, ahead of the
rest. Each ticket's missing required fields SHALL be editable on its card.
Completing them SHALL accept the ticket and move it to Schedule. A ticket SHALL
also be closable from its card as already complete, with no reason or revisit
day to give.

#### Scenario: Editing in place

- WHEN a ticket in Fill out is missing its estimate
- THEN the estimate can be entered on the card itself
- AND once every required field is set the ticket leaves Fill out for Schedule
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

## ADDED Requirements

### Requirement: Complete work with no release is shown

The Schedule board SHALL show, after the releases, every ticket that is done
without having shipped in a release, newest first. That column SHALL be
read-only, and SHALL NOT be shown when it is empty.

#### Scenario: Marked already complete

- WHEN a ticket is marked already complete
- THEN it appears in the Complete, no release column on Schedule

#### Scenario: Shipped work stays out

- WHEN a ticket is marked done at release close-out
- THEN it does not appear in the Complete, no release column

#### Scenario: Nothing complete

- WHEN no ticket is done without a release
- THEN the column is not shown

### Requirement: Cards link to their external ticket

Every ticket card on the Schedule board that has an external link SHALL show it,
labelled as the External ticket link requirement derives, opening in a new tab.
Following it SHALL NOT open the editor or start a drag.

#### Scenario: Following the link

- WHEN a card's external ticket link is clicked
- THEN the external ticket opens in a new tab
- AND the ticket editor does not open
