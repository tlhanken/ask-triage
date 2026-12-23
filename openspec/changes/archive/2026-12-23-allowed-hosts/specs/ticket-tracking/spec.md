## MODIFIED Requirements

### Requirement: The register is served only through its endpoint, to a known host

The endpoint SHALL answer only a request addressed to localhost, an IP address, the
configured listen address or a configured allowed host name, and SHALL refuse a
body over 20 MB. The dev server SHALL NOT serve the register file or its copies.

#### Scenario: Another site's name

- WHEN a request arrives for a host name that is none of these
- THEN nothing is read or written

#### Scenario: The file by its path

- WHEN the register file is asked for by path from the dev server
- THEN it is refused

#### Scenario: A server opened by its name

- WHEN that name is configured as an allowed host
- THEN the app loads and saves under it
