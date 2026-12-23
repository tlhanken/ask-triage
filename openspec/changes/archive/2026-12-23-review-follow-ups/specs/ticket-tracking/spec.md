## ADDED Requirements

### Requirement: What was shown is what is acted on

History SHALL record a change that only adds to the decision log. Screens that
depend on today's date SHALL follow it while open. Applying a proposal whose
moves, reasons or warnings have changed SHALL show the new one instead.

#### Scenario: Deferred again on the revisit day

- WHEN a ticket is deferred again and no ticket field changes
- THEN History has an entry for it, and reverting brings back the earlier date

#### Scenario: A warning appears

- WHEN a proposed move gains a warning before Apply
- THEN nothing moves and the new proposal is shown
