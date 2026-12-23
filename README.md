# Priority tracker

[![CI](https://github.com/tlhanken/ask-triage/actions/workflows/ci.yml/badge.svg)](https://github.com/tlhanken/ask-triage/actions/workflows/ci.yml)

Tracks the software asks owed by the team and by the partner company, and decides
what happens to them week by week. No backend: a React app over a JSON file.

## Getting started

You need Node.js 22 (CI runs on 22) and npm.

    git clone https://github.com/tlhanken/ask-triage.git
    cd ask-triage
    npm install
    npm run dev

Open http://localhost:5173. A fresh clone starts from demo data. Opening the app
creates `data/register.json`, and every change is saved to it from then on.
Stop the server with Ctrl-C. Your data stays in that file.

**Use `dev` or `preview`.** Without one of those there is no server, so nothing
can be written to the register file and the app falls back to browser storage
only. The History tab's status line says which one is in use.

## Configuration

The defaults need no configuration. To change them, copy the example and edit
the copy:

    cp .env.example .env.local

`.env.example` is tracked and documents every setting. `.env.local` is
gitignored, so your settings stay on your machine. Restart the server after
editing it. Every setting is optional:

    ASK_TRIAGE_DATA_FILE   Where the register is saved. Relative paths are from
                           the repo root; `~` is not expanded, so use an absolute
                           path to leave the repo. Default: data/register.json
    ASK_TRIAGE_HOST        Which address to listen on. 0.0.0.0 listens on every
                           interface, e.g. to reach it over Tailscale.
                           Default: localhost only
    ASK_TRIAGE_ALLOWED_HOSTS
                           Host names the app is opened by, besides localhost and
                           IP addresses, comma separated. Default: none
    ASK_TRIAGE_PORT        Which port, for both dev and preview. If the port is
                           busy, the server refuses to start rather than picking
                           another. Default: 5173 for dev, 4173 for preview

A variable set in the shell wins over the file, for a one-off:

    ASK_TRIAGE_PORT=8080 npm run dev

**`ASK_TRIAGE_HOST=0.0.0.0` has no login.** Anyone who can reach the port can
read and edit the register. Only expose it on a network you trust, such as a
tailnet, and prefer `serve` to `dev` there. To open it by a host name, list that
name in `ASK_TRIAGE_ALLOWED_HOSTS`: otherwise only `localhost` and IP addresses
are answered, so that another site cannot reach the register by pointing its own
name at your machine.

The planning settings (release capacity, sprint length, throughput, flag
thresholds, scoring weights) are not in this file. They are stored inside the
register itself, so they travel with your data, and are edited in the app under
**Settings** in the header; each one says what it drives. A new register takes
them from `DEFAULT_SETTINGS` in `src/domain/schema.ts`. Releases are edited on
Schedule and projects on Projects.

## Changing the code

Start with `ARCHITECTURE.md`: where each rule lives, the invariants, and recipes for
common changes. `AGENTS.md` is the short version for coding agents.

## Commands

    npm run dev        # dev server; the file endpoint is active, so saves reach disk
    npm run preview    # the same, over a production build (run `npm run build` first)
    npm test           # vitest
    npm run typecheck  # tsc --noEmit
    npm run lint       # eslint, correctness rules only; it does not format
    npm run build      # typecheck, then vite build into dist/

If you have [just](https://github.com/casey/just), the `justfile` wraps these with
the server options as arguments. Run `just` on its own to list the recipes.

    just dev                     # dev server
    just serve                   # build, then serve the build: the one to leave running
    just lan serve               # the same, open to other machines (e.g. Tailscale)
    just port=8080 dev           # any option: port, host, data
    just data=~/notes/reg.json serve
    just config                  # the settings the server would use, and why
    just check                   # typecheck, lint, test, build: what CI runs
    just test src/domain         # some of the tests

An option you leave out is not set, so `.env.local` still applies to it.

## Where the data lives

Two layers, deliberately:

    data/register.json    The durable record, written indented. Gitignored: the
                          repo never carries real asks, and a fresh clone starts
                          from the seed in `src/domain/seed.ts` instead. Its location
                          is configurable (ASK_TRIAGE_DATA_FILE).
    localStorage          The instant layer, invisible to git, keyed
                          `revel-priority-tracker-v1`. Do NOT rename that key: it
                          identifies existing saves, and renaming it orphans them.

While a server is running, the file is the source of truth and browser storage is a
cache of it. On startup the file is read first, whatever the browser holds, and
nothing is written until that read has finished. Every change is then written to
the file 600ms later. An empty file is ignored, so an accidental empty write can
never take over, and a file this version cannot read is never written over
automatically.

Every write says which version of the file it was based on. If another tab or
machine has changed the file since, the write is refused and the tab stops saving.
A banner offers to download this tab's copy, or to reload the file.

When a save changes the register's format version, the server first keeps the old
file beside it as `register.v<old>.<timestamp>.json` and never touches it again.
Delete those copies once the new format is trusted.

Restoring a backup, or saving over a conflict, keeps the replaced file as
`register.replaced.<timestamp>.json` in the same place. These are never cleaned
up either; to go back to one, load it with "Restore a backup".

The file also carries the last 25 changes, which is what the History tab reverts
with. Each records only what its change touched, and a revert steps back from the
current register, so the history stays small however many tickets there are.

## The screens

    Plan       Four steps. The header counts what each holds. Steps 1 to 3
               share two filter menus beside the step tabs: Type (one or several,
               or "no type" in Fill out) and Project (one, all, or "no project",
               searchable), kept as you move
               between them, so work can be vetted, ranked and scheduled one type
               or one project at a time.
               1 Fill out   one ticket at a time: its missing priority, type,
                            estimate or due date are edited on the card. Filling
                            the last one accepts it. Decline, defer, block and
                            "already complete" live here; deferred and blocked work
                            comes back first. A missing project or summary can be
                            set on the card too; neither holds a ticket back.
               2 Prioritize filled-out work, ranked by hand. Unranked work comes
                            in a rough sort (by priority, or biggest effort first,
                            cross-functional — most projects touched — score or
                            due date) and stays until it is ranked or set
                            aside. Drag it into the ranking, or use r / t / [ / ] /
                            u. A line marks where room in the open releases runs
                            out, so the top of the ranking is what to schedule.
                            Under a filter there is still one ranking across
                            everything; rank numbers are the place in the whole of it.
               3 Schedule   the release board. Ranked work on the left, most
                            important first; drag it into a release, or let
                            auto-optimize place it in rank order and explain.
                            The filter narrows the left column only.
                            Cards link to their external ticket. "Already
                            complete" on a card closes it where it is: in a
                            release it stays there, done. Dropping a card on the
                            Complete, no release column closes it out of any
                            release. Work done in a release stays on its column,
                            greyed, as the record of what it shipped, and its
                            effort still counts toward that release. Click a
                            release's name for its dates and capacity.
               4 Check      what is going wrong per release, and close-out for
                            releases that shipped with work still open.
    Ticket     Click any ticket to edit it. Paste a CUST link as copied from
    editor     Outlook: it is unwrapped and stored as the plain Revel link.
               When several CUST tickets are the same issue, put them all in
               the link field, one per line, its own first: the ticket keeps
               its first name and shows every link.
               Its release can be changed there, and it can be closed as
               already complete in a release you choose (its own, or one it
               was finished in while deferred); both act at once and are kept
               when you save. This works from the Register too.
    Projects   The project list (search, create, rename, remove) beside the
               selected project's open tickets by due date. Dates are edited in
               the row, with a fit warning in Check's words. "No project" lists
               the open tickets that belong to none.
    Register   Everything, filterable and sortable (Projects sorts widest reach
               first). "Needs a CUST ticket" lists the
               open asks that have no Revel ticket yet.
    Decisions  What was decided, and the per-project view, to copy or print.
    History    Every change, revertible. A revert is itself recorded. "Restore
               a backup" replaces the whole register (tickets, decisions and
               history) with a Full backup you pick. History cannot undo that,
               so the register it replaces is kept first: beside the register
               file, or downloaded when there is no server. It refuses the JSON
               report, an empty backup, and a register with unsaved changes.
               There is no reset to demo data. "Save to file" over a conflict
               keeps the file it replaces too.

Export, in the header, downloads from any tab: the decision summary and the
project view (.md), every ticket (.csv), a readable report of tickets, settings
and decisions (.json, which the app cannot load back), and the full backup
(the register with its history, which loads back in). In the report and the CSV,
`place` is where a ticket sits (a release, Ready to schedule, To rank, Fill out,
or its state) and `rank` is its number there as the app shows it.

## Conventions worth knowing

- **The unit is the ask**, not the project. A project is a tag on the ask.
- **A ticket is named by its Revel key** (CUST-9001) once it has one. TKT-## means
  no Revel ticket exists yet, so one still needs filing. TKT-## is also the app's
  permanent id underneath, so a ticket gaining its key stays the same ticket.
- **Priorities**, most important first: Bug fix (something shipped is broken),
  Critical, Should, Nice-to-have. Bug fix and Critical are both urgent.
- **Blank until chosen.** Priority, type, estimate and due date start unset, and
  "no hard date" is a choice of its own. A default never stands in for a decision.
- **Ready to schedule** means priority, type, estimate, and a date or no hard date.
  Project, summary and stakeholders are nudges, never gates.
- **Every stored field must drive** a decision, a flag, a score term or a view.
  Fields that only restate other data are derived on read instead.
- **Effort is in FTE-sprints**: one person for one sprint. An estimate is any
  number above zero (0.5 is half a sprint, 2 is two), and release capacity is in
  the same unit — roughly the people on the release. Every release holds the
  default from Settings (3) unless it sets its own: click the release's name on
  Schedule.
- **Work spans releases.** A ticket stores the release it ships in; an estimate of
  N FTE-sprints occupies N releases (rounded up) ending there, in ship-date order,
  and spends its estimate evenly across them. A release is full when its load
  reaches capacity. Work done there still counts: the people were spent on it.
- **The current release is derived**: the earliest that has neither shipped nor
  frozen. Nothing stores it.
- **Deferred work returns on Mondays**, so revisits arrive as one batch with the
  weekly triage rather than trickling in daily.
- **Exceeding capacity and scope-after-freeze are reported, not blocked.** Blocking
  late work does not stop it; it only pushes the truth out of the tool.
- Spec changes go through OpenSpec. The live contract is
  `openspec/specs/ticket-tracking/spec.md`; the reasoning behind each change is the
  archived record under `openspec/changes/archive/`.

## Not done yet

- Capacity is one number per release, not per team. Type is required so that
  per-team capacity (Driver, Server, Hardware, …) can be added without another migration.
- A register larger than about 60KB is not flushed when a tab closes (browsers cap
  `keepalive` requests), so a change made in its last 600ms stays in browser
  storage only.


## License

MIT — see `LICENSE`.
