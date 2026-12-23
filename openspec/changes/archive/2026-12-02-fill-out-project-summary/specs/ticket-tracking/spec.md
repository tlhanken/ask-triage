## ADDED Requirements

### Requirement: Fill out offers project and summary

A Fill out card SHALL offer a project picker when its ticket had no project, and
a summary field when it had no summary. Setting either SHALL be recorded in
History, and SHALL NOT make a ticket ready or hold one back.

#### Scenario: Setting a project on the card

- WHEN a ticket in Fill out has no project
- THEN projects can be attached on the card from the controlled list
- AND more than one can be attached before the card moves on

#### Scenario: Setting a summary on the card

- WHEN a ticket in Fill out has no summary and one is written on the card
- THEN the ticket carries the summary, trimmed
- AND the ticket stays in Fill out until its required fields are set

#### Scenario: Nothing to offer

- WHEN a ticket in Fill out has a project and a summary
- THEN neither field is offered on the card

### Requirement: Tickets with no project have their own section

The Projects page SHALL list a No project entry, apart from the projects, with
its open and critical counts. Selecting it SHALL show the open tickets that
belong to no project, in the same table as a project. It SHALL NOT be a project:
it SHALL NOT be offered to attach, rename or remove.

#### Scenario: Finding unassigned work

- WHEN a ticket has no project
- THEN it is shown under No project on the Projects page

#### Scenario: Not a project

- WHEN No project is selected
- THEN it offers no rename and no remove
- AND it is not in the project list or offered by the project picker

#### Scenario: Everything assigned

- WHEN every open ticket has a project and No project is selected
- THEN it says that every open ticket belongs to a project
