## ADDED Requirements

### Requirement: Fill out and Schedule filter by type

Fill out and Schedule SHALL offer the same type filter as Prioritize. It SHALL be
one choice shared by the three steps, kept when moving between them, so work can
be taken type by type through the whole workflow. Check SHALL NOT be filtered.

#### Scenario: Vetting one type

- WHEN Driver is chosen in Fill out
- THEN Fill out steps only through Driver tickets, and says how many others it hides

#### Scenario: Work not typed yet

- WHEN Fill out holds tickets with no type
- THEN "no type" is offered as a choice, and lists only those tickets

#### Scenario: Nothing of that type

- WHEN the chosen type has nothing to fill out
- THEN Fill out says so, and how many tickets other types still hold

#### Scenario: The choice carries over

- WHEN a type is chosen in one step and another step is opened
- THEN the same type is chosen there

#### Scenario: Schedule filters only what waits

- WHEN a type is chosen in Schedule
- THEN only the ready column is narrowed
- AND every release still shows all its work, since capacity is shared by every type

#### Scenario: Check is whole

- WHEN Check is opened
- THEN no type filter is offered

## MODIFIED Requirements

### Requirement: Prioritize filters by type

Prioritize SHALL offer a filter by ticket type (Front-end, Back-end, Driver,
Server), allowing several types at once, with each type's count shown. The filter
SHALL narrow both the ranked and the unranked lists and SHALL state how many
tickets it hides. Filtering SHALL NOT change the ranking: there is one ranking
across every type, and each shown ticket SHALL show its place in it.

#### Scenario: One type

- WHEN Driver is chosen
- THEN only Driver tickets are listed, ranked and unranked
- AND the number of tickets hidden is stated

#### Scenario: Several types

- WHEN Driver and Server are both chosen
- THEN tickets of either type are listed

#### Scenario: The ranking is shared

- WHEN the ranking is filtered to one type
- THEN each ticket shows its rank in the whole ranking, not in the filtered list

#### Scenario: Reordering under a filter

- WHEN a ticket is moved up or down while a filter is on
- THEN it moves past the next shown ticket
- AND tickets hidden by the filter keep their order

#### Scenario: The room line is for all types

- WHEN a filter is on and room runs out partway down the ranking
- THEN the line is drawn above the first shown ticket at or past that point
