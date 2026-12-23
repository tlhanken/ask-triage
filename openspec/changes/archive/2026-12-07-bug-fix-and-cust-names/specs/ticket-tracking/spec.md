## MODIFIED Requirements

### Requirement: Prioritize holds ready work in a rough sort

The Prioritize step SHALL hold every ready, open, unscheduled ticket. Unranked
tickets SHALL be listed in a rough order the user chooses: by priority by default
(largest estimate first within each priority), or largest estimate first, draft
score or due date. They SHALL stay in the step until ranked or set aside.

#### Scenario: Biggest efforts first

- WHEN unranked work is shown sorted biggest first
- THEN the ticket with the largest estimate is listed first

#### Scenario: Priority by default

- WHEN unranked work is first shown
- THEN it is sorted by priority, so bug fixes lead, then critical work

#### Scenario: Unranked work stays

- WHEN unranked work is neither ranked nor set aside
- THEN it stays in Prioritize, however long it waits

#### Scenario: Setting aside from Prioritize

- WHEN an unranked ticket is deferred or marked already complete in Prioritize
- THEN the decision is recorded as in Fill out, and the ticket leaves Prioritize

### Requirement: Priority flags surface contradictions

The system SHALL derive flags from stored data without manual entry. Bug fix and
Critical are both urgent: either, with no sprint, is flagged UNPLANNED.

#### Scenario: Slippage

- WHEN an open ticket's carryover count reaches the slippage threshold
- THEN it is flagged SLIPPED

#### Scenario: Date risk

- WHEN an open ticket's due date falls within the risk horizon
- THEN it is flagged DATE-RISK

#### Scenario: Critical with no sprint

- WHEN a ticket is marked Critical and is assigned to no sprint
- THEN it is flagged UNPLANNED

#### Scenario: Bug fix with no sprint

- WHEN a ticket is marked Bug fix and is assigned to no sprint
- THEN it is flagged UNPLANNED

## ADDED Requirements

### Requirement: Bug fix outranks Critical

The priorities SHALL be, from most to least important: Bug fix, Critical, Should,
Nice-to-have. Bug fix is for something already shipped that is broken. It SHALL
sort first wherever work is ordered by priority, and SHALL carry its own draft-score
weight, editable in Settings and above Critical's by default.

#### Scenario: It sorts first

- WHEN work is sorted by priority
- THEN Bug fix tickets come before Critical ones

#### Scenario: Its own weight

- WHEN two tickets differ only in being Bug fix and Critical
- THEN the Bug fix scores higher, by the difference between the two weights

#### Scenario: Highlighted as urgent

- WHEN a Bug fix ticket is listed
- THEN it is highlighted as Critical work is, and counted with it as urgent on Projects

### Requirement: A ticket is named by its Revel ticket

A ticket SHALL be shown and recorded by its Revel key (such as CUST-9001) once its
link is a Revel ticket, and by its app id (such as TKT-90) otherwise. A TKT name
SHALL mean the ask has no Revel ticket yet and one still needs filing. The app id
SHALL stay the ticket's identity, so naming never changes what History or the
decision log refer to.

#### Scenario: Named by its key

- WHEN a ticket's link is a Revel ticket CUST-9001
- THEN it is shown as CUST-9001 on every screen, and new History entries and decisions name it so

#### Scenario: Still needs a Revel ticket

- WHEN a ticket has no Revel link
- THEN it is shown as TKT-## and can be listed with every other open ask that still needs one

#### Scenario: Gaining a ticket

- WHEN a TKT ticket is given its Revel link
- THEN it is shown by the CUST key from then on, and stays the same ticket
