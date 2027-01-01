# Realm page lifetime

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
observed replacements retire that visit. The named Realm route can then load its existing session page for a signed-in reader.

On a public Home, a failed personal read leaves membership unknown. Keep the public discussion links and
show Check membership beside the group identity. Withhold guest sign-in and member actions while the
signed-in reader has only a public result. If a prior personal page retired the public visit, request a
fresh public page once. The reader can then retry the personal read. On keyboard retry, return focus to
the same reader's membership region if they stayed on the same visit and kept focus there. A failure of
the public Home itself uses the route's Try again action. The [routed recovery stories](../stories/realms/membership/realm-home-recovery.stories.tsx)
contrast both failures and follow a member through a failed refresh.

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

The route and credential lifetime cases live in `apps/web/tests/space-page-lifetime.test.tsx`.
They cover public adoption, missing or mismatched private provenance, late reads after credential
replacement, bounded recovery, recreated Query ownership, named redirects and management links.
Address replacement and denied reads live in `realm-claim.test.ts`. The native request bounds remain in
`realm-publications.test.ts` and `realm-pages-cost.test.ts`.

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

The prepared consumer checks the Realm head, active lifecycle and selected media and rules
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

On both Realm addresses, `?view=categories` opens the directory. The category nodes `characters`, `works`
and `concepts` each select one shelf. The separate `publications` node keeps its own destination.
A shelf heading alone can identify its shelf. A row fragment or opaque `cursor` requires the supplying
`node`, and a mismatched heading or row cannot restore focus. For example, `?node=works#realm-works-heading`
opens Works and `?node=works&cursor=next#realm-work-<uuid>` targets a row in that window.
An obsolete board coordinate alone leaves the reader on Home, whether or not the Realm has a catalogue.

When [comparing readings](realm-catalogue-navigation.md#reading-an-entry-with-its-community),
`compare` can hold one plain Works return in the same locale for a different Realm ID and the same
Subject. It cannot contain another comparison. Each shelf owns its native cursor. A different
row drops the comparison. The destination reader must reauthorize the requested window. When the
row is no longer there, offer the current window with focus at its heading.

The selected return window replaces the shelf in one read without scanning earlier pages. Row links
carry the cursor that supplied the row. Management can use a continuation as its return address only
after the current shelf has supplied it. After a membership refresh or view change, management uses
the current public address until that shelf supplies another window. The original completion host
keeps its focus handoff. No return address supplies command authority.

Only supported public route locators are forwarded by outer follow, membership and claim call sites. Auth's
existing server login return consumes these addresses; its short-lived recovery cookie remains query-free.
A recovered consumed login callback can therefore restart at the carrying page instead of restoring a cursor.
No browser storage, private command operands or automatic participation are added.

A fresh same-source page resets both shelf windows and keeps the outer membership and publication hosts. Changed shelf source, account,
credential, route or frozen state retires its pending return effects before replacement render. A late read may
not navigate or move focus after retirement. Missing, denied and stale windows keep the native shelf's explicit
retry/restart controls; focus restoration never takes focus from an intervening user action.

Decision: the Realm visit consumes the existing `RealmMembership` and `RealmShelf` completion receipts and
restores keyboard focus synchronously only to the same admitted Realm, node, cursor window and connected selected
region while both receipt predicates and the page lifetime remain current; otherwise the command host keeps its local
focus and recovery. Membership completion stays on the header control. A start action requires current publication
advice and a known reader for writing. Realm Home uses the admitted discussion snapshot for its feed. The comment
link opens the thread's posts heading, and the conversation links back to its Realm. Reaction and pin advice apply
to the exact selected discussion. A keyed visit retires old feedback when the source or session changes. The browser
performs no per-row hydration. The Readers Across Languages stories exercise Realm Home and its discussion return.

## Application capability boundary

Decision: the Realm visit consumes explicit session, presentation, navigation, follow and bounded reading
capabilities constructed by the existing route/session host; retain the frozen lifetime and supplying-shelf outcome
assertions and add only a focused supplied-capability regression, without new stories.

`contract/visit.ts` owns the consumer vocabulary. `session/community-application.tsx` binds the existing browser session,
router address, locale, shell heading, media URL producer, resource-access link and authoring departure boundary.
Library's `adapters/community-follow.tsx` mounts its existing follow owner; Search's public
`subject-visit-navigation.ts` builds the publication handoff with its existing canonical Subject and return helpers.
These are presentation and navigation capabilities, never permission inputs. The host starts no session store,
renderer, native client or authority engine. Ordinary Realm routes and standalone mounts use this same binding;
the Community view takes an explicit application value and imports none of these private producer implementations.

Content's `adapters/visit-reading.ts` binds existing generated Home operations or the existing BFF shelf/publication
operations. It retains the credential captured by each sender and the native language chain. Board and publication
windows stay independent. A selected shelf follows up to three empty or duplicate-only pages, including after an
explicit continuation. The mounted Home read counts as its first page. Each extra read waits for a visible, online
visit and checks the same shelf and reader. A selected row or cursor returns to its exact window. Unavailable Realm
carriers never fall back to Global, and unpublished command preparation remains explicitly unavailable.

[Publication completion](application/publication-completion.ts) hands the acknowledgement to refresh. A saved receipt creates
one refresh intent; only that intent's current admitted continuation and a committed render deliver completion once.
[Realm reading](realm-reading.ts) returns focus to the supplying shelf using
[admitted coordinates](realm-reading-return.ts). Both completion predicates,
the current page admission, matching route, eligible focus intent and connected supplying region must still agree.
The original admission, exact Query commit, equal replacements, ABA observation, locale/source/credential retirement
and uncertain command occurrences retain their existing owners and guards. The capability binding changes none of
the lifetime proof limits above.

## Public page composition

Both routes lead with the disclosed avatar, Realm name, known member count and About link.
Show two lines of the heading. Home marks it current and lets readers expand clipped names.
Interior headings link to this Realm's localized Home, clearing the selection.
Keep discussion, join and subscription actions in the header, Report in member actions and
authorized management links outside reader navigation. About holds the full artwork, introduction,
rules and admitted schedule. End with one Sources section for the current icon and banner.
Label each disclosed credit by image, even if optional. Omit Sources if neither has a credit.
Home keeps a two-line introduction and the link to disclosed rules with the identity. On a narrow
screen, Reading jumps to the configured reading area below the feed and focuses its heading. Leave the full document, revision and
licence together in About. Keep Home free of image credits at every width. A missing count, avatar
or banner leaves no status message. Keep actionable retries for failed images. Show the actual rules,
their revision and licence or their availability at the rules link target. Other public destinations
reserve no banner space.

Each disclosed schedule Edition opens the [hosted publication chooser](../books/reader/reading.md#chapter-contents-and-publication-selection)
for that exact Subject. The meeting text is guidance only. Readers choose a publication and chapter from
current results. The Edition title also opens its overview, which is the reader's return destination even
when the chooser is empty. Its return link restores the meeting by ID on About. If the meeting has gone,
focus the schedule heading when present. A withheld Edition offers neither link.

On About, a reader who can see the schedule and start a discussion can choose a meeting. Open the
ordinary composer for that Realm with only the meeting ID as extra input. Its existing signed-in Home
read must still admit participation and disclose that meeting. If either changes, offer the link back
to the same meeting on About without opening an editor elsewhere.

Preview the date, any disclosed Edition title, assigned reading and a direct meeting link. The
discussion can reach readers outside the club. Let the writer copy the preview and decide what to
paste. Keep the preview out of draft recovery, title suggestions and publication commands. Returning
to the meeting or switching to another one uses the editor's unsaved work prompt. A refresh of the
same meeting replaces the preview while preserving the writer's draft and submission key.

Following the [forum and reading references](../../../../ref/web/reference-structure.md), place
[Discussion filters](realm-catalogue-navigation.md#linked-discussion-subjects) beside Recent discussions
in public Realms. In a protected Realm, an old link to either directory explains the restriction and
offers Recent discussions. Skip directory reads and return participation and management to Home
without the old filters. Keep admitted Polls and [configured Categories](realm-catalogue-navigation.md#a-community-visit)
available in either Realm. On a complete, empty public Home, place these links in the empty result
instead. Preserve the [discussion continuation and return](realm-catalogue-navigation.md#realm-discussions-and-categories).
For a configured Realm, the reading area distinguishes the complete Catalogue from Publications.
It may preview up to two published subjects already disclosed by Home. Each opens with the same Realm and Home return address.
Never infer catalogue membership, ordering or totals from that selection. Place reading and app links beside
the list when space permits and after it on a phone.

Interior pages mark the current destination among peer links, including after a filter change, a shelf
continuation or a return from a catalogue result. A named menu opens the other group. Keep direct URLs
and modified clicks. Recheck the visit before navigation and the same reader's poll admission before
opening Polls. The Reading menu and its discussion counterpart confer no access.

A current signed-in reader with admitted participation gets a link to `/discussions/new/$placeId`.
The composer and All discussions link back to Home by publication place ID, which can resolve to the
Realm's name. Recent discussion links carry that same localized ID path in `placeReturn` even on named
Home. The thread reader can then verify its publication place before offering a return. For an anonymous
reader, the discussion button opens the shared account dialog with the composer as its return address.
Withhold the action for denied, unavailable or stale observations.

Join uses its own current `realm:join` advice with the `realm.join` operation. A reader may participate
without joining, so a denied Join must explain only that restriction. Anonymous Join opens the shared
account dialog with the current page as its return address.

Follow is in the header's [More actions menu](../../../../docs/design/README.md#shared-interface-components).
A confirmed follow shows a bell between the discussion and membership actions, with discussion notifications and
Unfollow in its menu. Opening discussion notifications dismisses the menu, including during a phone
sheet's opening animation. Closing the dialog returns focus to the current bell.

A current join settles independently of the follow that the same workflow supplies. After join, refresh
only the current reader's exact Realm follow with up to four point reads. Explicit unfollow
remains authoritative. The composed Readers Across Languages stories cover the anonymous action dialog, independent
follow and unfollow, and a join whose follow appears after membership.

## Realm management

Both public addresses lead to the signed-in `/realms/$id/manage` workspace. The ID is the Realm's publication
place. If Home resolves through a name, read that address under a fresh admission and verify the resulting ID
before showing any tools. A missing or reassigned name cannot select a different Realm. The workspace replaces
the public banner and reading links with a compact identity, View Realm and one local navigation list in the
shell rail or phone menu. The default section is Overview. Each section has a bookmarkable `section` value.
Unknown and unauthorized sections stay closed, including on a direct visit.

- Native Home's current manage decision admits Community and Settings with separate schedule,
  appearance and lifecycle tasks. Publishing also requires a configured catalogue. A manager opening
  Publishing before configuration gets a Settings link. Roster, resource access, setup, publishing and
  lifecycle keep their own operation checks. Setup starts only inside an admitted Settings visit.
  Opening a menu starts no editor.
- [Discussion classification](realm-management/discussion-fields/README.md) also checks the current
  feature grant and public visibility. The editor uses the discussion policy revision and works without a catalogue.
- The schedule editor retains up to twelve unsaved removals in the current form. Undo restores
  the meeting ID, date, selected Edition and reading text in place. Removed meetings do not count
  toward the twelve scheduled meetings. Sending the edit clears Undo, including when the delivery
  outcome is unknown. A retry reuses the original command. Check a conflicted or interrupted
  save against the [current schedule](realm-management/README.md#compare-an-interrupted-or-conflicting-edit)
  without reloading the route or replacing other editors.
- [Reading assignments](reading-schedule.ts) use the Kernel limit of 300 Unicode code points.
  Keep a [long paste](../stories/realms/readers-across-languages/readers-across-languages-settings.stories.tsx)
  intact and block saving until corrected or removed. Undo restores the same error.
  Weekly and fortnightly repeats use the edition and new dates with blank assignments.
- The current reader's exact Realm advice independently admits bans through `realm:ban` with `realm.bans`,
  and queues through `moderation:read_reports`. The `realm.reports` operation opens reports about the Realm.
  The `publication_place.reports` operation opens discussion moderation and Insights for that place. The
  workbench owns queue, appeal and case checks. Narrower operators can enter their task directly.
- Overview links directly to Appearance for managers and to Publishing for managers with a catalogue.
  It links to permitted queues without estimating totals. It can show current membership, visibility,
  a confirmed empty rules selection and the next scheduled reading by UTC date. An available empty schedule
  offers an add action. A missing observation supplies no work count. Managers can inspect
  [discussion openings](../insights/participation/README.md) independently of discussion-report access.
  The same manager can open the [private follower count](../../../../docs/capabilities/library/private-follow-counts.md)
  from Insights. Pass only the current Realm ID and target type. The link starts no read until opened.
  Library checks the exact target again. A missing count does not imply zero, and the count does not
  describe membership or readership.
  The Overview and shell menu expose the same admitted links, including on narrow screens.

The optional `from` coordinate accepts this locale and this Realm's public addresses with validated reading
operands. A direct visit or an invalid coordinate returns to the current Realm home. The opener can regain
focus only for the matching reader, Realm, return address and still-admitted action. Selecting a section closes
the phone menu and moves focus to its heading. A later interaction takes precedence.

The root reading outlet treats only `section` as a window of the same management visit. The guards still run.
A different Realm, locale, return origin or viewer crosses the boundary. Keep opened editors mounted, hidden
and inert while visiting another section. The native editor
owns drafts, request keys and uncertain outcomes. Leaving the workspace uses the editor's departure protection.
Loss of a grant removes the corresponding controller. Reader replacement, including an equal session write,
retires the old admission. Orphaning closes the workspace. After removal only the
current lifecycle owner keeps its receipt and recovery link. A retained form cannot grant a command.

See [address tests](../../tests/realm-management-address.test.ts),
[direct visits and revocation](../../tests/realm-management.test.tsx) and the
[composed management stories](../stories/realms/readers-across-languages/readers-across-languages-settings.stories.tsx).
