# Device bindings

[Library](../../../../docs/products/applications/library.md) can reopen a component from a
[reviewed repository or private folder](../../../../docs/architecture/library.md).
The [cross-device cases](../../../../docs/areas/library.md#cross-device-acceptance)
exercise a second checkout, changed authority and a copy at the original path.
See [the callable contract](../../../library-contract/src/bindings.ts) and
[the filesystem examples](../../test/bindings.test.ts).

## Host responsibilities

Create [one service](index.ts) per active principal and environment. Give it a private
profile directory, the current account ID or `null`, a reader that checks access on
every request and a Launcher callback. The callback returns a stable identity for
the selected installation and world, `false` for absence, or throws on unavailability.
Call `close()` when the session changes. Local bindings survive account switches.
Personal and organization rows also require the same principal.

Only the trusted host supplies picker-approved paths. Keep the database, views,
checkout details, review evidence and cursors local. For a model, issue opaque
handles for the approved selections and ask for approval in the host. The engine
never executes a file, invokes Git or changes the selected directory.

## Desktop shelf

[`shelf(query)`](lookup.ts) reads one authorized definition page, capped at 12 items.
For a workspace member outside that page, pass just its scope and resource ID.
The host reads that one authorized definition and returns the same shape.
Each sole direct device target needs one indexed seek, ordered by preference and
limited to two rows. A preferred or sole saved binding gives a `linked` hint. Two
ordinary links give `ambiguous`. No saved link gives `unbound`. Changed signatures
and components with possible inherited locations need `review`. A sole web destination
or an empty definition has no preview.

For several targets the host returns only directly linked target IDs. One indexed
statement visits the current targets, up to 64 per definition. It compares the stored
signature with the current target. No path leaves the store in this summary.
An inherited worktree, a moved folder or a choice of copies needs a fresh resolution
after choosing a target.

This read never probes a checkout or installation. To use a link, pass the displayed
scope, resource ID, revision, target ID and binding ID to the [host](../../../../apps/library/src/main/resource-library.ts)
through `api.open`. Use the returned inspection destination or native review.
If the choice changed, return to the resource and resolve it again.

## Choose and repair

1. Call `list(ref)` for a target. A sole target can be inferred. A projected view
   carries its repository binding ID, revision and source reference. Its location
   points to the component. Editing that source affects all projects using the
   checkout. A separate component binding grants access only to the chosen part.
2. To find consumers of an exact location, call `identify(scope, location)`.
   To locate a moved object, call `discover(ref, approvedRoot)`. Follow `next`
   even after an empty page. Review a candidate before using it. A normalized name,
   Git marker or branch can suggest a match. Only the recorded object identity
   earns the previously bound label. Return a fixed matching reason to the assistant.
   Compare component suffixes only inside the approved root. Call `match(ref, location)`
   before proposing an edit. A matching address alone can be a replacement. A matching
   object elsewhere can be a move. A verified component of an existing repository can be
   selected by the inherited ID. Matching never moves a binding or changes its preference.
3. Call `plan(edits)` with up to 32 edits. Review the pinned edits and aligned
   evidence. Use `replace` with the saved ID and revision to repair a selection,
   `prefer` for a device default or `remove` to forget the association.
   Submit only the plan ID to `apply`. The service rechecks access, revisions and
   identity and commits accepted changes in input order in one SQLite transaction.
   Read each outcome. Retry a lost response or approved failed items with the same
   plan ID. Saved, removed and stale items retain their outcomes. A changed selection
   needs a new review. After expiry or process loss, list current bindings first.
4. Pass the original target reference and optional binding ID, branch or full commit
   to `resolve` immediately before the action. An explicit ID must still belong to
   that target or its source repository. A component preference takes priority over
   an inherited default. Without an explicit choice, one direct component can serve a
   partial checkout if all inherited locations are missing or verified duplicates of
   the direct location. A branch or commit constraint must also hold. On ambiguity
   or an incomplete search, list choices and select a specific ID. Only `ready`
   supplies an actionable location. The host owns final approval and opening.

## Identity and limits

[Filesystem checks](locations.ts) require an absolute local path outside profile
storage, up to 4,096 characters and 96 components. Each component must be free of
links. Projected children must stay on the root device. Regular files must have
one hard link. The device, inode and birth time identify an object. Filesystems
without usable object IDs cannot supply this evidence. A Git directory adds its
own identity. A gitfile adds its identity and a digest of its bounded contents.
Linked checkout details require an independently bound, current main checkout
of the same repository in the same scope. Git configuration, hooks and ordinary
file contents are ignored. Branch and commit constraints require readable supported
metadata.

A projected child gains independent identity evidence on first verified use.
Preference changes preserve it. Reviewing a replacement root starts a new
generation. A missing or replaced child cannot select its parent.

## Cost and continuation

[SQLite](store.ts) indexes both directions, the preferred row and known object
identities. [Lookup](lookup.ts) combines two ordered seeks for direct and inherited
bindings, each reading up to 25 rows for 24 results. An explicit task and a default
use point lookups even beyond the first page. A constrained search with unexamined
choices cannot claim uniqueness.

Reverse identification first pages exact bindings. An empty final direct page
also reads the first inherited page without another user action. Up to 32 indexed ancestor
lookups find the next repository, including different repositories at one path.
Only the repository ID goes to the authorized reader. It seeks resources referring
to that repository, including projects never opened here. Each step examines up to
16 resources with at most 64 targets each, then verifies up to 24 relevant components.
It resumes at the next repository at this ancestor before moving to its parent.
A dense page can be revisited at its
saved offset. The reader versions its own cursor. Scope edits invalidate local
binding continuations. Retired bindings release child evidence in batches of
128 on subsequent writes.

[Discovery](discovery.ts) retains directory iterators. One step examines at most
48 entries, advances up to 16 more levels and returns at most 24 suggestions.
Per candidate, metadata reads are limited to a 4 KiB gitfile or a 1 KiB HEAD,
128-byte loose ref and 32 KiB packed-ref file. Hidden entries and private names
are excluded. An unreadable subtree or an exceeded path limit marks the scan
incomplete. Changes to the active frontier require a fresh scan. Results are
observations of a changing filesystem and cannot establish uniqueness.

[Handles](handles.ts) expire after five minutes. A directory scan consumes its
continuation. Start a new scan to revisit earlier folders. Lists and reverse
lookups can revisit a position after rechecking the scope and binding version.
Each session retains at most four active scans, 64 list positions, 64 reverse positions
and 32 plans. A new handle can evict the oldest of its kind. Closing the service
releases directory handles and discards pending reviews.
