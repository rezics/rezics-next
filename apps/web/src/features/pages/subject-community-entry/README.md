# Subject community consumer

`withComposedCommunity` uses the existing composition's `subjectThreads` leaves. On an explicit
`reviewPlace` visit the public template supplies the review node and limit. Discard the Global preview.
Read the current visitor's Content threads for that Subject and place with the private filters and cursor.
Validate the returned context and creation advice against the same request. Web's
`CommunityList` passes each admitted node to `SubjectCommunityRegion` inside the existing Subject
community, refresh and verification contexts. For a Subject Overview or full Reviews it selects
[ReviewSection](../review-section.tsx) across work, character, person and organization pages.
The node's request identifies the place. Titles and Realm membership confer no access.

## Subject-wide community

The ordinary `/discussion` route follows the [Subject community layout](../../../../../../docs/capabilities/catalogue/community.md#subject-discussion-and-questions).
The Realm directory and the feed each retain an independent opaque cursor. An expired cursor restarts the affected window;
an [empty successful window](../community.md#general-discussion-and-questions) follows its own continuation
while preserving the other list. Current viewer changes retire the previous route
reading before displaying another viewer's cards. Related Realm visibility and feed membership come from Community
and Content. Editors configure the Realm sources in the Subject's Discussion view.

On reading overviews, show the Questions link only beside a ready Global Discussion preview for the same
Subject. An empty first window still offers the link. A missing, retired, failed or scoped read supplies no
Questions link. The Subject navigation keeps Discussion and never marks it current on the Questions page.

The `/questions` route reads the same subject feed with the question filter. The related Realm's Ask link selects
that exact place for creation. The scoped Content read supplies current creation advice while Questions continues
to list all directly related questions visible to the reader. Creation carries the canonical Subject and restores
the originating window after sign-in or publication.

Quotation cards open the existing quotation reader at their exact `schema:Quotation` identity. The Subject's
`/quotations` companion lists its admitted quotations. All three destinations share the same Subject address.

## Citation and action projection

Preserve the admitted first-post review citation as immutable score context, independently of the author's current
vote. Mount reactions only when native counts and an explicit viewer slot are both supplied. Reply, reaction,
watch and overflow controls bind the exact Content viewer and target; the existing reaction engine and contribution
destinations stay shared across Subject kinds. Thread creation has its separate explicit native
[entry admission](#creation-entry), and a row cannot confer it. Missing authoritative activity fields remain
unavailable rather than zero.

Decision: Subject pages receive Access public-identity through `pages.read` `readPublicAccountByAgent` and one shared accounts-ids batch, including native cards; live identity, null unknown and evidence-backed deletion stay distinct, card leftover fields are not identity, and attribution is not command authority. Native/browser acceptance stays with Threads.

Decision: receive the existing `subjectHref` re-export from `load-subject` through ordinary Subject typing. Existing canonical, reader, disclosure and query/language assertions stay; no extra helper, story or walk.

Decision: a title-only Subject invitation reports that details are not available yet; it does not ask readers to add facts or imply creation authority.

`CommunityRegion.request` retains the requested address and its opaque cursor.
When the selected full list follows an empty page, `contentCursor` records the exact native address
that supplied its rows. A failure keeps the last attempted request for retry.
`CommunityDisplayContext.source` retains the native Subject partition, epoch and position. Realm place
metadata retains its identity, current title, head revision and visibility. `CommunityThread.rowKey` distinguishes duplicate
occurrences locally, while `position` retains array order. Neither field is command authority.

A failed continuation retries that request. Native `invalid_cursor` or `stale_cursor` responses require
a deliberate first-page restart. Empty pages follow the [bounded list rule](../community.md#cost).
Replaced readings remove their
cards and controls together and reject queued clicks; keyboard focus returns to the region heading.

Open Post details from the review’s More menu to see disclosed citation IDs, units and vote revision even
when historical question labels and scale are unavailable. Current question metadata never fills that history.
A native review target identifies the reviewed Subject independently of the current page's Subject.
Supplied immediate-parent context uses the existing public reply presenter. Missing counts remain unknown.

## Creation entry

Scoped Discussion composition reads the exact Subject and publication place. It presents native posting advice
above its list, including in an empty window, and mounts Library's existing Follow control for the canonical
Subject. Discussion rows link directly to their threads. The scoped URL retains its Realm, node and cursor.
The composer displays the originating Subject separately from any optional references. It checks that the return
is for the same Subject and that the Realm matches the loaded place. The native command records the readmitted
publication place, primary Subject and any additional Subjects. Attachment reservations and posting intervals
are scoped to that place.

Each native state renders distinctly:

- `concealed`: posting is unavailable and the region offers no creation control.
- `unavailable`: the entry was not admitted; the region offers a retry of the same request.
- `current` with `allowed`: a link opens the composer with the Subject and the regional return.
- `current` with `sign-in`: sign-in returns to that same composer link, so the preset and return survive.
- `current` with `denied`: a denial notice and no control.

A response with missing or mismatched advice leaves creation unavailable. The composer and thread command check
current authority. The thread reader carries the admitted Subject return through redirects, replies and pagination.

Decision: bind each mounted region to the shared browser observation and its exact composition query; use cached
external-store snapshots for standalone ReviewList/ThreadList mounts, returning that same cached value for client and
server reads until a subscription fires. Selection changes go through Commerce's shared
`useSyncExternalStoreWithSelector` on that same store. Origin away is fenced by sourceCurrent/isCurrent, never by pairing
that fence into getSnapshot. Fetching, invalidation and equal successful source replacement retire the old reading before
a queued click can use it. Account exposure applies to reader-bound sources. A signed-in browser can load an
anonymous public composition whose rows and continuation stay available through exposure refreshes. Standalone
lists without a source observation key treat equal descriptors as one visit.

Creation and reading use the current Realm or Global publication place. Native Subject, place and Access
observations remain in their respective readings. The composer obtains its own current admission.
Community returns validate the locale, exact Subject, publication place when present, bounded cursors and
fragment.

The seeded participation walk runs with
`bun --smol services/auth/scripts/dev-stack.ts walk -- bun --smol apps/web/scripts/vndb-seeded-journey.ts`.
It consumes the wrapper's published Subject/Board pair, follows actual author links, reads durable native effects
independently, and records the exact profile occurrence return. The walk owns its stack through the existing runner.

Decision: remote placement forwards the original launcher `GOAL_TASK_ID`, `GOAL_ATTEMPT` and
`GOAL_ACCEPTANCE_REQUIRES` into that walk command without rewriting recorded argv. Walk stacks cap OpenSearch at
128m without mmap, give Postgres 384m and OpenSearch 768m docker ceilings so volume file cache cannot fill the 6 GiB
run slice, and start Kernel HTTP without bun --smol and without `--watch` so catalogue subject create has heap.
The walk host provisions the developer account and starts native Auth and Kernel. The seed uses those services.
Web, Auth pages and Playwright start after seed. The issuer forwards JWKS requests to native Auth until the pages bind. A failed seed reports the public HTTP status, code and type. The runner emits allowlisted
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
The seed reads the host's `seed.env`. Issuer forwarding keeps POST bodies so seed sign-in reaches native Auth. The walk `start` waiter runs under bun --smol and fails if Host or Kernel exits before the walk
signal, reprinting the stack log on start death and on a failed journey; Playwright and the Kernel client are imported only after seed.

[Subject community entry](../../../../tests/subject-community-entry.test.tsx) checks native policy and
request scope through the mounted review action. The [return cases](../../../../tests/subject-community-entry-return.test.ts)
cover signed-out and Realm destinations. The seeded walk's VNDB release scan must fit the pinned dump; importer fidelity tests pin those
table budgets and the contract overflow error. The live ESM source-set owner binds itself into History so catalogue
create shares the command maps that Subject writes began.

Decision: the retained showcase client registration includes developmentPersonalListScopes while the importer stays
import-only; Accounts owns JWKS startup, and this walk covers unsigned paths until that lands.
