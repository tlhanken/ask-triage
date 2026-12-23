## MODIFIED Requirements

### Requirement: Updating people without a backend

The system SHALL produce a decision summary and a per-project summary, and SHALL
allow the register to be exported as CSV and JSON. Every export SHALL be offered
from one place reachable from every screen, each saying what it holds and whether
the app can load it back. The JSON report SHALL name each ticket by its key, and
give its place and its number there as the app shows them.

#### Scenario: Summary export

- WHEN decisions have been recorded
- THEN a markdown summary groups them by accepted, deferred, declined, blocked,
  done and carried over
- AND every deferral and every block carries its reason and revisit date

#### Scenario: Exports from any screen

- WHEN the user opens Export on any tab
- THEN the decision summary, the project view, the tickets as CSV, the JSON
  report and the full backup are offered
- AND the JSON report is marked as not loadable, and the backup as loadable

#### Scenario: Reading the JSON report alone

- WHEN the JSON report is opened outside the app
- THEN each ticket carries its key, such as CUST-9006 or TKT-90, beside its fields
- AND the file says it is a report and not a backup

#### Scenario: The report's numbers match the screen

- WHEN ranked tickets have been scheduled, and TKT-91 is first in Ready to schedule
- THEN the report gives TKT-91 the place Ready to schedule and rank 1
- AND a ticket in a release has that release as its place, numbered as its column shows it
- AND unranked, unfinished, set-aside and closed work has a place and no number
- AND set-aside work on its revisit day is in Fill out, as Plan shows it

## REMOVED Requirements

### Requirement: The decision log is append-only

**Reason**: It also required a revertible reset to demo data, which is removed as
too dangerous beside real work. Its rule about decisions moves, unchanged in
substance, to "Decisions outlive their tickets".

**Migration**: None. Restore a Full backup from History instead of resetting.

## ADDED Requirements

### Requirement: Decisions outlive their tickets

A decision SHALL remain in the decision log once it is recorded. Deleting a
ticket SHALL NOT remove its decisions. Restoring a backup SHALL NOT remove
decisions either, and SHALL NOT reuse a ticket id. The application SHALL offer no
way to replace the register with demo data.

#### Scenario: A deleted deferral comes back

- WHEN a deferred ticket is deleted and the deletion is reverted
- THEN its revisit date is still known
- AND it returns to Fill out on that day

#### Scenario: No reset

- WHEN the application is open on any tab
- THEN no control replaces the register with demo data

### Requirement: Restoring a backup

The History tab SHALL restore a Full backup the user picks, in any browser, once
confirmed, as one revertible History entry replacing tickets, releases and
settings. It SHALL refuse, changing nothing, a file this version cannot read, an
empty backup, one from a different register, and a restore while the register
file is being read or has a conflict. The backup's missing decisions SHALL be added.

#### Scenario: Restoring

- WHEN the user picks a Full backup and confirms
- THEN its tickets, releases and settings replace the register's
- AND History shows "restore backup", and reverting it brings the register back

#### Scenario: A deferred ticket keeps its revisit day

- WHEN a backup holds a deferral this register's log does not
- THEN after the restore the deferral is in the log, and the ticket returns on its day

#### Scenario: Another register's backup

- WHEN the backup's decision log disagrees with this one on a decision both have
- THEN the application says it is from a different register and changes nothing

#### Scenario: The report is not a backup

- WHEN the user picks the JSON report
- THEN the application says it cannot load it, asks nothing, and changes nothing