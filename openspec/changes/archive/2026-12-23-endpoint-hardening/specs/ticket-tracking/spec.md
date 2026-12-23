## ADDED Requirements

### Requirement: The register is served only through its endpoint, to a known host

The endpoint SHALL answer only a request addressed to localhost, an IP address or
the configured host, and SHALL refuse a body over 20 MB. The dev server SHALL NOT
serve the register file or its copies.

#### Scenario: Another site's name

- WHEN a request arrives for a host name that is none of these
- THEN nothing is read or written

#### Scenario: The file by its path

- WHEN the register file is asked for by path from the dev server
- THEN it is refused

### Requirement: Ticket text cannot run

Only a web address SHALL be shown as a link. A CSV cell of text that a spreadsheet
would read as a formula SHALL be written so that it stays text.

#### Scenario: A script address

- WHEN a link field holds a javascript: address
- THEN it is shown as text

#### Scenario: A formula

- WHEN a ticket name starts with an equals sign and the CSV is exported
- THEN the cell opens as text
