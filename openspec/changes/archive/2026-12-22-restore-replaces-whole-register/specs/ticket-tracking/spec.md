## MODIFIED Requirements

### Requirement: Updating people without a backend

The system SHALL produce a decision summary and a per-project summary, and SHALL
allow the register to be exported as CSV and JSON. Every export SHALL be offered
from one place reachable from every screen, each saying what it holds and whether
the app can load it back. The JSON report and the CSV SHALL name each ticket, and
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

#### Scenario: The CSV numbers match the report

- WHEN the tickets are exported as CSV
- THEN each row has the same place and rank as the JSON report gives that ticket

#### Scenario: Declined work

- WHEN a ticket in a release is declined
- THEN its place is Won't Do, not the release

### Requirement: Every load path reads the same way

Browser storage, the file endpoint, and a file the user picks SHALL all be read by
the same parse, validate, and migrate steps. A register that does not pass them
SHALL be refused whole and SHALL NOT replace the current state. Validation SHALL
cover every ticket, decision, release, setting and history entry a screen reads.
The file endpoint SHALL refuse to write a register those steps would refuse.

#### Scenario: A file that is not a register

- WHEN the user loads a file that has no settings, or comes from an unknown
  version
- THEN the application says it cannot read it
- AND the current register is unchanged

#### Scenario: Unreadable browser storage

- WHEN browser storage holds a register that does not pass
- THEN it is set aside before anything overwrites it
- AND if it cannot be set aside it is left as it is, and the application says
  no change is kept in this browser

#### Scenario: A malformed decision or release

- WHEN a register's decision lacks its projects, or a release date is not text
- THEN every load path refuses it whole, and the file endpoint will not write it

### Requirement: Decisions outlive their tickets

A decision SHALL remain in the decision log once it is recorded. Deleting a
ticket SHALL NOT remove its decisions. Restoring a backup SHALL replace the
decision log with the backup's, and SHALL NOT reuse a ticket or decision id. The
application SHALL offer no way to replace the register with demo data.

#### Scenario: A deleted deferral comes back

- WHEN a deferred ticket is deleted and the deletion is reverted
- THEN its revisit date is still known
- AND it returns to Fill out on that day

#### Scenario: No reset

- WHEN the application is open on any tab
- THEN no control replaces the register with demo data

## REMOVED Requirements

### Requirement: Restoring a backup

**Reason**: It mixed the backup into the current register, keeping the current
history and decisions beside the backup's tickets, so ids could name two different
tickets and a restored deferral could come back on the wrong day.

**Migration**: None. "Restoring a backup replaces the whole register" replaces it.

## ADDED Requirements

### Requirement: Restoring a backup replaces the whole register

Once confirmed, the History tab SHALL replace the whole register (tickets, releases,
settings, decisions, history) with a Full backup the user picks. It SHALL first keep
the replaced register as a file, beside the register file or as a download. With the
file endpoint it SHALL show the restore only once written. It SHALL refuse, changing
nothing, an unreadable file, an empty or identical backup, and a restore while the
file is read, in conflict, or not yet saved.

#### Scenario: Restoring

- WHEN the user picks a Full backup and confirms
- THEN its tickets, releases, settings, decisions and history replace the register's
- AND the application says where the replaced register was kept

#### Scenario: A deferred ticket keeps its revisit day

- WHEN a backup holds a deferral, and the replaced register deferred the same
  ticket to a later day
- THEN after the restore the ticket returns on the backup's day

#### Scenario: Shown only once saved

- WHEN the file endpoint is in use and the restore's write has not landed
- THEN the screen still shows the register as it was
- AND a refused write changes nothing and keeps no copy

#### Scenario: Nothing is edited meanwhile

- WHEN a restore's write is in flight
- THEN the application offers no control that changes the register
- AND closing the tab does not send the replaced register

#### Scenario: Unsaved work

- WHEN this tab has a change not yet written to the register file
- THEN the restore is refused, and the change is saved as usual

#### Scenario: The report is not a backup

- WHEN the user picks the JSON report
- THEN the application says it cannot load it, asks nothing, and changes nothing

### Requirement: A file replaced on purpose is kept

When the user confirms replacing the register file from the History tab, because
of a conflict or a file that cannot be read, the file endpoint SHALL keep the
file as it was beside the register before writing.

#### Scenario: Overwriting after a conflict

- WHEN another tab has changed the file and the user chooses Save to file
- THEN this tab's copy is written
- AND the other tab's copy is kept beside it, and the application says where

### Requirement: A revert applies only what a load would read

History SHALL refuse to revert through an entry whose tickets or settings no load
path would read, changing nothing.

#### Scenario: A damaged entry

- WHEN a history entry holds a ticket with an estimate the app does not offer
- THEN the revert is refused and the register is unchanged
