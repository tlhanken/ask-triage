## MODIFIED Requirements

### Requirement: Already complete from anywhere

An open ticket SHALL be closable as already complete from Fill out, Prioritize,
each Schedule card and the ticket editor, at once and with no reason to give. It
SHALL close as done with today's date where it is: in its release, listed there as
done with its effort counted, or in the Complete, no release column if it has
none. The editor SHALL also offer to close it in a chosen release, or in none. The
done decision SHALL record "already complete" and the release it closed in.

#### Scenario: From a release

- WHEN a ticket planned in v0.24 is marked already complete on Schedule
- THEN it stays on v0.24, marked done, and v0.24 still counts its effort
- AND it does not appear in the Complete, no release column
- AND the decision summary says it was already complete in v0.24, not that it shipped there

#### Scenario: From the editor

- WHEN an open ticket is marked already complete in the ticket editor
- THEN it closes at once, and the editor shows it closed

#### Scenario: Already closed

- WHEN a closed ticket is marked already complete
- THEN nothing changes and nothing is recorded

#### Scenario: With no release

- WHEN a ticket in no release is marked already complete
- THEN it appears in the Complete, no release column

#### Scenario: Finished in a release while deferred

- WHEN a deferred ticket is opened from the Register, v0.24 is chosen beside
  "already complete", and it is pressed
- THEN the ticket is done in v0.24, listed on its column, and v0.24 counts its effort
- AND History names it "already complete CUST-9007 in v0.24"

#### Scenario: The choice starts where the ticket is

- WHEN a ticket in v0.24 is opened in the editor
- THEN v0.24 is the release offered for closing it
- WHEN a ticket in no release is opened
- THEN no release is offered
