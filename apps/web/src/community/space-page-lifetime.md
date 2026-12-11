# Space and Realm page lifetime

Each original route read captures the expected QueryClient session observation before it starts. The server action
returns a serializable `readerOrigin` from the same `prepareSession` call and credential passed to the unchanged native
read. The client compares that origin with the captured expected reader. An absent subject remains unidentified; the
current browser session is never copied onto a response to make it appear valid. Anonymous reads remain anonymous.
The envelope contains no bearer, access token, seal or raw CSRF value. A read-only signed-in session with a null CSRF
value remains eligible when its subject matches.

The page query cache stores `{ page, admission }`, and the route loader returns the same admission with the page. This
keeps the original read identity and actual reader origin through route serialization, query dehydration and hydration
into a separate browser QueryClient. The runtime reconnects there by comparing the serialized actual origin and
expected session fields with the hydrated session. Source IDs, generation counters and the CSRF digest are comparison
inputs only; none authenticates a reader or proves that a different QueryClient observed every intervening update.
The digest is only used to reject a changed cached CSRF value.

Each original route attempt keeps its own runtime. Before its BFF read, the query function binds the exact Query object,
query key, baseline data-update count and TanStack cancellation signal. Its returned envelope identifies the query
function result, but does not certify what the cache committed. A cache observer records the committed value from the
exact Query's successful update notification after structural sharing, and only when that live Query, signal and one
expected data-update count still belong to the operation. The committed Query data reference and count then remain the
ownership witness; the raw envelope reference is never compared with `query.state.data`.

After each await, the loader checks the original session observation, route abort, exact Query, query-function envelope
and committed data generation. Equal data writes still advance the Query update count and retire the original result.
A synchronous cache subscriber that changes the session, removes and recreates the Query, or replaces its result retires
the old attempt before the loader can return a page or throw the Realm's canonical 307. Structural sharing may retain
unchanged page subtrees while copying the envelope root; this preserves a healthy own commit without accepting another
success, removal or successor Query as its result.

Router abort races the route loader's wait and remains attached to a successfully published page until its mounted
lifetime retires; it does not cancel a shared QueryClient fetch. The attempt is permanently retired on abort, and its
late transport result cannot become that loader's page or redirect. Query-owned cancellation or exact-query removal
can receive one fresh eligible attempt while the route remains active. The replacement check compares the committed
data generation when the original Query still exists, and recognizes a successor Query with installed data or an
active fetch without overwriting it. Recovery is bounded to one retry and required read errors pass through. Mounted
route effects allow one invalidate/refetch for each current route and session observation. They check the current
admission immediately before acting so an older effect cannot invalidate a successor.

A same-QueryClient observer advances its private generation for successful session data replacements (including equal
data), session query errors and removal. Ordinary fetch starts, observer notifications and StrictMode effect replay do
not advance it. A private page admission is retired after any observed generation or session tuple change. A public
anonymous loader may adopt the first successful session refresh when it began from an unknown session; subsequent
observed replacements retire that visit. The Space route can then load its existing session page for a signed-in reader.

Each board and publication continuation takes its own ticket before calling its existing server action. A ticket binds
the page visit, current QueryClient observation, shelf generation, cursor window and actual reader origin. The result is
checked before it changes busy/failure state, merges items, advances the cursor or restarts a list. A replacement
generation can run while an older transport is still pending; the older callback cannot clear its busy state or publish
rows. Board and publication reads retain independent cursors and their existing limits, order, disclosure filters and
subject-summary reads.

Keyboard continuation focuses the first newly admitted visible entry, or the named shelf heading for a sparse page;
moving focus or using a pointer cancels the handoff, and only the accepted current shelf read may announce its result.

There is no current producer for a monotonically versioned native bearer credential that can be serialized with a page
without exposing a secret or adding session work. For example, a same-subject bearer rotation that retains the same
CSRF value and occurs entirely between independent QueryClient observations is indistinguishable from no rotation.
An away-and-back change observed by one QueryClient is retired by its event generation; an ABA completed before that
client begins observing cannot be proven from the final tuple or serialized counters. The implementation does not
claim either missing proof. A future stronger guarantee requires a non-secret monotonic session credential generation
from the existing session producer, which is outside this reader-only contract.

The composed acceptance is authored in `apps/web/tests/space-page-lifetime.test.tsx` and
`apps/web/tests/space-reader-compatibility.test.tsx`; its assertions remain UNRUN under the current execution policy.
It retains actual route loaders, default structural sharing over existing plain cache data, exact successful commit
counts, QueryClient cache notifications, mounted and bounded loader recovery, server preparation and the deferred native
client seam, alongside external equal replacements, observer/fetch activity, rerenders, StrictMode reconnect, initial
public session refresh, null-CSRF reads and the existing shelf limits and serialization checks. The recreated-Query
case captures committed data before removal and installs that same data in the successor. The existing native bounds
remain in `realm-pages.test.ts`, `realm-publications.test.ts` and the read-only `realm-pages-cost.test.ts`.

Private first-render provenance remains unresolved. Serialized comparison fields do not prove the actual cookie or
authorization credential, independent-cache provenance or unobserved credential history. This change does not alter
private server-rendered output, add a trusted generation or raw credential transport, or add preparation/native reads.
The existing `createRoot` serialization cases are not `renderToString`/`hydrateRoot` first-paint proof; the private
first-render producer/SSR contract remains deferred.

## Realm home source boundary

The mounted Kernel home now composes a current viewer observation with its container, presentation and shelves.
Its anonymous observation is `{ state: 'anonymous' }` with sign-in advice. Its signed-in observation carries native
readability, membership episode and participation, plus current entry, management and leave advice. It does not
supply join or claim advice. The installed generated Client declaration owns `home`, `boardShelf` and
`publicationShelf`. Web binds those methods once and maps recent and Board visibility from the installed types;
it does not assemble a substitute DTO. Public exact and lower-bound reply counts stay public; viewer-cohort activity
stays unavailable. Native producer recordings remain with their owners.

Membership and each command require their own explicit composed native advice. Separate standing, participation,
setup or claim reads cannot manufacture that observation. Missing publication support remains unavailable; it must
not fall back to per-publication Subject hydration, another DTO or an endpoint assembled by Web. Legacy fixture
helpers retain their original list reads for stories that still exercise the pre-composed producer.

Decision: connected visit, membership, publication and space-page lifetime tests are the fewest that pin the
supplying-shelf journey, once-only completion, observer-chatter bound and disposal; no extra stories.

Decision: a same-source admitted Home refresh is a new page under the original admission. The visit admits it by
source identity only when nested observation actually changed, remounts neither membership nor publication hosts,
and resets both shelf windows. One accepted command stores one acknowledgement; the original host invalidates the
route once and does not refetch, poll or renew the command. An equal page envelope, in-place mutation, or changed
heads, account, credential, route or operations still retires that visit.

Decision: the page lifetime notifies connected hosts only for session replacement and for the owned query's committed
success, error, setState or removal; observer add/remove and fetch-status chatter do not increment the visit or
recreate membership/publication drafts. Visit and lifetime tests dispose their Happy-DOM window, router, root and
QueryClient per case so fixture, response and subscription lifetimes stay inside the check wrapper's 6 GiB cap.
Connected visit, membership, publication and space-page lifetime tests pin the supplying-shelf journey, once-only
completion, observer-chatter bound and disposal; no extra stories.

The prepared consumer checks the carrying Space and Realm heads, active lifecycle and selected media and rules
revision before presenting them. Native concealment may retain an empty optional presentation even when a selected
reference is set. Orphan identity remains readable when the native read permits it; its governance stays read-only.
The original heads and selected references survive route serialization alongside the native observation.

The route lifetime captures the exact page, container, native source, lifecycle, presentation and observation
references before mounting. Value snapshots also reject in-place changes. An outer page copy, equal nested
replacement or removed observation cannot transfer a response into that lifetime. The injectable rendering boundary
uses the same source comparison and retires old pages permanently. A fresh same-source response resets both shelf
windows and keeps the outer membership and publication completion hosts. Credential, locale, route and operation
replacement also require a fresh response. Existing route
admission remains required for session-cache generations, pending continuation tickets, lifecycle retirement and
hydration; this local boundary supplies neither native viewer currentness nor private first-paint proof.

## Selected shelf return

Decision: Realm and carrying Space routes consume only `node=boards|publications` and that shelf's opaque `cursor`; a row fragment restores eligible focus, while the other shelf retains its own reader and focus owner.

The selected return window is read once through the existing shelf reader, replacing that shelf window without
refill or a scan of earlier pages. Row links quote the cursor that actually supplied their row, rather than the
next frontier. Publications use the existing Subject `via` return; Board entry and thread creation use the
existing `returnTo` validator. The existing Board reading history state carries that admitted return through a
thread and back. Neither address supplies command authority. Original Subject-region Realm/node/cursor returns
continue to use their existing consumer.

Only supported public route locators are forwarded by outer follow, membership and claim call sites. Auth's
existing server login return consumes these addresses; its short-lived recovery cookie remains query-free.
A recovered consumed login callback can therefore restart at the carrying page instead of restoring a cursor.
No browser storage, private command operands or automatic participation are added.

A fresh same-source page resets both shelf windows and keeps the outer membership and publication hosts. Changed shelf source, account,
credential, route or frozen state retires its pending return effects before replacement render. A late read may
not navigate or move focus after retirement. Missing, denied and stale windows keep the native shelf's explicit
retry/restart controls; focus restoration never takes focus from an intervening user action.

Decision: the outer Space visit consumes the existing `RealmMembership` and `RealmShelf` completion receipts and
restores keyboard focus synchronously only to the same admitted Realm, node, cursor window and connected selected
region while both receipt predicates and the page lifetime remain current; otherwise the command host keeps its local
focus and recovery. Membership completion stays on the header control. Hydrated standing remains visible before the
membership caller is command-ready. Board start-thread uses mounted create advice only for a known signed-in subject;
unknown, unavailable, and signed-in-without-subject visits render no composer entry. `RealmCommunityBoards` is the one
shelf mount and presents native recent discussion prefixes when the home or board shelf admits them. Those two edges
are pinned in `realm-participation`; no new stories.

Realm and Space Home render the admitted recent-discussion snapshot through FeedResults, ContentItem and
FeedActionBar. The Board shelf uses the same content row and actions at compact density. Board and Realm Home
use the same desktop content and About columns. The public comment link keeps the supplying Board and Realm
return, and opens the thread's posts heading even when composition is unavailable. The exact thread reaction
target, as-of counts and viewer advice come from the selected native recent snapshot. A keyed current visit
retires vote and share feedback when the source or session changes. The browser performs no per-row hydration.
The Readers Across Languages stories use the same discussion on Home, Board and thread to verify this contract.
Realm Home passes the selected native pin advice to the card's trailing moderation menu. The existing
confirmation, command and readback bind to the exact discussion and opening revision. Realm reports open
from the About column when the current viewer can read that queue. Readers Across Languages exposes the
moderator Home under its example Realm and under Realms → Moderation → Content Cards.

Decision: an unavailable Realm shows its own state and never substitutes Global boards or publications.
Decision: the VN Realm catalogue-to-community walk derives Subject identities from seed results and opens a public visual-novel Realm created through the documented Space/Realm/Board/publication commands when `seed:dev` still publishes only a Global Board.

## Application capability boundary

Decision: the Space/Realm visit consumes explicit session, presentation, navigation, follow and bounded reading
capabilities constructed by the existing route/session host; retain the frozen lifetime and supplying-shelf outcome
assertions and add only a focused supplied-capability regression, without new stories.

`contract/visit.ts` owns the consumer vocabulary. `session/community-application.tsx` binds the existing browser session,
router address, locale, shell heading, media URL producer, resource-access link and authoring departure boundary.
Library's `adapters/community-follow.tsx` mounts its existing follow owner; Search's public
`subject-visit-navigation.ts` builds the publication handoff with its existing canonical Subject and return helpers.
These are presentation and navigation capabilities, never permission inputs. The host starts no session store,
renderer, native client or authority engine. Ordinary Space/Realm routes and standalone mounts use this same binding;
the Community view takes an explicit application value and imports none of these private producer implementations.

Content's `adapters/visit-reading.ts` binds existing generated Home operations or the existing BFF shelf/publication
operations. It retains the credential captured by each sender and the native language chain. A continuation performs
one explicit physical page read. Board and publication windows remain independent, sparse and ordered; unavailable
Realm carriers never fall back to Global, and unpublished command preparation remains explicitly unavailable.

`application/publication-completion.ts` owns the existing acknowledgement-to-refresh handoff. A saved receipt creates
one refresh intent; only that intent's current admitted continuation and a committed render deliver completion once.
`space-reading.ts` owns admitted return coordinates and the outer supplying-shelf handoff. Both completion predicates,
the current page admission, matching route, eligible focus intent and connected supplying region must still agree.
The original admission, exact Query commit, equal replacements, ABA observation, locale/source/credential retirement
and uncertain command occurrences retain their existing owners and guards. The capability binding changes none of
the lifetime proof limits above.

## Public page composition

The Realm name is the page heading when a Realm is available. Its description belongs in About. A standalone
Space uses its own title and summary. Starting a discussion, joining and managing a subscription are actions in the
header. Public catalogue, Board discussion prefixes and publications share a heading hierarchy and local section
movement that does not replace the admitted route or its shelf cursors. Management has a separate entry and focus
boundary; closing it keeps existing controllers mounted under hidden/inert. Selected forms, lifecycle commands and
all currentness checks retain their native owners.

Show Join to visitors who can ask to join. An anonymous activation opens the shared account dialog with the
current page as the return address. Follow is in the header's [More actions menu](../../../../docs/development/feature-design.md#shared-interface-components).
A confirmed follow shows a bell between the discussion and membership actions, with discussion notifications and
Unfollow in its menu. A current join settles independently of the follow that the same workflow supplies. After join,
refresh only the current reader's exact carrying-Space follow with up to four point reads. Explicit unfollow
remains authoritative. The composed Readers Across Languages stories cover the anonymous action dialog, independent
follow and unfollow, and a join whose follow appears after membership.

The source design reads this document, `my-realms-lifetime.md`, the current `realm-home-header.tsx`, `space-page.tsx`,
`realm-community/boards.tsx`, current-entry types and route stories. Current source supersedes historical hero
captures. This source window defers acceptance, browser rendering and captures to the dev verifier. The worker
submits only the required Web workspace typecheck.
