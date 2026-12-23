## MODIFIED Requirements

### Requirement: External ticket link

A ticket MAY reference external tickets: one, or several when they are the same
real issue, one per line, its own first. The links SHALL be stored; display labels
SHALL be derived from them, and the ticket SHALL be named by its first. Each link
SHALL be stored clean however it was pasted: unwrapped from Outlook Safe Links, and
a Revel link cut at its CUST key.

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

#### Scenario: The same issue filed several times

- WHEN a ticket's links are CUST-9003, then CUST-9004 and CUST-9005
- THEN it is named CUST-9003
- AND every card, row and detail that shows its link shows all three, each opening its own ticket
- AND the Outlook scan counts all three as tracked

#### Scenario: Repeats and spacing

- WHEN the same link is pasted twice, or links are pasted on one line
- THEN each link is stored once, one per line
