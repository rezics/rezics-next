# Subject community consumer

`withComposedCommunity` reads only the existing composition's `subjectThreads` leaves. Web's
`CommunityList` passes each admitted node to `SubjectCommunityRegion` inside the existing Subject
community, refresh and verification contexts. The shared adapter applies equally to work, character
person and organization pages; it never infers a placement from a title, Semantic Context or Realm membership.

## Citation and action projection

Preserve the admitted first-post review citation as immutable score context, independently of the author's current
vote. Mount reactions only when native counts and an explicit viewer slot are both supplied. Reply, reaction,
watch and overflow controls bind the exact Content viewer and target; the existing reaction engine and contribution
destinations stay shared across Subject kinds. Thread creation has its separate explicit native
[entry admission](#creation-entry), and a row cannot confer it. Missing authoritative activity fields remain
unavailable rather than zero.

The [core-page audit](../../../../../../docs/research/page-needs-api-render-audit.md) is supporting source evidence;
these fields and mounted controls do not establish native execution or rendered, accessibility or publication
acceptance.

Decision: Subject pages receive Access public-identity through `pages.read` `readPublicAccountByAgent` and one shared accounts-ids batch, including native cards; live identity, null unknown and evidence-backed deletion stay distinct, card leftover fields are not identity, and attribution is not command authority. Native/browser acceptance stays with Threads.

Decision: receive the existing `subjectHref` re-export from `load-subject` through ordinary Subject typing. Existing canonical, reader, disclosure and query/language assertions stay; no extra helper, story or walk.

Decision: a title-only Subject invitation reports that details are not available yet; it does not ask readers to add facts or imply creation authority.

`CommunityRegion.request` retains the exact response's request, including the original opaque cursor.
`CommunityDisplayContext.source` retains the native Subject partition, epoch and position; Realm place
metadata retains its Space and head revision. `CommunityThread.rowKey` distinguishes duplicate
occurrences locally, while `position` retains array order. Neither field is command authority.

A failed continuation retries that request. Native `invalid_cursor` or `stale_cursor` responses require
a deliberate first-page restart. Sparse successful pages keep Next. Replaced readings remove their
cards and controls together and reject queued clicks; keyboard focus returns to the region heading.

Decision: show independently disclosed recorded citation IDs, units and vote revision even when historical
question labels and scale are unavailable; current review question metadata never fills that history.
A native review target identifies the reviewed Subject independently of the current page's Subject.
Supplied immediate-parent context uses the existing public reply presenter. Missing counts remain unknown.

## Creation entry

A supplied Board travels as one exact `board` operand through the Subject page URL, the page read target, the
composition `subjectThreads` leaf and the native `/v1/subjects/{id}/threads` query. An ordinary Realm Discussion
request carries the Realm and Subject. Its native `entry` can select the Realm's posting destination, whose identity,
Realm and discussion purpose must agree with the response. Global discussion and review requests without a Board
receive `not_selected`. Subject review and discussion tabs follow the open composition read.

The full Realm Discussion view presents its native posting action above the discussion list, including in an empty
window. The same row mounts Library's existing Follow control for the canonical Subject. Discussion rows link
directly to their threads. The Subject discussion URL retains its Realm, node and cursor. The composer opens with
that regional return and displays its originating Subject separately from optional references. The composer
checks that the return is for the same Subject's Discussion view and that its Realm matches the loaded
destination. It publishes through `POST /v1/threads` with `realmId`, `subjectId` and optional additional
`subjectIds`. The native command resolves the current Realm destination and includes the canonical Subject.
The composer uses the loaded destination for existing attachment reservations and posting-interval advice.

Each native state renders distinctly:

- `concealed`: posting is unavailable and the region offers no creation control.
- `unavailable`: the entry was not admitted; the region offers a retry of the same request.
- `current` with `allowed`: a link opens the composer with the Subject and the regional return.
- `current` with `sign-in`: sign-in returns to that same composer link, so the preset and return survive.
- `current` with `denied`: a denial notice and no control.

A ready response that lacks the explicit `entry` for a supplied Board, or carries a mismatched identity, is
unavailable. The composer and thread command check current authority.

Preserve the complete originating Subject region URL, including its cursor and Realm/node context, as the return target through admitted Board entry and sign-in.

Creation acknowledgement carries that original region inside the existing thread `boardReturn` address.
The thread reader offers a direct return to the region while its Board reading remains current; redirects,
replies and pagination retain the same address. Changing the originating URL retires the mounted community
reading until a new source observation arrives, even when its full-list destination stays the same.

Decision: bind each mounted region to the shared browser observation and its exact composition query; use cached
external-store snapshots for standalone ReviewList/ThreadList mounts, returning that same cached value for client and
server reads until a subscription fires. Selection changes go through Commerce's shared
`useSyncExternalStoreWithSelector` on that same store. Origin away is fenced by sourceCurrent/isCurrent, never by pairing
that fence into getSnapshot. Fetching, invalidation and equal successful source replacement retire the old reading before
a queued click can use it. Account exposure applies to reader-bound sources. A signed-in browser can load an
anonymous public composition whose rows and continuation stay available through exposure refreshes. Standalone
lists without a source observation key treat equal descriptors as one visit.

The exact showcase `community.source.subjectId` / `community.board.id` pair is passed in the Subject URL as `board`.
An explicit Global Board read prepares the current viewer just like a Realm read; ordinary unselected public reads
remain anonymous. Navigation carries the supplied preset and regional request, while native Subject/Realm/Board/Access
observations remain in their readings and the composer obtains its own current admission. No authority is serialized
into sign-in or return addresses.

Decision: community return uses the existing Subject/community and Library visit validators for locale, source
address, node, cursor and fragment; the supplied Board operand stays on that source address. Search's return
producer is not served.

The seeded participation walk runs with
`bun --smol services/auth/scripts/dev-stack.ts walk -- bun --smol apps/web/scripts/vndb-seeded-journey.ts`.
It consumes the wrapper's published Subject/Board pair, follows actual author links, reads durable native effects
independently, and records the exact profile occurrence return. The walk owns its stack through the existing runner.

Decision: remote placement forwards the original launcher `GOAL_TASK_ID`, `GOAL_ATTEMPT` and
`GOAL_ACCEPTANCE_REQUIRES` into that walk command without rewriting recorded argv. Walk stacks cap OpenSearch at
128m without mmap, give Postgres 384m and OpenSearch 768m docker ceilings so volume file cache cannot fill the 6 GiB
run slice, and start Kernel HTTP without bun --smol and without `--watch` so catalogue subject create has heap.
Waiters stay --smol. Native Auth and Kernel stay up for persona/seed;
Web, Auth pages, Playwright and the one-worker pool start after seed, with issuer JWKS forwarded through native Auth
until the pages bind. A failed seed reports the public HTTP status, code and type. The runner emits allowlisted
Import Catalogue diagnostics and retains the full stack log in the private walk directory. Anonymous locale
and viewport captures share one Chromium with separate contexts. The signed-in session uses a second browser.
Concurrent remote-check walks share `/tmp/rezics-walk-stacks` and skip Docker-published or already-allocated slot ports.
The walk restores only the launcher's pinned archives onto `/srv/rezics-check/datasets/dumps/downloads`, then extracts
under the dump-cache lock on the host before the run slice so seed neither downloads a rotated VNDB file nor extracts
archives inside the 6 GiB memory cap. Incomplete archive transfers resume.
A restored extraction that matches the pin timestamp is reused without hashing the archive, and the pin marker is
written when missing. Sequential dump-table reads drop-behind and reclaim only inactive file pages. Walk and start
parents keep Kernel, Postgres and dump modules off their waiter graphs; walk setup skips Kernel catalogue composition
and the Auth host writes frontend bindings after assemble. The walk parent sets `REZICS_WALK_SMOL` so database/search/setup use bun --smol,
leftover Docker teardown never throws, and each walk/seed/browser phase asks the slice to reclaim inactive file cache.
Launch the walk itself with `bun --smol` so the parent module graph shares that heap.
`persona` reuses the host-written `seed.env` rather than assembling a second Auth+Kernel composition; issuer forwarding
keeps POST bodies so seed sign-in reaches native Auth. The walk `start` waiter runs under bun --smol and fails if Host or Kernel exits before the walk
signal, reprinting the stack log on start death and on a failed journey; Playwright and the Kernel client are imported only after seed.

Decision: existing summary-family, current-visit, entry-return and contribution-actions host tests pin this journey;
no extra stories. Region unit tests live in `subject-community-entry-region.test.ts` so Bun transpile does not share
an output path with the render test. The seeded walk's VNDB release scan must fit the pinned dump; importer fidelity tests pin those
table budgets and the contract overflow error. The live ESM source-set owner binds itself into History so catalogue
create shares the command maps that Subject writes began.

Decision: the retained showcase client registration includes developmentPersonalListScopes while the importer stays
import-only; Accounts owns JWKS startup, and this walk covers unsigned paths until that lands.
