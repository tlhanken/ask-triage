## Why

Only the owner can see the register, so the people waiting on an ask cannot see
where it stands or say which ones matter to them. The owner hears that through
messages and meetings, and it is not recorded beside the ticket.

Others should be able to sign in, see everything and upvote tickets. Ranking work
and assigning it to releases stays with the admins.

## What Changes

- People sign in with the company's SSO. A sign-in proxy in front of the app does this
  and tells the app who is asking.
- Two roles. An **admin** (the owner, and anyone the owner names) does everything
  the app does today. A **viewer** sees everything, including notes, decisions and
  history, and may use every download. A viewer changes nothing but their own
  votes.
- A viewer can upvote an open ticket once, and take the vote back.
- Votes are advice. They never change a rank or a release. Admins see the count on
  each ticket and can sort unranked work by it in Prioritize.
- **The server enforces the roles.** Today it accepts a whole register from any
  caller, so hiding buttons would not stop a viewer changing anything. Only an
  admin may write the register; a vote is its own narrow request.
- Votes are kept in their own file beside the register. A vote then does not make
  an admin's open tab stale, and History and Restore do not undo other people's
  votes. It gets the same atomic write as the register.
- A save answered by an expired session is reported as not saved.
- Without a sign-in proxy, the app works as it does today, for one admin.

## Out of scope

- Naming a person on a ticket. Assigning means placing work in a release.
- Admins editing at the same moment. The second save is refused, as now.
- Viewers adding or commenting on tickets.
- Hosting somewhere other than a single machine running `preview`.

## Impact

- `src/server/localData.ts`: who is asking, who may write, the vote requests.
- `src/ui/`: a read-only view for viewers, the upvote control, vote counts.
- `src/domain/prioritize.ts`: a sort by votes.
- Spec: "Local-first persistence" says no network service is required, which stays
  true only for the single-admin case. "The durable register stays one
  transportable file" no longer covers everything: a Full backup has no votes.
- No register format change.

## Risks

- The app believes the proxy about who is asking. It must be reachable only
  through the proxy, or anyone who can reach it could claim to be an admin.
- A viewer can download the whole register, so anyone let in can take a copy of
  every ask, including those from the partner company. Who may be let in, and
  where the app may be hosted, needs an answer first.

## Open questions

1. Are upvotes still wanted, or should viewers be read-only altogether?
2. Do viewers see who voted, or only the count? Suggested: count for viewers,
   names for admins.
3. Which SSO provider and host will IT offer?
