## MODIFIED Requirements

### Requirement: Complete work with no release is shown

The Schedule board SHALL show, after the releases, every ticket that is done
without having shipped in a release, newest first. The column SHALL always be
shown, so there is somewhere to drop work. Dropping an open card on it SHALL close
that ticket as already complete. Its own cards SHALL NOT be dragged out: closed
work is reopened from History.

#### Scenario: Marked already complete

- WHEN a ticket is marked already complete
- THEN it appears in the Complete, no release column on Schedule

#### Scenario: Shipped work stays out

- WHEN a ticket is marked done at release close-out
- THEN it does not appear in the Complete, no release column

#### Scenario: Nothing complete

- WHEN no ticket is done without a release
- THEN the column is shown empty, ready to drop on

#### Scenario: Dropped on the column

- WHEN an open card is dropped on the Complete, no release column
- THEN that ticket is closed as already complete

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

## ADDED Requirements

### Requirement: Already complete from anywhere

An open ticket SHALL be closable as already complete from Fill out, Prioritize,
each Schedule card and the ticket editor, at once and with no reason to give. It
SHALL close as done with today's date, leave any release it was in, and appear
in the Complete, no release column. The done decision SHALL record the reason
"already complete" and the release the ticket was in, and the decision summary
SHALL NOT report it as shipped there.

#### Scenario: From a release

- WHEN a ticket planned in v0.24 is marked already complete on Schedule
- THEN it leaves v0.24, which no longer counts its effort
- AND it appears in the Complete, no release column
- AND the decision summary says it was planned for v0.24, not that it shipped there

#### Scenario: From the editor

- WHEN an open ticket is marked already complete in the ticket editor
- THEN it closes at once, and the editor shows it closed

#### Scenario: Already closed

- WHEN a closed ticket is marked already complete
- THEN nothing changes and nothing is recorded

### Requirement: The ticket editor moves work between releases

The ticket editor SHALL show which release a ticket ships in and, for planned
work (new or committed), offer to move it to any release or back to not
scheduled. A move SHALL act at once, recorded in History like a drag on the
board, and SHALL be kept when the ticket is saved: saving writes only the fields
a person edits, never the release, state or other background metadata. Set-aside
work SHALL NOT be moved here, since it returns through Fill out; closed work
SHALL show as closed.

#### Scenario: Moving in the editor

- WHEN the release is changed in the ticket editor
- THEN the ticket moves at once, before the editor is saved or closed
- AND saving the editor afterwards keeps the move

#### Scenario: Set-aside work

- WHEN a deferred or blocked ticket is opened in the editor
- THEN no release choice is offered, but it can still be marked already complete

### Requirement: Plan filters by project

Fill out, Prioritize and Schedule SHALL offer a filter by project, alongside the
type filter: one project, every project, or the work on none. It SHALL be one
choice shared by the three steps and combined with the type choice. It SHALL
offer only projects with work in the step, with counts. Like the type filter, it
SHALL NOT change the ranking or be offered on Check.

#### Scenario: One project

- WHEN Atlas is chosen
- THEN only tickets on Atlas are listed, including those also on other projects
- AND the number of tickets hidden is stated

#### Scenario: Counts follow the type

- WHEN Driver is chosen as the type
- THEN each project's count is of its Driver tickets

#### Scenario: Schedule filters only what waits

- WHEN a project is chosen in Schedule
- THEN only the ready column is narrowed

#### Scenario: With a type

- WHEN Driver and Atlas are both chosen
- THEN only Driver tickets on Atlas are listed

#### Scenario: Work on no project

- WHEN "no project" is chosen
- THEN only tickets with no project are listed

#### Scenario: Kept between steps

- WHEN a project is chosen in one step and another step is opened
- THEN the same project is chosen there
