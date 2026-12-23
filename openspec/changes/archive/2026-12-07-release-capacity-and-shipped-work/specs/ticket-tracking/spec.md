## MODIFIED Requirements

### Requirement: Release capacity is measured in work

A release's load SHALL be the FTE-sprints its open tickets spend in it: each
ticket whose span includes it spends its estimate divided by the number of
releases it spans. Capacity SHALL be expressed in FTE-sprints, any number above
zero: the release's own capacity when it has one, otherwise the default in
Settings, 3 unless changed. A release SHALL be reported as full when its load
reaches capacity, and as over when it exceeds it. Capacity SHALL NOT be measured
by counting decisions.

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

### Requirement: Release close-out

Once a release has shipped, every open ticket that ships in it SHALL come up in
the Check step with no choice pre-selected. Each SHALL need an explicit choice:
done, carry over to the next release, or back to the backlog. Applying the
choices SHALL be one revertible action. Tickets left undecided SHALL stay in
Check. Work closed as done in a release SHALL stay listed on that release's
column, read-only and not counted as load, as the record of what it shipped.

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
- AND it adds nothing to v0.25's load and cannot be moved from there

## ADDED Requirements

### Requirement: Each release can set its own capacity

A release SHALL be able to set its own capacity in FTE-sprints, in its release
editor, for when it has more or fewer people than usual. Clearing it SHALL
return the release to the default, and a release with no capacity of its own
SHALL follow later changes to the default. The capacity SHALL be used everywhere
capacity is: the board, Check, Prioritize's room line and auto-optimize.

#### Scenario: One release differs

- WHEN v0.24 is given a capacity of 5.5 and the default is 3
- THEN v0.24 is measured against 5.5, and every other release against 3

#### Scenario: Back to the default

- WHEN a release's own capacity is cleared
- THEN it is measured against the default again

#### Scenario: Auto-optimize respects it

- WHEN one release holds 2 and the next only 1
- THEN auto-optimize places two FTE-sprints in the first and one in the next

#### Scenario: Not a valid capacity

- WHEN a release's capacity is set to zero or less
- THEN it cannot be saved
