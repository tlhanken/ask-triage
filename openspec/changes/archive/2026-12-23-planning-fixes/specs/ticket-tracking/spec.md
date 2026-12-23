## ADDED Requirements

### Requirement: A proposal is checked again when applied

Applying a proposal SHALL work it out again against the register and today's date.
If its moves differ, the new proposal SHALL be shown and nothing moved. Work
SHALL NOT be moved into a release that does not exist.

#### Scenario: The register changed since the preview

- WHEN a release in the proposal is removed and Apply is pressed
- THEN nothing moves and the new proposal is shown

### Requirement: Loads are rounded once

The board, auto-optimize and the room line SHALL add effort unrounded and compare
it rounded to two places. A span cut short by the first release SHALL spend the
whole estimate, evenly, in the releases it has.

#### Scenario: Fractions near capacity

- WHEN work is proposed for releases it would fill just past capacity
- THEN it is not placed there

#### Scenario: Too long for the board

- WHEN a three-sprint ticket is placed in the earliest release
- THEN that release's load includes all three FTE-sprints

### Requirement: The ranking has no gaps

Closing or deleting ranked work SHALL renumber the open ranked work from 1 in the
same History entry, without counting as work on those tickets. Putting a ticket
where it already is SHALL change nothing.

#### Scenario: Ranked work is closed

- WHEN the second of three ranked tickets is declined
- THEN the others are ranked 1 and 2

### Requirement: The editor moves like the board

Closing as already complete from the editor SHALL default to the release the
ticket is in now. Moving into a frozen release there SHALL show the same notice
as the board.

#### Scenario: Move, then close

- WHEN a ticket's release is changed in the editor and it is then closed
- THEN it is closed in the new release

### Requirement: A revert restores the revisit date

When a revert undoes a later deferral or block of work that stays set aside, the
earlier one SHALL be logged again so its revisit date applies. Summaries SHALL
NOT count it as another decision.

#### Scenario: Undoing a second deferral

- WHEN a ticket is deferred twice and the second is reverted
- THEN it comes back on the first revisit date

### Requirement: Only a portal link names a ticket

A ticket SHALL be named by a CUST key only when its own link is an Atlassian
portal or issue link ending in that key. Other links SHALL be stored as typed.

#### Scenario: Another site

- WHEN the link is another site's page ending in a CUST key
- THEN it is kept whole and the ticket still needs a CUST ticket
