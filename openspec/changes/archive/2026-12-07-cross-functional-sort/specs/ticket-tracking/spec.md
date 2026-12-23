## MODIFIED Requirements

### Requirement: Prioritize holds ready work in a rough sort

The Prioritize step SHALL hold every ready, open, unscheduled ticket. Unranked
tickets SHALL be listed in a rough order the user chooses: by priority by default
(largest estimate first within each priority), or largest estimate first,
cross-functional (most projects touched first), draft score or due date. They
SHALL stay in the step until ranked or set aside.

#### Scenario: Biggest efforts first

- WHEN unranked work is shown sorted biggest first
- THEN the ticket with the largest estimate is listed first

#### Scenario: Priority by default

- WHEN unranked work is first shown
- THEN it is sorted by priority, so bug fixes lead, then critical work

#### Scenario: Cross-functional first

- WHEN unranked work is shown sorted cross-functional
- THEN the ticket touching the most distinct projects is listed first, ties by priority then draft score

#### Scenario: Unranked work stays

- WHEN unranked work is neither ranked nor set aside
- THEN it stays in Prioritize, however long it waits

#### Scenario: Setting aside from Prioritize

- WHEN an unranked ticket is deferred or marked already complete in Prioritize
- THEN the decision is recorded as in Fill out, and the ticket leaves Prioritize

## ADDED Requirements

### Requirement: The register sorts by project reach

The Register SHALL sort by the number of distinct projects a ticket touches, widest
first, when its Projects column is chosen.

#### Scenario: Widest first

- WHEN the Register is sorted by Projects
- THEN the ticket touching the most projects is listed first
