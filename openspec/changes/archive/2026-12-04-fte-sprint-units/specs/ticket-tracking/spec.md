## MODIFIED Requirements

### Requirement: Estimated completion length

A ticket SHALL carry an estimate of the effort it needs in FTE-sprints (one
person working one sprint), as any number above zero, or no estimate yet. A
scheduled ticket whose ship release ships after its due date SHALL be reported as
not fitting.

#### Scenario: Estimate is expressed in sprints

- WHEN an estimate is chosen
- THEN it is a number of FTE-sprints (one person for one sprint) above zero, such
  as 0.5, 1 or 2.5
- AND it may be left unset until someone decides it

#### Scenario: Zero or less is refused

- WHEN an estimate of zero or less is entered
- THEN it is not accepted, and the field says what is

#### Scenario: Will not fit before the due date

- WHEN a scheduled ticket's ship release ships after its due date
- THEN the ticket is reported as not fitting before its due date

### Requirement: Release capacity is measured in work

A release's load SHALL be the FTE-sprints its open tickets spend in it: each
ticket whose span includes it spends its estimate divided by the number of
releases it spans. Capacity SHALL be expressed in FTE-sprints, any number above
zero. A release SHALL be reported as full when its load reaches capacity, and as
over when it exceeds it. Capacity SHALL NOT be measured by counting decisions.

#### Scenario: Load is work, not head count

- WHEN a release is spanned by more work than its capacity
- THEN it is reported over capacity
- AND a ticket spanning several releases spends part of its estimate in each

#### Scenario: Fractions add up

- WHEN two half-FTE-sprint tickets ship in a release of capacity 1
- THEN the release is reported full

#### Scenario: Full and over are distinct

- WHEN a release's load equals its capacity
- THEN it is reported full
- WHEN a release's load exceeds its capacity
- THEN it is reported over, by the amount it exceeds it

#### Scenario: The board shows room

- WHEN the release board is shown
- THEN each release shows its load in FTE-sprints against its capacity
- AND a release with room shows how much room is left

#### Scenario: Exceeding capacity is reported, not blocked

- WHEN work is assigned to a release that is already full
- THEN the assignment is made
- AND the release is shown as over capacity

### Requirement: Work spans releases

A ticket SHALL store the release it ships in. It SHALL occupy its estimate
rounded up to whole releases (at least one), ending at that one, counted in
ship-date order with undated releases after dated ones. One person is assumed, so
the estimate is also the calendar time. It SHALL spend its estimate evenly across
the releases it spans.

#### Scenario: A two-sprint ticket

- WHEN a ticket estimated at two FTE-sprints ships in v0.24
- THEN it occupies v0.23 and v0.24
- AND it spends one FTE-sprint in each

#### Scenario: Part of a sprint

- WHEN a ticket estimated at half an FTE-sprint ships in v0.24
- THEN it occupies v0.24 only
- AND it spends half an FTE-sprint there

#### Scenario: A fraction rounds up the span

- WHEN a ticket estimated at 2.5 FTE-sprints ships in v0.25
- THEN it occupies v0.23, v0.24 and v0.25

#### Scenario: Shown in every column it spans

- WHEN the release board is shown
- THEN the full card appears in the release the ticket ships in
- AND each earlier release it spans shows a slim row naming where it continues

#### Scenario: The estimate grows

- WHEN a scheduled ticket's estimate is increased
- THEN the release it ships in is unchanged
- AND it spans further back

### Requirement: Prioritize shows where room runs out

Prioritize SHALL state how much effort the ranking asks for and how much room the
releases that can still take scope have free, in FTE-sprints. When the ranking
asks for more than that room, a line SHALL mark the first ranked ticket that would
not fit.

#### Scenario: The line

- WHEN the ranked work asks for more FTE-sprints than the open releases have free
- THEN a line is shown above the first ranked ticket that would not fit

#### Scenario: Everything fits

- WHEN the ranked work fits in the free room
- THEN no line is shown

#### Scenario: Only open releases count

- WHEN every release has shipped or frozen
- THEN no room is counted
