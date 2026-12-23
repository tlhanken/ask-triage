## MODIFIED Requirements

### Requirement: Release capacity is measured in work

A release's load SHALL be the FTE-sprints its open and done tickets spend in it:
each ticket whose span includes it spends its estimate divided by the number of
releases it spans. Work done there SHALL count, since the people were spent on it;
declined work SHALL NOT. Capacity SHALL be expressed in FTE-sprints, any number
above zero: the release's own capacity when it has one, otherwise the default in
Settings, 3 unless changed. A release SHALL be reported as full when its load
reaches capacity, and as over when it exceeds it.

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

#### Scenario: Default capacity

- WHEN a release sets no capacity of its own
- THEN it holds the default from Settings, which starts at 3 FTE-sprints

#### Scenario: Done work used the capacity

- WHEN a one-FTE-sprint ticket is done in v0.25, whose capacity is 3
- THEN v0.25 shows a load of 1 of 3
- AND a ticket declined from v0.25 adds nothing

### Requirement: Release close-out

Once a release has shipped, every open ticket that ships in it SHALL come up in
the Check step with no choice pre-selected. Each SHALL need an explicit choice:
done, carry over to the next release, or back to the backlog. Applying the
choices SHALL be one revertible action. Tickets left undecided SHALL stay in
Check. Work closed as done in a release SHALL stay listed on that release's
column, read-only, as the record of what it shipped.

#### Scenario: Nothing is pre-selected

- WHEN a release ships with open tickets in it
- THEN each ticket is listed in Check with no choice selected

#### Scenario: Applying choices

- WHEN some tickets are marked done and others carried over, and the choices are
  applied
- THEN done tickets close with today's date
- AND carried-over tickets ship in the next release, with their carry-over count
  increased by one
- AND tickets left undecided stay in Check
- AND the whole batch is one revertible action

#### Scenario: Only the ship release asks

- WHEN a release a ticket merely continues through has shipped
- THEN that ticket is not asked about

#### Scenario: Nowhere to carry over to

- WHEN a shipped release has no later release to carry over into
- THEN carrying over is not offered, and the reason is stated

#### Scenario: Shipped work stays on its release

- WHEN a ticket is marked done at close-out of v0.25
- THEN it is still listed on the v0.25 column, marked done, with the count of done work
- AND its effort still counts toward v0.25's load, and it cannot be moved from there

### Requirement: Fill out and Schedule filter by type

Fill out and Schedule SHALL offer the same type filter as Prioritize. It SHALL be
one choice shared by the three steps, kept when moving between them, so work can
be taken type by type through the whole workflow. Check SHALL NOT be filtered.
The type and project filters SHALL each be one compact menu beside the step tabs,
showing the current choice, with a way to reset both.

#### Scenario: Vetting one type

- WHEN Driver is chosen in Fill out
- THEN Fill out steps only through Driver tickets, and says how many others it hides

#### Scenario: Work not typed yet

- WHEN Fill out holds tickets with no type
- THEN "no type" is offered as a choice, and lists only those tickets

#### Scenario: Nothing of that type

- WHEN the chosen type has nothing to fill out
- THEN Fill out says so, and how many tickets the filter hides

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

#### Scenario: Compact menus

- WHEN no filter is chosen
- THEN Type and Project each show as one closed menu reading "all"
- WHEN Driver and Server are chosen
- THEN the Type menu reads "Driver +1", and one reset clears both menus
