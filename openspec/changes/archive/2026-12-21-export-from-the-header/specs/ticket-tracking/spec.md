## MODIFIED Requirements

### Requirement: Updating people without a backend

The system SHALL produce a decision summary and a per-project summary, and SHALL
allow the register to be exported as CSV and JSON. Every export SHALL be offered
from one place reachable from every screen, each saying what it holds and whether
the app can load it back. The JSON report SHALL name each ticket by its key.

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