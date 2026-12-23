## MODIFIED Requirements

### Requirement: Prioritize filters by type

Prioritize SHALL offer a filter by ticket type (Front-end, Back-end, Driver,
Server, Hardware), allowing several types at once, with each type's count shown. The filter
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

#### Scenario: Hardware work

- WHEN Hardware is chosen
- THEN only Hardware tickets are listed, and its count is shown beside it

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
