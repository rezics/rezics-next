# Owner-wide progress discovery

This document owns the private owner-wide index of native Library progress sessions and the historical
meaning shown on the exact Subject index.

Decision: Owner-wide progress discovery follows `(started_at DESC, session_id ASC)` and excludes retired sessions; it allows one typed state, profile, or mode filter at a time, optionally combined with an exact subject, so each bounded page has a native seek index.

Decision: Inclusive request pricing counts every statement, plan row/block, and wire byte on the authenticated Kernel pool; fixture seeding and suite shutdown are accounted separately.

The Library destination selector opens the account's Reading progress index at the localized
`/library/progress` address for signed-in readers admitted to `progress_session.list`. On phones the selector
shares the existing row with pinned Collections. An exact record returns to its index selection. The account
index links back to Library when the reader can list entries and to Home otherwise.

## Native read

`GET /v1/progressSessionDiscovery` accepts optional `subjectId`, `state`, `mode`, `profileId`, `limit`, and `cursor`
query fields. `subjectId` is an exact native identity selected by the bounded, disclosed Subject picker. The route does
not turn free text into a private Subject scan. The only progress filters are native session state (`active`,
`completed`, `abandoned`), native mode (`scalar_amount`, `cursor_position`, `completed_units`), and the exact retained
profile ID. At most one of state, mode, or profile may be supplied; any may be combined with `subjectId`.

Web groups current profiles by the localized work types that accept them. A shared profile gives one choice
with the associated type names. Earlier profile identifiers remain available from the profile lookup.
Searching by title, pasting a Subject link or entering an exact Subject identifier requires choosing an admitted
preview. Repairing a bad link changes only the rejected field and keeps the other valid history positions.

The default limit is 20 and the maximum is 50. The seek query fetches at most one lookahead row, returns at most 50
sessions, and keeps repeats as separate session IDs. Its order is stable across pages. A readable retired session is
omitted, matching the existing ordinary session reader; no retired count is inferred or disclosed. Empty owner results
and empty filtered results are separate Web states.

The sealed cursor binds the account, authentication epoch, request origin, locale header, complete filter predicate,
order, partition epoch, owner discovery generation, and exact `(started_at, session_id)` seek tuple. It expires after
15 minutes. Predicate mismatch and foreign cursors are invalid; expiry, partition change, or an owner-generation change
is stale. A continuation never drops its predicate. The generation check makes inserts, deletes, ownership or subject
moves, state/mode/profile changes, and order corrections invalidate the old cursor before a deleted anchor can skip a
row.

The migration installs statement-level generation triggers on the native session table. They advance once per touched
owner per statement for create/delete and for updates that change owner, subject, state, mode, start time, or retained
profile. Existing rows begin at generation zero without a history scan; the migration and trigger installation are
the completeness boundary for subsequent changes. Account erasure deletes the generation row in its own bounded
owned-graph phase. No events or background repair are treated as the source of currentness.

The list read uses the authenticated current account snapshot and native `progress_session:list` admission. After
hydration, the route rechecks Subject disclosure and the owner/partition generation before returning the response.
Changes during hydration fail as dependency unavailable or stale; they do not produce a mixed page.

## Response and disclosure

The response includes `viewerState: "signed_in"`, up to 50 exact native session occurrences, and an opaque `next`
cursor or `null`. Each occurrence carries its existing mode, retained values and measures, lifecycle state, revision,
timestamps, safe disclosed Subject/version summary when available, retained-profile presentation, and `allowedActions`
for open, edit, complete, and abandon. Action reasons distinguish a non-active session from missing authority. A
readable private session remains visible with unavailable work context when its Subject is concealed or unavailable;
concealed Subjects have no title, cover, badge, or destination link.

Presentation uses one bounded batch of current Subject summaries and one batch for the distinct retained release
digests in the page. Historical meaning comes from the session's exact accepted profile pin. Current recording
admission is reported as unavailable in this discovery response; the index does not substitute the current Entry or
rewrite old meaning. Missing or invalid retained releases are unavailable, unpinned legacy sessions remain unknown,
and neither condition hides native quantities. A failed list dependency is not reported as an empty list.

`allowedActions` is display guidance. Row navigation uses the exact session ID and the existing native editor. Complete
and abandon continue through the existing command receipt and revision checks, which re-evaluate current authority and
the exact occurrence. Uncertain acknowledgements retain the original command key and operands; discovery never starts
a replacement session or command to resolve uncertainty.

## Bounded work model

For a page size `S` (`1 <= S <= 50`), native discovery returns at most `S + 1 <= 51` session rows. The index uses one
generation read and one indexed keyset query in the listing snapshot; final currentness uses one generation read in a
second authenticated snapshot. The selected SQL branch is one of eight fixed owner/subject/state/mode/profile
predicates. There is no owner-history reread and no per-row session detail request. Session measures are already on the
native session row and are capped at eight per session.

Hydration receives no more than 50 facts. At most 100 distinct original Subject IDs are derived (two per session).
Current Subject disclosure follows the existing bounded batch helper: it reads original and first redirect identities,
then verifies the same bounded identity set, never more than 200 IDs total. Access evidence is prepared and checked for
at most those 200 IDs per pass. Subject/edition summaries, media references, and source fences use their existing
partition-grouped bounded readers; disclosure and image checks remain required. Retained presentation loads at most
50 distinct release digests in one lookup. All batches are capped before serialization; no request performs detail
polling per session.

The focused native scale case seeds separate owner libraries at 64, 512, and 4096 sessions and captures the complete
authenticated request on the Kernel pool. It bounds the request at 128 SQL statements, 1024 plan rows, 256 blocks, and
1 MB each for SQL request bytes, SQL response bytes, and serialized response. Statement count, wire bytes, SQL rows,
plan count, and response bytes must stay constant across the scales; block growth is capped at 32 over the 64-session
case. Each request returns 50 hydrated sessions, performs no progress-graph writes or background SQL, and uses one
backend. The separate admin pool seeds each growth step in one insert and runs `ANALYZE`; those setup statements are
outside request pricing. The read has zero progress cleanup work, and the test database closes once after the suite.

## Page

`/library/progress` is designed to open with the signed-in owner's full readable session list. It provides exact Subject
search, one typed filter, filter removal, an explicit reset to owner-wide discovery, bounded continuation, separate
empty states, retry, stale-continuation recovery, and signed-out/account-retired/dependency-unavailable states. Address
and query identity include the full predicate, cursor, viewer, locale, and origin generation. Late responses cannot seed
a new predicate. Controls are labeled, wrap long names, announce loading, preserve keyboard focus, and retain the
existing minimum phone target size in all locales.

Web uses the 20-session page from `KernelClient['progressSessionDiscovery']['get']` for owner-wide and typed-filter
reads. For one exact Subject without a progress filter, request `presentation=FULL` on `progressSessions.get`
for the same retained meaning on each session and measure. Recording advice stays unavailable. The independent
`view=FULL` selects Subject summaries. The [Subject page](../../../services/kernel/src/library/cost-progress.md#session-page)
keeps its cursor and adds at most two release batches plus a final owner check.
Both paths use the current request's credential and UI language. A failed discovery dependency
shows retry, a refused list shows the denial, and a rejected credential shows sign-in. These responses carry no rows.

A stale continuation retries once at the first page with exactly the same predicate and announces the restart.
A cursor the native route rejects as invalid remains an address correction. Applying or removing any filter starts
from the first page. An explicitly selected Subject whose display summary is withheld remains bound until the reader
clears or replaces it. The page does not reveal its unavailable title or link.

The page renders the API's retained session meaning, quantities, state, and action availability. It links each row to
its exact native editor route and uses existing creation admission for new sessions. It does not group repeats, fetch
details in a per-row loop, or duplicate editor and recovery logic.

## Focused verification

The native HTTP route and growth bounds are covered in `services/kernel/test/library/progress-http.test.ts`. Web
address and stale-response behavior is covered in `apps/web/tests/progress-address.test.tsx` and
`apps/web/tests/progress-index-current-origin.test.tsx`. The owner discovery journey uses the ordinary route in
`apps/web/src/stories/library/activity/progress/library-progress.stories.tsx#OwnerDiscovery` at both catalogue widths. It applies a state filter, continues by
keyboard, verifies focus on the Sessions heading, and opens the exact session and Journal.

The typed-client regressions use the installed Eden client and bounded HTTP fixtures. Measure native histories at 64, 512
and 4096 sessions, including complete caller cost. Web owns the seeded interface review.
