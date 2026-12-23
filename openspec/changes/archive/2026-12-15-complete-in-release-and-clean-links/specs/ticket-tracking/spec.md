## MODIFIED Requirements

### Requirement: External ticket link

A ticket MAY reference an external ticket. The link SHALL be stored; a display
label SHALL be derived from it. A link SHALL be stored clean however it was
pasted: unwrapped from Outlook Safe Links, and a Revel link cut at its CUST key.

#### Scenario: Label derived from link

- WHEN a ticket has the external link `https://partnerco.atlassian.net/browse/PX-118`
- THEN the interface displays `PX-118`
- AND no separate key field is stored

#### Scenario: No external ticket

- WHEN a ticket has no external link
- THEN the derived label is empty

#### Scenario: Pasted from Outlook

- WHEN a Revel link copied from an Outlook notification, wrapped in Safe Links and
  carrying tracking, is pasted as a ticket's link
- THEN the plain Revel link is stored, ending at its key, such as CUST-9002
- AND the ticket is shown as CUST-9002

#### Scenario: Other links

- WHEN a link that is neither Safe Links nor a Revel ticket is pasted
- THEN it is stored as pasted, trimmed

### Requirement: Already complete from anywhere

An open ticket SHALL be closable as already complete from Fill out, Prioritize,
each Schedule card and the ticket editor, at once and with no reason to give. It
SHALL close as done with today's date and stay in any release it was in, listed
there as done with its effort counted, or appear in the Complete, no release
column if it was in none. The done decision SHALL record the reason "already
complete" and the release, and the summary SHALL NOT report it as shipped.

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

### Requirement: Complete work with no release is shown

The Schedule board SHALL show, after the releases, every ticket that is done
without being in a release, newest first. The column SHALL always be shown, so
there is somewhere to drop work. Dropping an open card on it SHALL close that
ticket as already complete and take it out of any release. Its own cards SHALL
NOT be dragged out: closed work is reopened from History.

#### Scenario: Marked already complete

- WHEN a ticket in no release is marked already complete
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
- AND if it was in a release, it leaves it
