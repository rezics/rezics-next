# Library and Collections

This document owns the shared personal Library and Collection model. The [Library Goal](../areas/library.md) owns its
outcomes and completion; the [Commerce Goal](../areas/commerce.md) keeps this work under the same manager. The
[Library module](../../services/kernel/src/library/README.md) owns native algorithms and implementation composition.
Buying an offer neither creates a personal fact nor grants protected use; Library presence and Undo never change a
payment or entitlement.

[Personal Footprints](footprint.md) owns activity periods, usage context, and elapsed time. A footprint may link to
a specific Library progress occurrence.

## Find a Library contract

| Decision | Start here |
| --- | --- |
| What did the reader save or finish? | [Entry provenance](entry-provenance.md), [state history](entry-state-history.md), [personal notes](entry-annotations.md), [loans](loans.md) |
| What counts as progress? | [Measures](progress-measures.md), [episode progress](episode-progress.md), [Continue](continue.md), [diary](consumption-diary.md) |
| What did a person do over time? | [Statistics](consumption-statistics.md), [reading insights](reading-insights.md), [annual goals](yearly-goals.md), [Footprints](footprint.md) |
| How do lists work? | [Collection presentation](collection-presentation.md), [shared source](collection-source.md), [dynamic membership](dynamic-collections.md), [labels](labels.md) |
| What crosses a system boundary? | [Personal imports](../../apps/web/src/library/personal-list-import/README.md), [export](export.md), [archive merge](archive-merge.md), [recovery](archive-personal-fact-recovery.md) |

## Ownership and behavior contracts

Web owns the shell, navigation, shared presentation patterns, Storybook and visual review. Existing producers remain
handoffs. Semantic owns definitions, subject identity and shared filter meaning; Search owns catalogue plans;
Accounts owns Access, scopes, account lifecycle and website scope alignment; Content owns Rating, reactions and
publication sources; Kernel owns shared execution, receipts and durable work. No Library or Web layer duplicates
these authorities.

Specialized behavior lives with its owner: [profiles](profile-consumers.md), [labels](labels.md),
[pins](pins.md), [Continue](continue.md), [private follow counts](private-follow-counts.md),
[dynamic Collections](dynamic-collections.md), [owner queries](owner-queries.md), [filtered lists](../filtered-lists.md),
[Collection presentation](collection-presentation.md), [Collection Source](collection-source.md),
[progress adoption](import-progress-adoption.md), [VNDB imports](import-vndb.md),
[state history and recovery](entry-state-history.md), [private consumption](consumption-diary.md),
[consumption statistics](consumption-statistics.md), [reported-year summaries](reported-year-summary.md),
[personal score ordering](personal-score-order.md), [occurrence correction](occurrence-correction.md)
and [deletion](../deletion.md). This shared owner defines the common facts and visit/admission rules; it does not restate
those specialized contracts.

## Public and private records

An account can use both audiences in the same built-in view. Each current fact has one audience. All shows the
union for the owner. Public and Private narrow that same view, including a selected state. Moving a record between
them keeps its identity. There is still one exclusive entry state per owner and Subject. Different facts on the
same Subject are independent. For example, someone can show a completed book, hide their score and keep a public
Like. Personal notes, exact progress, dates, history, labels and holdings stay private.

| Record | What a visitor can see |
| --- | --- |
| Explicit state | The accessible Subject and its current state |
| Like | The accessible Subject, thread or post |
| Rating | The accessible Subject, question and score |
| Follow | The accessible target |
| Favorite | Only a deliberately shared, currently accessible resource. The personal note and private list stay private |
| Upvote or downvote | No individual vote or voter identity |

In Library, **Record visibility** opens the owner's records. From My Collections, open Liked to browse
Subjects. **View all likes on Subjects, discussions and posts** opens the full list with visibility controls
and links to the original discussion or exact post. Everything and individual state Collections link to status visibility, preserving
the selected state. Following and Favorites also link to their records. All, Public and Private filter the
list. To change one record, open its current audience, choose a new one and save. For a rating,
manage the answer on its original question and edit the score and visibility together or separately.
Cancelling or keeping the original choice sends no change. A saved record can leave a filtered view.
Reopen it under All to see the current audience. Shortcuts are optional.

In a Subject’s Collections chooser, **Add to Liked** saves with the displayed preference.
The filled heart removes the Like. The separate Public or Private button opens audience choices
without changing membership. Choose an audience and confirm to override the default once or edit an
existing Like. Right-click, hold or press Shift+F10 on the heart for the same choices. On a discussion
or post, open **Add to collection** and select **Add to Liked** or **Liked** to review that target’s Like.
Public Likes can appear on the profile when Collections are shown and the target is public.
**Record visibility → Liked** also offers the audience of each Like. If confirmation is lost, refresh
the record before deciding whether to retry.

In **Settings → Privacy → My collections**, open the title to check items and curator notes. Select an
audience and save the choice on that collection's row. **Use current visibility** discards an unsent
choice. The collection editor offers the same audiences under **Visibility and history**. Save item
removals and note edits before opening the collection to more people.

Anyone with a link can read an Unlisted collection. A Public collection can also appear in search.
On either page, **Visitor view** shows the items and curator notes available without signing in on
the current unfiltered page. **Back to collection** returns to the owner's view. A private collection
has no visitor view. Individual record choices leave the collection, its publication and membership rules
unchanged.

New records default to private. Favorites always start private. Other records have separate starting choices in Settings under Privacy.
Preferences apply to new interactive choices. Omitted audiences on creation, automatic state-triggered follows
and imports default to private. Omission on an edit preserves the stored audience. Changing a default never
publishes existing records. A state transition carries the previous audience unless the user chooses another.
Changing just the audience does not record another state transition or repeat a follow. Restoring a deleted
entry restores its audience. Both audiences contribute to ordinary aggregates under the existing counting rules.
An audience controls attribution in the live views.

The public profile uses the Collections switch for every record type. Even the owner gets only the public view
when visiting a profile link. Each page checks the current audience, account eligibility, profile switch and
target access. Hiding a record or closing the switch removes it from subsequent public reads. A private record
never contributes a public count or a public page boundary. Returning to a previously published Collection,
post or log is a separate action. An explicit publication keeps its selected titles until the curator changes
or withdraws that publication.

### Public statuses on a work

A visitor can open the number of people reading a book or planning to read it. Games use playing and
want to play. The same two groups use the active and planned roles on other supported works.
Only explicit **public** Library states on that exact Subject qualify. A person contributes once, in
the group for their current state. An active status describes the person's choice. It says nothing
about whether they are online. A private wish, a Like, a session and a review never add someone.

The count and list share the same population. The Subject must be accessible and the record must
still have a known meaning on its original release. Only active human accounts with a current public
handle and Collections open qualify. Setting the entry to private, clearing it or closing Collections
removes that person from subsequent reads. An edition, game release or add-on keeps its own audience.

The preview shows up to three people per group. Signed-in visitors can see people they follow first,
filter the list to them or open a public profile. A Follow can remain private. The filter narrows the
list while the work's count continues to describe the whole public group.

### Public statuses from people you follow

A signed-in visitor can see a small sample of people they follow who have a public state on this exact
Subject. Each person must still be an active human account with a publicly readable profile, a current
handle and the Collections switch open. Both their explicit state and the Subject must be available to
the visitor. The visitor's own Follow can remain private. A name opens that person's public profile.

The preview uses the same stored Subject as the public record. It never combines editions, redirects,
related works, seasons or releases. Reviews, ratings, wishes and progress supply no evidence here.
Omit records whose original meaning cannot be confirmed. The sample gives no total, rank or timing,
and its absence says nothing about a person's activity.

## Personal facts and profile meaning

For one owner and stored subject, an explicit exclusive entry state, labels, progress sessions, holdings and personal
annotations are independent personal facts. Ratings remain with Rating. A label does not create state, progress,
holding, follow or presence. Clearing one fact preserves every other live fact and its contribution to Library
membership. Clearing the last qualifying fact removes the subject from Everything; a follow, curated occurrence,
rating, trash snapshot or published-log snapshot alone does not add it.

Immutable Definitions releases supply state sets, progress modes and units, copy kinds/statuses, and accepted import
meaning. A write of a profiled value requires the current accepted profile and exact admitted ID. Historical facts
retain their accepting release pins across publication, retirement, migration and Undo. A missing profile blocks new
profiled values but does not erase historical reads, clearing or exact Undo. Labels and curated occurrence edits
require no invented profile or default state. Sparse and noncontiguous progress units retain their individual
meaning; rereads are distinct occurrences, not a reset of prior history.

Stored subject IDs, personal facts and curated occurrence IDs are not rewritten by identity resolution. New writes
address the current terminal through the ordinary native resolver. Canonical browsing shows one card per canonical
subject while retaining each original fact and accepted pin; it unions independent labels and keeps sessions and
holdings separate. Identity and row order never supply permission. Private owner-write order and identity/source
currentness follow the [owner-query contract](owner-queries.md).

After an explicit state save on a Book overview, the matching receipt and current released profile name the saved
state. While the receipt belongs to the current reader and Subject and the reader can list Library entries, the
result links to the first Tracked entries page filtered to that state. The ordinary Library view owns the returned
page and its continuation.

A reader may deliberately [export one Book or edition’s state](../../apps/web/src/library/README.md#export-one-books-reading-status)
as an editable statement. The file describes the displayed title, Subject identifier and type, state identifier
and localized label. It grants no live access. Consumers cannot infer a profile pin or permission to import,
rate, follow or change anything. Account identity, notes, progress and history stay out of this file.

On a Copy conflict, the list and the clean baseline take the incoming server record. Only the draft merges
local edits. Its next save uses the incoming revision.

Personal notes and priority remain owner-local and revisioned; import evidence does not overwrite them without
explicit review. Copies remain separate holdings with their own status, revision and accepted kind. Optional
physical-condition observations use the finite `physical-v1` media and packaging vocabulary only when the exact
accepted Copy kind declares that condition; omission, explicit `unknown` and intentional `null` clear have distinct
meaning. Current profile advice never changes historical admission. Copy and Loan day fields use the locale Calendar
grid rather than a native date input, so stored Gregorian days keep their calendar meaning.

Personal-score ordering, diary/history, statistics, Progress snapshots and published logs retain the separate
contracts linked above. An active progress session can coexist with a non-active explicit state. Every allowed
progress mode retains its accepted unit semantics; no provider value, session, historic activity or counted use is
inferred from import mapping metadata.

## Personal asset library

The [asset library](../../apps/web/src/library/asset-library.tsx) opens from Library at
`/{locale}/library?assets=1`. It reads the current owner's built-in Everything Collection with the native
Type filter for CreativeAsset, AssetVersion, Package and PackageRelease. An optional `type` narrows that set.
Each page retains native disclosure, cursor and preparation boundaries. A sparse visible page can still have a
continuation. The view links to the exact Subject and its Copies. This includes a label-only wish or a Copy
without requiring a tracking state. The separate digital Copies link spans all Types.

The [wish list](labels.md#private-wish-list) works across Subject Types. On a private label page the
owner can inspect test-shop offers for the disclosed assets on that page. Only an exact product or target
Subject ID matches. The asset library also offers a separate view of current Wallet licenses, including those
with no personal Library facts. The shop supplies both ownership and active listings. Any scheduled sale amount
shown alongside a label is an estimate at the displayed time. Review the Wallet quote for promotions, codes,
membership and final cost. A purchase or refund leaves personal wishes and Copies unchanged.

Use [private workspaces](../asset-library.md) for personal drafts, team assets, internal
files and project seats. Keep the [local index](../../packages/distribution/LOCAL.md) on the device
that holds the files. Neither action publishes a Catalogue Subject.

## Platform holdings

In Library → Copies, select a work or edition, an admitted kind and a status. A digital or physical copy can
optionally name a Platform Subject. Record a platform item ID and a private account nickname only when useful.
Never enter credentials. A book and a game use the same Copy contract. An owner may record several copies of
one Subject, even on the same platform. Filtering by Steam and Owned selects only matching copies. An order,
a purchase link, a catalogue availability claim and a local installation are separate facts. None creates a
holding and no holding grants an entitlement. [Inventory](../inventory.md) reads controlled assets independently.
Even a verified report from an outside platform cannot issue a copy for sale.

The [native Copy contract](../../services/kernel/src/library/README.md#platform-references-on-copies) owns admission,
retention and list windows. [Owner filters](owner-queries.md) define matching in saved rules.

## Subject applications

A Subject application associates an existing Subject with a target for a stated purpose in a particular scope.
Semantic's Global and community editorial contexts own adopted Subject statements. A personal application uses the account as scope and a Subject as its target. The account holder can read,
apply and remove up to 32 association values per target through the personal entry API. The private associations
are stored with the account’s personal facts and removed with those facts on account erasure. A Collection application uses the exact curated member occurrence as its target, with the Collection
as scope. A [Knowledge association](../knowledge-workspaces.md#subject-associations) belongs to its document revision.
Each owner admits the change and records the acting account through its native command. A released property may
restrict the type of Subject it accepts.

A Collection editor may apply a readable Subject to one active member and remove that application independently
from the member. The same member and applied Subject form a set. Reordering a member preserves its applications.
Removing an occurrence hides its applications immediately. Undo restores the same occurrence with its retained
applications. Physically purging the member removes its applications. A new occurrence starts with no applications.
The same Subject may be applied independently to another occurrence of the same work. Dynamic results have no
member occurrence. A Collection-scoped filter selects matching live occurrences and preserves their curated order.

Read permission for the Collection and for both associated Subjects applies to each result. The display of an
application never confers access to either Subject. Each member admits at most 32 applied Subjects. A filtered page
uses an index keyed by Collection, applied Subject and member order, reads at most one page plus a lookahead, and
may examine only its admitted range. A keyset cursor binds the Collection, applied Subject and current Collection
revision and order epoch. Writer and retaining lifecycle work is bounded by the affected occurrence count times the member cap.

Place the applied Subject picker before the member window. Its independent cursor searches associations with an
exact Subject. Keep this separate from jumping to a visible occurrence or searching the owner's Collection titles.
After selection, focus the matches and let the owner reopen the picker to change the Subject. The applied Subject
stays selected while the owner drafts a new search. Each result identifies its own occurrence.
An empty page with a continuation still offers the next page. Retry repeats the same request. On the current
Collection page, locating a match focuses only that visible occurrence and offers a return to the originating
result. The selection, cursor history and focus targets stay local to the view. Subject links carry none of them.

## One Collection abstraction

Each Collection has a stable identity. The owner chooses what to include, who can see it and how to present it.
A Book, a game, a Series, a Post, a Thread, a Realm, a Zone, a public Conversation or another Collection can
occupy the same list. The [resource contract](../architecture.md#reusing-the-common-index) determines the native
target. A Post can refer to any number of Subjects, including none. Its membership is independent of its topics.

**Save link** ensures one membership in the reader's built-in Favorites for that exact resource. Saving a
reply and saving its discussion are independent choices. **Link saved** indicates membership in Favorites only.
New links start private. Saving again keeps the position, audience and note. **Remove saved link** removes
the membership. If it has a private note, confirm before deleting both. Curated occurrences stay intact.
An owner can share an individual save from Favorites or
Record visibility. **Copy link** places the current resource address on the clipboard. The [Favorites owner](../../services/kernel/src/content/private-favorites.md)
controls private membership, disclosure and removal.

**Add to collection** creates an ordered occurrence in the selected manual Collection. Each occurrence
has an ID, a position and an optional curator note. Confirm the destination audience before adding it.
Adding a reply twice with different notes creates two
distinct placements. Retrying the same command recovers the original one. A delegated editor acts on those
placements and receives no authority over the reader's private saves. A Collection can point to a different
Collection as one item. This copies no members or grants and never expands its children automatically.

The native owner checks visibility on every use. A withheld resource has no public caption, card, link,
occurrence, export row or contribution to an authorized count. Private management can retain an unavailable
row with the owner's note and removal controls. A directory that lacks enough evidence to give an exact
authorized count omits the number. Private editor totals count stored placements. Visitor view uses the disclosed population, including for the curator. Readers can follow the current
resource from an ordinary membership. Citations and hosted chapters retain their own exact version selectors.

Dynamic membership derives unique Subjects from native facts or an authorized published output. Catalogue
predicates operate on the Subject projection of a mixed Collection. Sorting or grouping the presentation
does not change stored occurrences, order, private records or publication. Canonical browsing can combine
matching originals into one card while each original remains available to reverse a catalogue merge.

The owned private curated list editor previews up to ten pasted REZICS Edition links in input order. It reports
invalid links and redirects and offers only exact canonical Editions for selection. A repeated link remains a
separate selectable occurrence. The existing single-member append accepts a quoted Collection revision in
`If-Match` for this flow. A fresh conditional add requires the same current private curated destination, its
current curator and an exact Subject identity. The receipt returns the resulting revision in
`Library-Collection-Revision`. The next selected append uses that revision. An uncertain append replays its
original key, credentials and operands before any later selection proceeds.

Decision: A signed-in reader can select up to ten exact occurrences from a current public static curated Collection,
review the selection, and create a private Collection. The selection is ordered by the native source. Repeated targets
with separate selected occurrence IDs remain separate. The reader supplies the new title and description, and each new
occurrence starts with an empty note. The source Collection remains independently owned.

Preview and fresh confirmation use the current anonymous and reader disclosure for the exact source revision and
selected rows. Confirmation verifies the preview against a fresh bounded source observation before entering the
destination transaction. Withdrawal before that observation refuses the copy. The ordinary creation transaction writes
the private Collection, new occurrences and the source ID together. A replay under current creation authority recovers
the original result from the same credentials, operands and key.

Only the destination curator's current point read can show the source link and its current title, after anonymous source
disclosure is checked again. Source withdrawal conceals the attribution and the new owner retains the independent
Collection and its editable members.

Decision: the owner presentation preview follows the current draft occurrence order and removals, using the same
released member presentation and explicit cover-ratio fallback as the reader. Cover selection remains independent;
removing its preview occurrence does not clear a configured cover or turn mixed presentation into a Type override.

Decision: Public ranked Collection reads preserve the current complete publication's occurrence order and IDs; the
description, covers and notes come from that same read, and row links return to the exact Collection address and
occurrence fragment.

Decision: Sharing from a public curated occurrence links to the Collection ID and exact occurrence ID in the path.
The visit reads the current live occurrence and its resource under anonymous admission. It then rechecks the Collection
and exact member before returning the row. Each occurrence keeps its own link. The landing displays that
occurrence's complete curator note once as part of the row. Inspect opens the other member details. The landing
carries its exact address through resource return and reads one occurrence without paging or a retained cursor.
The Collection title links to the ordinary list.

Unlisting, withdrawal, deletion or lost source disclosure conceals the exact landing under the same anonymous
policy for every reader. The response is private and no-store. A restored document repeats admission before showing
the occurrence again.

Decision (CI-COLL-02): an explicit return to the shared occurrence reads
`GET /v1/collections/:collectionId/members/:memberId/context` under the same anonymous public admission.
The ordered window contains the exact occurrence and up to four live positions on each side, using the existing
curated order index. Current source admission can omit neighbors. The read releases its Collection snapshot
before resolving targets, then revalidates the Collection, order and exact bounded rows. A missing or
undisclosed anchor conceals the whole window. Any ranked publication reader needs the exact occurrence in its
currently selected complete publication. The installed dynamic publication reader exposes Subjects and has no
occurrence IDs, so those addresses receive the same concealed result.

Decision: public Collection discovery keeps canonical filters and cursors in its address and delegates matching,
ordering and pagination to Search; Commerce supplies only current publicly disclosed Collection summaries.

Built-ins use the same Collection identity and members abstraction:

- **Favorites** contains one manually saved membership per exact resource for the owner.
- **Everything** contains the distinct subjects with at least one live explicit state, label assignment, progress
  session or holding. Clearing one source does not remove another.
- **State Collections** match an exact accepted `(profileId, stateSetId, stateId)`. Live entry, copy and session facts
  with accepted pins establish supported state sets and sibling views; labels and retained deleted facts do not.
- **Liked** contains subjects with the owner's current Content `like` or `love` reaction. Switching between them
  preserves membership; clearing or another reaction kind removes it. A reaction alone adds neither Everything nor
  explicit state. Each account has a stable private Liked identity, including when empty.

Follows do not imply membership, visibility or permission. Private labels, pins, personal counts, notes, progress,
copies and import evidence never enter public indexes or anonymous views. A public Collection may disclose only the
resources authorized by its own visibility and membership contract; a private predicate cannot be echoed as a public
fact. Publishing is an explicit owner action with its own currentness, disclosure and lifecycle.

Common Collection creation, editing, sorting, querying, filtering, export, public output, mounts and member paging
follow the [Dynamic Collections](dynamic-collections.md), [presentation](collection-presentation.md),
[filtered-list](../filtered-lists.md) and [Source](collection-source.md) contracts. They require bounded native input,
actual source authority and complete currentness; an indexed candidate, prepared handle, prior grant or header does
not replace current authorization. A page is full or proves genuine final exhaustion. Sparse matches require finite
preparation that reaches useful output; rejected raw windows never become short/empty success chains. Preparation,
dependency unavailability and genuine empty/final results stay distinct.

A current-owner rule editor with the exact null-Collection address opens as a new-rule page when Collection
admission arrives. Released definitions remain usable, while Label choices stay independently gated.

Entry reading opens one exact row from the admitted shelf page without another read or write. Review the exact Entry
before clearing it; confirmation uses the existing native clear and Undo requires its supplied native receipt. Shelf
removal keeps the row and shows its refusal after a definite native or recognized thrown failure, then rotates the
next explicit key. An uncertain result retains the exact command and captured credentials for the same viewer.
Refresh never substitutes for the original retry, settles its result or rebases it.

A denied Progress-session list is a bounded permission state with no session facts or start controls; it is neither
an empty result nor start authority. The shared 403/empty/preparing distinctions above apply to session reads too.
[Personal-score shelf ordering](personal-score-order.md) defines the native standard-question order,
bounded explicit installation and Content currentness prerequisite.

## Web personal-score availability

Decision: Web requests the generated native `personalScore` order. Saved `rating` is an executable shelf sort. Content's
owner-wide identity fence still independently refuses a page when repair is pending or standing is ineligible.

The generated client carries the `personalScore` query literal, entry `personalScore`, page `scoreQuestion` and
`libraryShelfScorePreparation`. A successful FULL page shows native own units with the standard-question descriptor;
Liked uses the independent viewer-facts overlay. `503 dependency_unavailable` whose detail names preparation shows the
bounded score-installation step; identity-fence or voter-standing details show score-unavailable with date-order
recovery. Empty, final and expired-cursor outcomes stay separate. Explicit score URLs retain direction, state/type,
display choices and opaque cursor; restart drops the cursor. Changing the native predicate retires the prior page
through the existing personal-shelf address owner. Sort forms submit the selected score address and direction; replacing
the supplied address or its filters/display resets pending edits in place, preserving the focused control. Vote writes
stay on Content's installed callable; a successful write invalidates Library, Liked and own-vote current reads.
Decision: uncertain own-vote writes keep the optimistic units and original idempotency key so Save retries the same
command; a stale review rolls back and requires an explicit fresh save.
Decision: native personal-score grants use the mounted Global Context `POST /v1/grants` path after capturing the Auth
service handler for JWKS and issuance, wrapping pages only after that first governor grant returns 201. The governor
token carries compiled `platform.governance` actions, `access:grant` and `gate:any`, not grant-routes' complete
catalogue. The unique typed Global grant body is `PLATFORM_RESOURCE`, `{kind:'account',id}` and `(,)`. Access still
projects `PolicyFacts.deadlineLive` from the permission row's `live` column.
Decision: Global distribution uses the native `/ratings` aggregate admission (exact subject identity and freshness);
a published headline never reconstructs a histogram from an unadmitted source. Disposable native stacks reach
PostgreSQL through a bind-mounted unix socket when the test namespace has only loopback, differs from PID 1, or
cannot read PID 1's netns (`unshare --user`). Docker does not join `ns:/proc/.../ns/net`, and a published host
port is invisible on that loopback. Isolated servers also listen on `/var/run/postgresql` so the image entrypoint
can finish after it clears `PGHOST`.

The existing route reads one preference snapshot, then prepares shelf, Continue and navigation reads independently
and accepts only matching viewer/credential origins. Chronological shelf reads request one FULL page of 20 entries;
invalid/stale cursors permit one first-page retry. Decision: deliberate tracked-entry navigation retains at most eight admitted predecessor coordinates, current and
one staged target in the named-route/QueryClient visit, never previous page DTOs. Previous consumes one predecessor;
First clears only cursor. Exhausted retention and fresh later entry offer First without inventing Previous. Source
identity is locale, Type, state, order and direction; display-only changes preserve the path. Only the exact successful
current Entry read commits movement, including empty terminal and sparse nonterminal windows. Failure retains the
exact target for explicit retry without truncating accepted predecessors. Native stale-cursor reset admits first
instead. Viewer/credential/admission replacement, departure and disposal release coordinates and pending focus.
Keyboard navigation may focus the admitted tracked heading unless failure or intervening focus/input cancels it.
Links retain ordinary GET and browser history meaning; no chain replay or automatic movement is added.
Next, Previous and First replace that page. Continue retains six subjects,
navigation requests eight pins and one existing owner-collection page, and opening the type chooser reads one bounded
type page. Score order uses the same FULL page of 20 entries. There is no
per-row score fetch, browser aggregation or local page sort. The shelf address bounds each opaque cursor to 2048
characters. The existing FULL reader has no independent response-byte ceiling; a row limit alone is not a byte or
native indexed-growth proof. Generated publication, Content currentness and native cost acceptance retain their owners.

The [private reported-year summary](reported-year-summary.md) extends native completed occurrences with
explicit journal finish-year membership, twelve months and a year-only bucket, preserving separate all-time semantics.

The [personal consumption statistics contract](consumption-statistics.md) defines
private completed occurrences, distinct stored subjects and repeats from retained native
sessions, independently of current shelf state, holdings and published logs.
Decision: use explicit native completion for all-time counts and preserve unknown historic
profile coverage; date editing and canonical episode membership retain their existing owners.

A person's library and their lists are one capability. Every vertical (books, anime, games, visual novels, recipes,
records) configures it through definitions; no vertical has kernel code of its own. This document adopts required
first-public behavior, not a claim of runtime completion. The [Library module](../../services/kernel/src/library/README.md)
records actual implementation and remaining gaps. The [Library Goal](../areas/library.md) owns delivery under the
commerce manager, separately from the [purchase contract](../../services/kernel/src/commerce/README.md). Purchasing
does not silently create Library facts; Library presence or Undo never grants or reverses payment/benefit rights.
[Scope](../scope.md) defers user-saved dynamic queries.

The shared owner contracts are [Dynamic Collections](dynamic-collections.md), [Collection source](collection-source.md),
[filtered lists](../filtered-lists.md), [Collection presentation and editor](collection-presentation.md),
[independent labels](labels.md),
[selected label consolidation](label-consolidation.md),
[profile consumers](profile-consumers.md), and [deletion](../deletion.md). Indexed evaluation and source-scoped
concurrent identity currentness below supersede older per-page proof/replay, whole-slot observation and identity-basis protocols in
those adoption surfaces and earlier research. Their ABI revisions belong to their owners; this adoption creates no
alternate mode, budget, API or authority document. The [library abstraction research](../research/library-abstraction.md)
is background evidence, not implementation evidence.

## Private consumption diary

The [private diary](consumption-diary.md) browses native sessions across subjects apart from public logs and
shelf summaries. Order by immutable recorded start descending, then full session UUID descending. Keep repeats and
unfinished sessions separate; recording times are audit facts. Use eight expiring owner slots and the presented-session
method for exact reopening. The bounded seek reads partial dates and their journal revision; unknown dates stay null
and never invent historical order. Subject visibility controls optional labels.

Decision: Diary page and period reads retain separate permission denial and account-independent platform closure,
without retained facts or Retry. A refused year summary cannot admit occurrences without page/summary revision
agreement. Independently admitted regions remain visible.

## Personal facts and one Collection abstraction

Decision: Account member reads add each viewer's own entry state and standard-question score beside each disclosed subject in a private, no-store response.
Decision: Viewer entry lookup follows the installed Library read: exact subject entry first, then the current Content terminal only when the exact entry is absent.
Decision: Search calls Library's `prepareViewerFacts`, `readViewerFacts` and `viewerFactsCurrent`
exports through `library/index.ts`; its retained read preserves original row keys and the account-home
repeatable-read, then runs Library currentness before Search's final `finish`. Collection FULL members call
`readViewerPersonalActionsPage` through `viewerPersonalActions` and rerun `assertMemberPageCurrent`. Public
cards use `readPublicCollectionDiscoverySummaries` → `createCollectionDiscoveryAdapter`, preserving public
id/title/description and omitting withdrawals. Home remains on Content's feed/client closure.
Decision: A public Collection session page may request one bounded authenticated FULL member page from the existing producer; Web joins only exact occurrence keys and source subject IDs, then opens the native Subject Library slot with the current filtered page and occurrence anchor as its return address. Collection and personal action gates remain independent.
Decision: Collection personal navigation requires an exact occurrence's supplied personal grant; member controls stay unavailable until the installed generated members response type exposes that grant, and filtered rows without native occurrence IDs return to their bounded page without a fragment.
Decision: Home and Collection use the callable `readViewerPersonalActionsPage` seam with the caller's admitted occurrence key, original Subject ID and disclosed resource type; a current empty allowed-action list remains distinct from unavailable admission.
Decision: Collection action links open the canonical Subject page only for the exact current occurrence's supplied action/operation pairs; existing Subject hosts retain commands and readback, and their `via` return preserves the originating Collection occurrence.

The installed `library/viewer-facts.ts` producer exports `prepareViewerFacts`, `readViewerFacts` and
`viewerFactsCurrent` for staged callers, plus `readViewerFactsPage` for Library and Collection consumers.
Every batch names its question and admits at most 100 rows and 16 KiB encoded input; output is at most 64 KiB.
Row keys and requested Subject IDs retain their order and repetitions. Only native requested IDs are deduplicated.
Entry reads prefer the exact requested Subject; only an absent exact Entry permits current terminal fallback.

For standard question `00000000-0000-7000-8000-000000000001`, revision 1, units 0–20 step 1, every requested
Subject, including an unredirected merge survivor, uses Content's installed `createOwnCountedVoteReader` from
`rating/register.ts`. A single reader, actor and ordered ID array survive prepare/read/finish. Its instance-local
preparation and selected-row evidence remain private in a WeakMap; they cannot be reconstructed from a DTO.
Preparation occurs before checkout, read uses the caller's account-home repeatable-read client, and finish runs
after release. These are observations across native snapshots, not one atomic cross-home snapshot.

The existing wire remains `present`, `absent` or `unavailable`: zero is present; native clear maps deliberately
to an absent score. Native clear and true absence remain distinct in the private read result and final comparison:
a clear retains its selected tombstone, original target/revision, counted target/revision, time and transaction ID;
true absence has no selected row. Requested targets and source epochs remain in the same instance-local native
preparation. No identity or revision is relabelled: the wire's present `revision` is the original native vote revision,
not `countedRevision`. Native disclosure unavailable makes the entire fact page unavailable/identity without
exposing a concealed terminal. Missing Entry/vote scopes stay unavailable; unavailable question meaning never
becomes an absent vote. Imported ratings and public aggregates are excluded.
Decision: retain the existing wire's clear-to-absent-score mapping with distinct native currentness witnesses;
nonstandard questions return explicit vote `unavailable/question` without rescaling or a client wire extension.

Pending mappings and changed account standing, authentication epoch, scopes, question meaning/lifecycle,
identity, disclosure or selected vote rows refuse successful current assembly. Staged Search callers must retain
the original preparation and actor, release their client, call `viewerFactsCurrent`, and withhold the entire
provisional page when it returns false; retry uses the same admitted input with fresh preparation. Search retains
candidate admission, source witnesses, private assembly and final disclosure fences. Library list and Collection
members attach only a current private, no-store page under their existing gates. Web keeps its interfaces.
This overlay does not implement owner-wide `PersonalScoreCurrentness`, activate shelf score ordering or relax 503.

`viewer-personal-actions.ts` exports `readViewerPersonalActionsPage` and the matching `ViewerPersonalActionsReader`
callable. Each input row adds the exact disclosed `resourceType` to its `rowKey` and original `subjectId`; the helper
never replaces that identity with a terminal or sibling. The Home feed receives this callable from Kernel as
`FeedDependencies.viewerPersonalActions`. Content owns candidate disclosure and source admission. Its caller must
recheck its feed or Collection source/membership fence after this helper finishes foreign work; the helper proves
Library facts and mounted Access actions, not the caller's source membership.

Each returned row keeps its existing Entry and vote facts and adds `actions`. `actions: {state: "current", allowed: []}`
means the admitted resource is readable and Access currently offers no supported action. An unavailable action state
is explicit (`admission`, `currentness` or `dependency`) and never changes an unreadable Entry or vote into absence.
Allowed action names and operation IDs come from the mounted `ViewerActionBindings` and `readViewerActions`, preserving
the distinct own-account Library/progress authority and Subject-resource rating authority. The projection includes
mounted Entry update/delete and progress-session create/update actions. Manual score operations are included only for
the current standard question `00000000-0000-7000-8000-000000000001`, revision 1, scale 0–20 step 1, and only for the
mounted `rating.vote_put` / `rating.vote_delete` operations. Imported conditional vote effects remain unavailable.
The action projection is an observation; Entry commands and `createVoteCommands.putVoteOutcome` remain the only score
and Entry writers. Web still owns unsettled-write state and the controls that consume this response.

`viewer-personal-actions.ts` exports `readViewerPersonalActionsPage` and the matching `ViewerPersonalActionsReader`
callable. Each input row adds the exact disclosed `resourceType` to its `rowKey` and original `subjectId`; the helper
never replaces that identity with a terminal or sibling. The Home feed receives this callable from Kernel as
`FeedDependencies.viewerPersonalActions`. Content owns candidate disclosure and source admission. Its caller must
recheck its feed or Collection source/membership fence after this helper finishes foreign work; the helper proves
Library facts and mounted Access actions, not the caller's source membership.

Each returned row keeps its existing Entry and vote facts and adds `actions`. `actions: {state: "current", allowed: []}`
means the admitted resource is readable and Access currently offers no mounted action. An unavailable action state
is explicit (`admission`, `currentness` or `dependency`) and never changes an unreadable Entry or vote into absence.
Allowed actions and operation IDs come from the mounted `ViewerActionBindings` and `readViewerActions`, preserving the
distinct own-account Library authority and Subject-resource rating authority. Manual score operations are included
only for the current standard question `00000000-0000-7000-8000-000000000001`, revision 1, scale 0–20 step 1, and
only for the mounted `rating.vote_put` / `rating.vote_delete` operations. Imported conditional vote effects remain
unavailable. The action projection is an observation; Entry commands and `createVoteCommands.putVoteOutcome` remain
the only writers. Web still owns unsettled-write state and the controls that consume this response.

The action helper validates raw multiplicity and the full typed input before deduplicating `(resourceType, subjectId)`
references. It retains the 100-row, 16,384-byte input and 65,536-byte complete-response caps. It releases the Library
home read before Access preparation, then reads the generic Subject and disclosed resource-type batches, rechecks
Library facts, repeats both action batches and rechecks facts again. A changed action projection or mounted binding
is unavailable, never a stale positive. The full caller cost therefore includes four bounded Access preparations
and action reads plus two complete `viewerFactsCurrent` finishes; each batch contains at most 100 distinct resource
references and the existing 64-action/256-operation per-type Access caps still apply. The batches use the same
request deadline, contain no per-row network calls, and perform no internal retry. This is an internal callable seam,
not a new HTTP route or generated client response; shared client publication remains with Content's existing
publisher.

For N admitted rows, U distinct requested IDs and T distinct counted destinations, U,T <= N <= 100. A successful
nonempty standard call pays the following complete composition in addition to its caller's existing admission:

- Preparation: one Library bounded mapping call and one visible-question read, then native preparation's one
  account-home snapshot, one standard-question read, two mapping calls around one Subject disclosure batch.
- Caller snapshot: one checkout with BEGIN/COMMIT (ROLLBACK on failure), account-home binding and Library account
  point, one Entry statement with at most 2U exact/fallback seeks, then native read's account binding/point and one
  counted-target statement with at most T index seeks and T rows. No foreign-home preparation occurs here.
- After release, Library rechecks the account and reruns the bounded selected Entry lookup on one fresh home snapshot.
  It compares original-exact/terminal-fallback identity, incarnation, state, revision and profile pin.
  Native finish repeats its question read, two mapping calls around
  Subject disclosure, and a separate account-home snapshot with account point and the same T counted-target seeks.
  Library finally repeats its bounded mapping and visible-question observations. Thus there are five account
  point reads, four question observations, six direct mapping calls plus disclosure's mapping calls, two disclosure
  batches, two Entry statements and two counted-target statements on the full successful `readViewerFactsPage` path. Account-only native
  snapshots, Library final account snapshot and the caller snapshot each pay their own checkout/begin/commit.
- Mapping calls retain Content's supplied-source/control-home double collection; each disclosure batch also pays
  its bounded mapping and original/terminal Access preparation/evaluation. Their native row/operation limits and
  connection/transaction costs remain those of the installed Content/Access contracts, not the wire caps above.
  Each statement's B-tree positioning can grow with unrelated retained history. No owner-wide Library, vote or
  history scan, blanket reservation, maintained cache, new payer, vote mutation or repair occurs.
- Correlation and encoding cost O(N) rows plus the bounded serialized input/output bytes and native fingerprints (which retain clear/absence distinctions).
  Empty/no-scope/unsupported-question paths skip native vote work; identity/preparation/read/finish mismatch exits
  early and discards provisional facts. Byte overflow returns unavailable; deadline, cancellation and dependency
  errors propagate through existing rollback/release paths. A same-input retry pays preparation and snapshots
  again, with no hidden refill or internal retry loop.

- The personal-action overlay adds four bounded Access preparations and action reads over at most U distinct
  disclosed `(resourceType, SubjectID)` references, split into generic Subject and exact resource-type batches for
  each of two passes. It runs the existing full Library/Content finish after each pass, so a page with Entry access
  pays three Entry statements total: the initial snapshot and one selected-row recheck per pass. Each batch has at most 100
  references; the exact candidate operation count is bounded by Access's 64 actions and 256 bindings per resource
  type. The 65,536-byte response limit includes every repeated occurrence's action list. The helper retains no
  Library home connection during Access preparation and starts no per-row request or retry.

Source bounds do not establish executed native growth. The controller retains independent unrelated owner/vote
history growth with fixed admitted identities, page size and bytes, plus frozen full acceptance. Closest reference
journeys remain BookWyrm's owner-review shelf annotation and Bangumi's owner/Subject collection score: both keep
personal score separate from public aggregates; neither supplies REZICS's cross-home currentness protocol.

[Personal AniList uploads](import-anilist.md) have mounted private preview, paged review, confirmed apply
and cancellation. Only uniquely mapped released state roles enter native entry commands; every other source field
remains visible private evidence. This replaces the AniList personal-import deferral only, not other sources or sync.

Retained AniList custom-list membership has an independent [explicit private-label adoption](import-anilist-labels.md)
review within that producer; default display groups and unsupported tags never imply assignments.

Selected private label consolidation is an explicit Labels action over supplied assignment identities. Its installed
native review, confirmation, one-item apply/retry, cancel and result boundary is owned by
[the consolidation contract](label-consolidation.md); both labels reopen through the native assignment readers.
Commerce receives each refreshed Label shelf only against its captured exact request: the source cursor is retained,
the target starts at its first page, and omitted result/Undo query fields stay omitted. Matching refreshes retain the
supplied native Undo receipt; mismatches remain unavailable without replaying consolidation.
Immutable Subject security-evidence binding, generated client declarations and full caller growth remain a continuation.

The mounted [personal VNDB upload](import-vndb.md) supports private preview, identifier matching, explicit
review and confirmed entry-state apply through existing native commands. Scores, dates, progress, notes and unmapped
fields remain visible private evidence; broader personal-list migration remains second scope. Upload/review records
are bounded Library-owned data included in terminal erasure; cancellation never reverses acknowledged native facts.

Personal VNDB, AniList, Bangumi and MyAnimeList uploads share one native file picker and drop area. A drop selects
one file that matches the form's file types. Rejected drops explain the problem and preserve the current selection.
The provider form reads the selected file when the user submits it and applies its own review and admission rules.

For one account and stored subject there is at most one explicit exclusive entry state, independent labels, progress
sessions and copies (holdings). These are separate private native facts; ratings remain with ratings. Profiles in
immutable definitions releases supply state sets, progress modes/units, copy kinds/statuses and import mappings.
Progress setup treats the loaded subject and default mode/unit as its baseline; only subject, version, mode, unit or exact total-text changes need departure protection, and restoring those values clears it.
Stored accepted pins retain their immutable meaning after release activation or retirement. Missing profiles block
new profiled values, not historic reads, clearing or exact undo. Generic labels and curated occurrence edits need no
profile binding or lookup, and never invent a default state.
Decision: Commerce renders an ordinary denied progress-session list as a bounded permission state with no session
facts or start controls; the state is neither an empty result nor start authority.
Decision: Commerce receives ordinary Copy-list denial at the exact current address as a private permission state;
accepted denial retires displayed inventory and inspection while preserving captured command uncertainty, and point
inspection closure remains distinct.
Copy location/source allow 200 Unicode scalar values each and notes 1,000; the editor shows localized limits and accessible field errors after an invalid submit, preserves exact draft text, and validates before capturing a new command.

### Physical copy condition

Decision: Library owns the finite `physical-v1` condition vocabulary, independently for media and packaging;
only an accepting released Copy kind with explicit `condition: 'physical-v1'` admits either field, including clear.
No kind name, label, note, import mapping or current profile can supply historical admission.

The stable values and English labels are `unknown` (Unknown), `mint` (Mint), `near_mint` (Near mint),
`very_good_plus` (Very good plus), `very_good` (Very good), `good` (Good), `fair` (Fair) and `poor` (Poor).
Mint means no observable wear or defects; near mint means almost no wear; very good plus means minor wear;
very good means noticeable wear while fully usable; good means substantial wear while usable; fair means damage
limits ordinary use; poor means severe damage prevents ordinary use. These are personal observations, with no
catalogue, seller, price or valuation authority. Existing bounded Copy notes cover explanations; no additional text
or arbitrary attributes are admitted.

The existing create/update command input gains independent optional `mediaCondition` and `packagingCondition`
values. An omitted field remains unchanged on edit and not recorded on creation. `unknown` records an explicit
unknown assessment; `null` records an intentional clear. Both fields and their presence participate in the existing
complete command intent, expected revision and original request key. Never fill omitted fields before hashing old
receipt operands. Old absent rows remain not recorded without a migration that guesses a grade. Each supplied field
captures its own exact accepting profile pin and kind. Editing the other field preserves that accepted meaning.
Historical display uses those exact releases; failure to resolve them is unavailable, never unknown or a grade.
Current editing advice is independent from historical display and cannot authorize a later command.

The Discogs row in the [API audit](../research/api-first-platform-coverage.md#discogs) supplies the model requirement.
The legacy loans view is an interaction reference: it keys individual loan cards by identity and presents edition
and format beside the work. It supplies no condition vocabulary. The current Copies page already has independent
field errors and preserves exact draft text. No rendered comparison or earlier Collection-item comparison has been
established by this implementation part.

The native vocabulary, parsing, field merge and historical display helpers are implemented in `copy-condition.ts` and
integrated with the existing revisioned create/update commands, private row storage and detail presentation. Each
observation is stored in its own nullable JSONB column; SQL NULL means not recorded, while an observation value of
JSON null means intentionally cleared. Definitions now publishes optional `condition: 'physical-v1'` on its Copy
kind source/release schema and type. Web profile preparation carries that explicit capability for the exact kind,
including its absence on older releases; it never infers support from an ID or label. This current profile advice
cannot establish historical admission or replace the private detail's per-field accepted pins.

Until whole-Kernel declaration emission publishes Copy list filterOptions, condition write/detail fields and
`copy-loans`, `@rezics/client` overlays those mounted contracts and yields when the generated envelopes exist.
Kernel personal-routes already emit `copy-loans`; the client overlay is a no-op for that envelope. Web
uses only those official types. Independent media and packaging controls, comparison of recorded
condition, Copy-editor loan commands and `/library/loans` are installed on that overlay. Copy filters
appear when native `filterOptions` decode or the address already carries kind or status.
Native, growth, browser and
promoted acceptance remain with the controller.

A Collection has one identity, curator, visibility, title/description, follow target, Zone mount and schema.org
`ItemList` surface. Curated membership stores ordered occurrences, each with its own ID and note; duplicates remain
editable. Dynamic membership derives unique subjects from native truth. One shared Collection members service and
page serves curated, Everything, state and Liked, with shared filters, sorts, summaries, cursors and actions.
Decision: Collection filters without an explicit Type use the released cross-Type facet roster; applying or clearing a filter preserves that absence, and filtered rows retain their own released Type labels.

Grid/list/table layout is a client UI choice. Collection presentation kind is an owner-selected or derived
definitions Type; members keep their own Types. Neither changes membership or authorization. The joint
[Collection presentation and editor contract](collection-presentation.md) owns the selected fields, editor operations
and current delivery inventory.

- **Everything** includes a subject with live explicit state, a nonempty private annotation, a reviewed provider
  observation, an effective live label assignment, retained session/history or retained holding. Removing one fact
  leaves membership while another survives. Empty entry shells, trash, follows, curated occurrences, ratings and
  published-log snapshots alone establish no membership. An annotation or observation adds no state, session,
  copy, label, rating or public disclosure.
- **State Collections** match explicit state by `(profileId, stateSetId, stateId)`. Only live entry, retained copy
  and session facts with actual accepted pins support an in-use state set and all its sibling views, including empty
  siblings. Labels and soft-deleted snapshots support none. No current or historical type is guessed from metadata.
  Support is derived representation, never a second authority; digest ordering is not semantic chronology.
- **Liked** derives from the owner's current SUBJECT `like` or `love` reaction. Switching between those preserves
  membership. Clearing the Like removes it. Votes and thread/post reactions do not affect this Subject view. A reaction alone adds
  nothing to Everything or explicit state. Every account has a stable logical Liked that is private as a Collection, including a genuine
  empty `200`. Content owns the owner-scoped reaction adapter; copying into a curated Collection creates independent
  occurrences. Native [logical identity](../../services/kernel/src/library/builtin-identity.ts) and the
  [Content reaction source adapter](../../services/kernel/src/library/liked-source.ts) are installed. Complete useful
  members pages, current disclosure/source-version coverage and positive reaction-only outcome evidence remain
  unmeasured; source presence does not establish that journey.

The [native owner plan](owner-queries.md#native-candidate-support-and-complete-observations) owns the ONE
private OWNER candidate/support directory shared by built-ins and admitted owner queries, native indexed truth,
complete selective observations and finite repair. It is discovery data, never permission or a new personal fact;
no per-built-in membership caches or copied exact-fact-witness stores. That plan preserves the full required union.
Every qualifying producer must cover insertion; incomplete coverage returns preparing/readiness, never false empty.
Native current membership and disclosure reject stale positives immediately, including deleted label parents.
Web Shelf cursor values are opaque and limited to 2,048 characters; invalid selections require an explicit field correction, and clearing a stale cursor preserves remaining filters and display choices.
Bounded durable maintenance may prepare indexes. Logical Library/Collection list and detail reads stay pure;
they never repair indexes or create headers or grants. The personal native chronological shelf adapter may, after
current owner admission and an indexed missing/uninitialized-gate probe, run the existing guarded owner initialization
command before final RR checkout. Only actual initialization creates its command receipt/advancement event and
original bounded backfill intent; warm reads do not. Empty readiness comes only from the original three owner-input
EXISTS decisions, and incomplete nonempty generations remain unavailable. See the [shelf contract](../../services/kernel/src/library/shelf-contract.md#default-producer-composition).
The common members GET may
start bounded idempotent derived preparation and its work intent under the adopted
[dynamic members contract](dynamic-collections.md#model-and-identity), keyed by viewer, Collection, validated filter,
sort and accepted release/meaning. It writes no domain state, header, grant, event or receipt. Retained preparation
returns `202 application/json` with exactly `{preparing:true}`, `Retry-After` and owner-private `no-store` caching;
retry the same validated URL and cursor. No members, next, operation ID or partial data accompanies `202`.
Genuine exhaustion stays `200 {members:[],next:null}`; unavailable runtime/work stays `503`. Zone POST is unchanged.
[Continue](continue.md#http-contract) GET starts no work; this exception does not extend to it.
Accounts owns the additive fenced event-free operational transaction plus atomic intent and native SPEC; consume
only its actual [Core export/contract](../../services/kernel/src/command/README.md#operational-transactions).
The adopted plan uses same-pg-client DBOS transactional enqueue, existing gate/Access/account fences and DBOS
recovery, with no separate intent table/relay/queue. Current executor source is present; Library preparation and
its native custody proof remain required pending. `runCommand`/`noEffect` or enqueue after commit cannot replace it.

## FULL personal list facts

FULL Library list pages and static curated Collection member pages attach the existing Type-specific Semantic list facts
to the selected, visible rows. The member or Entry Type and current active Semantic release select the properties; a
Collection presentation kind never changes its members' Types. BASIC keeps its existing fields and page shape. FULL
uses the existing summary and cover projection beside optional `facts`; a visible subject with no configured values
has `facts: {}`. Missing or denied originals and terminals expose neither their row nor sibling facts. Semantic
unavailability and a changed native page fail closed with `503 semantic_not_ready`.

The projection receives only returned rows, at most 100 raw occurrences; a keyset lookahead determines `next` but
does not enter Semantic or Rating authority. It preserves duplicate Collection occurrences, original UUIDs and order.
After Semantic facts and summaries return with their homes released, Library or Collection reauthorizes and rereads
the same native page before disclosure. `Accept-Language` reaches both the fact batch and shared subject summary,
including cover selection. The Semantic producer rechecks active release, identity, disclosure, related items and
source tuples during its batch.

`viewerFacts` is caller-private and separate from curator presentation. A zero vote is `present`; a clear or missing
vote is `absent`; per-row scope/question gaps and page-level identity/currentness/response-size failures remain
explicitly `unavailable` without disclosing stale values. Imported scores, occurrence assessments and raw vote
presence do not establish a counted public vote. Personal-score shelf ordering remains unavailable with
`503 dependency_unavailable` until Content binds a whole-owner currentness fence over Entries, counted votes and
identity/lifecycle effects, including rows outside the returned page.

Collection controls use only the current exact-occurrence action projection; `allowed: []` is a current no-action
result. The existing Subject hosts remain the only writers, and return to the same admitted Collection address.

Decision: Forward `Accept-Language` to the shared Semantic fact and summary batch for FULL Library and static
Collection rows; preserve Semantic's current default when the header is absent.

Search owns mixed-result composition. A future preview consumer must call the same helper once over its complete
globally bounded prefix with owner homes released, then perform final native source and membership reauthorization.

## Logical identities and canonical browsing

Built-in identities are stable and deterministic from owner and built-in key, independent of labels, release digest
and materialization. Every account has an empty logical Everything; state discovery is read-only and private by
default. Liked uses the same logical Collection contract. State identities remain pinnable. Dynamic DTOs omit
curated member count, creation/update times, order epoch and occurrence fields; no fabricated zeros or occurrences.
An explicit owner rename wins over the localized built-in title.

## Private rich personal entries

One authenticated owner entry combines locally edited notes and priority with independently addressed provider
observations for one canonical Subject. The mounted owner API is `GET /v1/libraryEntries/{subjectId}/personal`,
`PUT /v1/libraryEntries/{subjectId}/annotations`, `POST /v1/libraryEntries/{subjectId}/sourceObservations` and
`PATCH /v1/libraryEntries/{subjectId}/sourceObservations`. The native commands use the existing Library receipt,
current Subject, account and terminal lifecycle authorities. Reads and write responses are owner-private and
`no-store`; they do not alter explicit state or the consumption-date/session owner.

Annotation revision `0` creates the first version; each successful compare-and-set advances it. Note and priority
each require `{op:"set",value:...}`, `{op:"clear"}` or `{op:"unchanged"}`. Notes are limited to 4,096 UTF-8 bytes.
Priority is personal list position, not a catalogue rank or rating. Null means unranked.

Owners can also review priority and private note corrections for a fixed selection of exact existing entry
incarnations and revisions. Preserve, set and clear are independent per item; confirmation reuses the addressed rich
entry annotation command, while reopening returns current native values and per-item outcomes. See the [selected
correction contract](entry-selected-correction.md) for its bounds, expiry, cancellation and client operands.

Decision: Personal priority is an owner-local list position from 1 through 100, where 1 is highest; null is unranked.
Decision: Priority planning opens ascending so rank `1` leads, supports descending from `100`, keeps Unranked last in both directions, and breaks ties by Subject UUID ascending.

Each source observation is separately addressed by owner, canonical Subject, provider key and provider record ID.
Admission requires `confirmReviewed:true` and inserts once; a duplicate address conflicts. Correction requires the
observation's current revision and confirmation; each privacy/timestamp field is set, cleared or left unchanged.
Source privacy says only what the provider entry meant: `private`, `source_visible`, `unknown`, `absent` or explicitly
`cleared`. `source_visible` is never a REZICS publication or disclosure grant. Original timestamp strings, precision
and zone knowledge remain source evidence; they are not native audit time or consumption dates. See the detailed
[annotation contract](entry-annotations.md) and [source provenance contract](entry-provenance.md).

Annotation-only facts and any reviewed provider observation participate in Everything through the existing native
`entry` owner support family. An empty/cleared annotation shell does not. State Collections still require their
accepted explicit state pin. Ordinary state removal preserves annotations and provider observations. Terminal
account fact deletion removes both, including all source observations.

The four personal-list import owners use the same typed admission/read DTO. AniList, Bangumi and MAL confirmation
pages submit that admission after the existing import apply, with independent provider record identities and explicit
privacy/timestamp confirmation. VNDB remains unavailable until its generated import client is installed. They address
evidence only with an already-resolved canonical Subject and the provider's stable record identity; this API does not
resolve provider IDs, parse provider payloads, or activate vocabulary. A field absent from the source is submitted as `absent`; a
present but uninterpretable field is `unknown`. An import may write a note or priority only after the owner confirms
the value and the adapter submits the current annotation revision. Unchanged incoming values use `unchanged`; only
an explicit owner clear uses `clear`. Duplicate source admission returns `409`, stale correction returns `409`, and
same-key/body retry replays the original response. If an adapter cannot preserve a source timestamp's original value,
precision or zone knowledge, it leaves that evidence unsupported rather than coercing it. Omitted note/priority data
never clears or overwrites local edits.

Logical revision 0 becomes revision 1 only on the first authorized materializing write, atomically with native
resource grants and the account fence. Read authorization stays native; materialization permits no read-grant bypass.
Denied writes leave no storage. Opaque state references are discovery points, not permission or membership.

Stored personal subject IDs and Collection occurrences are immutable and never rewritten by identity resolution;
new writes address the terminal. Canonical views reduce live states and private original-keyed clear registers by highest `owner_write_seq` among
merged originals. A winning clear means absent entry state. Views show retained conflicts and preserve every
original fact, stored subject reference and accepted pin. They
union labels and keep copies/sessions separate. Browsing shows one card per canonical subject; the editor
preserves every curated occurrence, note and order.

Decision: Reduce canonical entry state by the greatest owner write sequence among original live states and retained
original-keyed clear registers; clear-only originals participate in reduction but never establish live presence.

### Native occurrence boundary moves

The single-occurrence `POST /v1/collections/{collectionId}/members/{memberId}:move` accepts `{after?: string | null}`:
omitting `after` moves to the actual Collection end, `after: null` moves to its actual start, and a string retains
the existing placement after that member occurrence. Unknown keys, malformed IDs, a null body and numeric/boolean
`after` remain refusals. The existing command kind and digest inputs for null/string placement, including historic
receipt replay, stay unchanged. Omission is a distinct end intent throughout transport, receipts and retries.
The native first/last neighbor seek excludes the moved occurrence, including singleton, already-terminal and
duplicate-subject cases. Existing authorization, owner/partition fences, no-effect evidence, session recording and
bounded order placement/repair remain authoritative; there is no global rank, scan or new index.

The curated editor offers explicit immediate Move to start/end actions for a disclosed occurrence only when
`collection_member.move` is exposed and current edit authority is available. Save or cancel metadata/member drafts
first. Arrows and dragging retain their staged loaded-page semantics and later-page first-row guard. One captured
occurrence, placement and immutable idempotency key blocks competing writes until resolved. An uncertain result
retains that exact request for explicit retry; page, authorization and actor changes fence its use. A definitive
refusal offers a current-page/access read before another move. A confirmed move refreshes one bounded native page
through the page callback, with only the source's existing one-time stale-cursor restart. A failed refresh retains
the acknowledged move and offers read recovery without issuing another mutation or claiming its global location
has been loaded. Intervening pages are never fetched.

### Owner state-write order

Latest state means a native per-account write sequence in the owner's partition. Each successful state set, state
clear and Undo restore increments that owner's counter row in the same authorized fact transaction with
`UPDATE ... SET seq=seq+1 RETURNING seq`. First-row initialization belongs to that write too, never GET. A live
entry stores the returned value as private `owner_write_seq`; clear stores its allocated value in the separate
original-keyed private `entry_clear` register, atomically with physical deletion, retained snapshot and receipt. All of one owner's entries share the owner partition,
so this totally orders that owner's state writes and confines counter contention to that person's writes. No
cross-partition coordinator, clock/UUID sorting, maximum of unrelated per-slot revisions or executor hook supplies
the order. This ordering rule supersedes those alternatives.

Private state-change history and explicit recovery are specified in [Library entry state history and recovery](entry-state-history.md).
Decision: retain at most 64 state-change rows per account and subject across entry incarnations; pruning marks affected
retained history partial, and entries already present at installation remain unknown until a real transition is captured.

Undo is a new state write and obtains a fresh higher `owner_write_seq`, even when native state, subject IDs,
accepted pin, source stamps and user dates are restored exactly. Existing native new-transaction and revision
rules still apply. The archive retains the original state snapshot, including its original sequence; archived or
deleted rows never compete in current state reduction. A clear advances the counter and physically deletes the live
entry, preserving the retained-entry contract and public status/body/headers. Its separate `entry_clear` register
participates in reduction without becoming a live entry, positive membership witness or owner-presence fact.
Notes, labels, copies and occurrences keep their independent support and reducers. A split leaves the clear at its
addressed original, so another original's facts can reappear in its own fibre. Subsequent set and valid Undo use
fresh order; neither copies an archive's old sequence into current truth. Physical payload purge and derived repair
are not owner state writes.

The register retains only the owner/original key, clear sequence and native transaction ID. Undo expiry and archive
purge never remove it: an older aliased state may still need suppression, including after a later merge. Retain the
latest clear per original until terminal account erasure. Indexed terminal cleanup drains it with retained entry
deletions before owner counters and source heads. Clearing an entry never removes unrelated personal payload.

Native receipt replay allocates no sequence. Failed, denied, stale, expired or occupied operations roll back any
counter change with the fact; branded `noEffect` cannot hide a persisted counter write. A successful state-setting
write still allocates when its value equals another row: equality is not an idempotent receipt replay. Counter and
stored sequence use native bigint without Number truncation or client-chosen values. Never reset or wrap the
counter; overflow explicitly fails and rolls back the write.

Existing values without authoritative sequences require explicit bounded migration, cutover and readiness gates.
Do not fabricate ordering from dates, transaction UUIDs, source-type positions or zero. Fresh supported writers must
store real sequences before their canonical capability is advertised ready; unsequenced existing values cannot
silently compete in a ready canonical view. The [native cutover plan](owner-queries.md#sequencing-cutover-bounded-cuts-and-native-proof)
requires complete authoritative state-write evidence and verified locators with bounded live-write cutover, or
explicit real owner reassertion. Independent complete presence/label/session/holding paths do not all wait on
unknown state order. This is a required producer, not a permanent launch exception. The native
[`allocateOwnerWriteSeq` and schema](../../services/kernel/src/library/owner-write-sequence.md) are delivered: the live-execute,
same-owner allocator returns bigint, with private nullable positive sequence columns on live/archive entries and
an owner counter. Native set/clear/Undo commands bind that allocator, and clear retains its original-keyed register. Legacy NULL
migration/cutover, epoch readiness and complete terminal/shared-custody erasure remain separate producers.
The primitive establishes no canonical runtime readiness.

The separate [`readOwnerFactVersion`](../../services/kernel/src/library/owner-fact-version.md) reads one exact native owner
head; full changed-row UPDATE hooks are integrated. Missing metadata is `null` (unbuilt), never zero or ready
absence. It supplies neither authorization nor bootstrap, identity-epoch or whole-query coverage proof. Actual row
changes, including a separate sequence-stamp UPDATE, each pay automatic trigger work; never disable coverage or
manually duplicate head increments. This invalidation version is distinct from one allocator increment per
successful state write. Complete indexed owner plans and canonical/source/Content version integration remain open.

Canonical indexes are keyed by canonical ID. Source-scoped concurrent identity observation, publication and cursor
currentness cover the actual source and complete query dependencies, including excluded and order originals.
Relevant pending work yields preparing; changed relevant basis restarts the signed cursor. Disjoint jobs cannot
keep a finite unchanged owner source preparing. No global active marker, universal page gate, per-page identity-home
sweep or identity-basis protocol is required. The SAME existing `library-private-follow-counts` participant covers
EVERY Library canonical record,
including the OWNER candidate/support directory and concurrent first-apply rekey custody. Its ACK must cover every
prior removal/addition/fence and exact native transactionId/component/job/epoch/version/scope, current terminal/
account/source fences and stale destination rejection; follow-only completion is insufficient. No third participant
or independent ACK shortcut. The [native owner plan](owner-queries.md#shared-operational-identity-and-disclosure-producers)
links the semantic scoped concurrent closure and still-required native proof.
Epoch maintenance reads `owner_write_seq` and re-keys only derived data; it never allocates a state-write
sequence or rewrites originals. The counter is private ordering data, never permission, an account lifecycle
generation, a membership witness database or an aggregate count to disclose. Current authorization still covers
original support and terminal: a withheld original never becomes public because its terminal is readable.

## Destinations and actions

This section is the shared owner for Library browser visits. Subject entry, Copies, Labels, Following, Pins, Continue,
Collections and History link to their more specific contracts for exact addresses, controls and recovery.

- A signed-in native `403` becomes a permission state, never an empty inventory, inferred capability or document `500`.
  Closed, `404`, unsupported profile/kind, invalid or stale cursor, preparing, and dependency-unavailable remain
  distinct outcomes.
- A page retains its exact admitted address and explicit bounded recovery. It never makes an automatic extra read or
  invents refreshed authority. Invalid/stale cursor recovery starts at the first page only after an explicit action;
  it preserves every valid independent filter or display choice owned by that destination.
- Viewer, credential, observation, admission, locale or visit replacement retires stale display data and callbacks.
  A denied page discloses no private stale target in its DOM. Retry/recovery reads only the address the person chose.
- A read refusal never settles a command that may have dispatched. Keep its original intent, credential and key; do
  not rebase it on refreshed facts. Same-visit denied-to-admitted Following reattachment preserves that command
  custody. Only the native receipt settles a mutation or enables its exact Undo.
- Collection-list admission and Pin admission are independent. Neither permission authorizes the other. Pin order and
  target projections never create a follow, Collection, entry, holding, grant or materialization.
- Continue's successful page, stale/malformed address recovery and native historical Progress handoff keep their
  exact saved address and owners in [Continue](continue.md). Following and Pins retain their own bounded
  continuation and replacement rules.

Decision: Library keeps its single-row shortcuts and one shared Menu at either viewport. The Menu lists every returned destination with its full wrapping supplied label, exact link and visible current check; unavailable targets are static readable rows showing their supplied ID. The opened surface repeats the existing notice with its existing precedence. Inline links and the selector have 44px minimum targets and visible focus. Native pin order, admission, locale addresses and Menu dismissal remain with their existing owners.

### Private Label assignment windows

Decision: One eligible Label and locale visit keeps at most eight admitted predecessor cursor coordinates, the current coordinate and one staged target; movement commits only after that exact window is admitted, and a refused cursor can be retried at its exact address.

The shelf continues to read one native FULL page of at most 100 assignments. Previous rereads the exact retained cursor; First removes the cursor; More uses only the native continuation. A short page with a continuation remains traversable, and an empty terminal window keeps Previous and First. A direct later-cursor entry has no in-memory Previous. The existing 2,048-character route cursor bound remains in force; these coordinates do not impose a native response-byte limit.

The visit retains cursor coordinates only. It does not retain assignment pages, selected rows, Label names, Undo operands, receipts or credentials. Layout, size and columns preserve the trail. Label, locale, viewer, credential or access replacement, departure or disposal clears the trail and pending focus. Cursor links remain ordinary GETs without script; browser Back and Forward reread their addressed windows, and reload does not invent predecessors. Cursor refusal preserves its honest state and same-Label First destination; Retry repeats the exact failed address without an automatic reset.

## Lifecycle, privacy and acceptance

Terminal account fencing takes effect before cleanup; readers and workers cannot recreate private facts after it.
Cleanup covers every owned row, retained receipt/evidence, external participant and shared payload custody under the
[deletion contract](../deletion.md). Undo is scoped to its exact native receipt and current admission. Cleanup,
publication withdrawal and source preparation do not infer one another's completion.

The [Library Goal acceptance](../areas/library.md#dependencies-and-acceptance) retains original API/native outcome
specifications, fixture/compiler/module/default-worker requirements, mounted surfaces, owner/other/anonymous/
suspended personas, currentness, privacy, replay, sparse useful pages, complete growth and lifecycle obligations.
Pages use real APIs and recorded responses and receive reviewed locale, theme, device, pointer, keyboard and touch
coverage. Story inventory and source presence alone prove none of these outcomes.
Decision: Personal Library entry reading opens one exact row from the admitted shelf page without another read or write. It shows the reconciled row's supplied state, recorded dates, active Progress snapshot and current Work context; source or row identity changes retire it, while uncertainty stays with the originating row and Work/Progress use the existing row destinations.

Decision: My Collections admits an optional string cursor of at most 4096 characters and only rows/previews layout
(default rows when absent); malformed addresses retain bounded escaped context and make no private list or pins
read until explicit GET correction or restart. Cursor correction/restart keeps a valid layout; layout correction
always starts page one because rows and previews have different page bounds. Native stale-cursor restart retains
its separate notice, and current viewer/address retirement applies through malformed-address recovery.

Decision: Collection owner pages, saved rules and publication preview/review refresh use authenticated read identity without CSRF; writes require a current token, uncertain retries retain their original sender, credential, key and operands, and publication previews exclude occurrence notes.

Decision: Populated saved-query directories expose the supplied opaque next cursor in rows and previews through
the existing page link, preserving layout and each result's bounded return origin; Edit rule uses that row's existing
result address as its bounded return through the rule page and back to the same result and directory.

The Subject Library slot owns one complete Subject-to-Collection visit: the public Collections that contain the
current Subject, opaque continuation of that public list, return to the same reader, and adding the exact Subject to
a later owned curated Collection. Native `GET /v1/subjects/{id}/collections` supplies `count:{value,exact:true}` and
`next`; Web copies a valid exact count and never substitutes zero or this page's row count. The private chooser loads
only when opened, pages the owner list at 20 rows, and writes only through the existing member command. Dynamic and
built-in identities are not curated destinations. Details, caps and cost live in the
[Subject Collection journey](../../apps/web/src/library/subject-collection-journey.md).
Decision: browse visits retain the current page plus one previous cursor; Previous steps back once; Restart rereads
page one; native page size is 20.

Decision: The embedded Subject Library slot, Copies, Labels, Following and private follow counts admit authorized
current-subject reads, detail, cursor navigation and read-only retry
without a CSRF token; commands require the actual current token, while uncertain retries retain their original
credential, sender, key and operands and token arrival never submits them automatically. Private follow-count
payloads retire with their session/exposure observation and require a fresh authorized read after renewal.
Decision: A native Label catalogue 400 `invalid_cursor` preserves the exact admitted prefix and locale and offers guarded first-page navigation, dropping only the rejected cursor; it performs no automatic read or retry, and malformed Web address correction stays separate.
Decision: Malformed follow-count context offers accessible GET correction for existing subject, Collection or Space UUID
targets, while clearing returns to own outgoing counts; native authorization still decides target disclosure.

Copies admits only a UUID subject selector and an opaque page cursor of at most 2048 characters; an empty selector
means all copies. Invalid nonempty selectors or malformed/oversized page positions retain the requested URL and
perform no copy or subject read. Decision: address recovery uses explicit read-only GET correction or clearing;
correcting a selector starts page one, while correcting or restarting a page position preserves its valid subject.
The existing native invalid-cursor fallback remains bounded to one retry with the same subject and credentials,
and visibly announces that it restarted at page one.
Decision: FULL Copies preserves each native copy row and its existing `subject` summary, and adds per-copy `context` with the current bounded Semantic facts; only a completeness-aware disclosed `schema:exampleOfWork` result may identify a work/edition association, dates retain their native calendar granularity, and context grants no copy action. Until Semantic supplies that result, the association is `unsupported` and the 65,536-byte context budget refuses the rich page as `unavailable` without truncating identities.
Detail/edit return and page recovery keep that subject. Decision: changed drafts prompt before closure or internal
navigation; an unresolved command allows only Stay until its exact intent resolves.
An empty list of Edition copies carries its admitted exact Subject summary into the fixed Copy draft. A successful create
keeps that summary on the new row when the receipt matches the selected Edition. A receipt for a different
canonical Edition still confirms the save. A withdrawn Edition supplies neither a title nor create choices.
Decision: The received private Copies page compares at most four exact IDs and observed revisions, in native page
order, using only supplied reading facts. Comparison stays inline, labels missing personal observations explicitly,
retires changed or missing selections until deliberate reselection, and clears with the current private origin.
The comparison shares the native rows’ title, calendar-date, historical-label and multiline-text readers; it has no
separate vocabulary mapper or generic comparison framework.
Its explicit Edit hands the selected current row to the existing point reader only when no editor is open; otherwise
it directs the person to the existing editor controls. Web retains ResponsiveDialog editor/detail continuity,
focus, correction and closing; native commands and Undo retain their owners.

Decision: A definitive Copy update/delete conflict blocks new commands until explicit current-detail review and acceptance; accepting replaces the draft under the existing discard choice, uses a fresh key, and never submits a write. A concealed or unavailable detail cannot be accepted; uncertain commands keep their exact original retry.

The destinations are **Library**, **Following** and **History**. Library contains a bounded Continue row, Everything,
Liked, pinned Collections and All Collections. Desktop uses a short pinned sidebar; phone uses a Collection selector
and a few pins. State is a tile chip in profile wording and a filter; state Collections may be pinned, never compulsory
navigation tabs. Following holds subjects, Collections and Spaces, with no following feed or public follower totals.

Decision: Native `GET /v1/follows?view=FULL` retains Subject and Collection summaries, and resolves Spaces only through a current active address or a current readable Realm; stale non-null addresses never fall back, UUIDs are never fabricated as Realm IDs or paths, unavailable targets have unavailable destination/actions, viewer actions are current for the caller and destination, following implies no membership or permission, pages batch at most 100 rows, and outgoing follow responses are `private, no-store`.

For a page of `P <= 100`, the existing outgoing reader selects at most 100 follow rows and preserves its signed
`(updatedAt,targetId)` cursor. If `S <= P` rows are Spaces, a full projection adds one routed batch of those `S` exact
Space identities/heads and at most one released batch of the `D` non-null address claims. It creates `S + R <= 2P`
viewer-action references for `R` Realm fallback rows, packed into at most two calls of 100 with each fallback Space/Realm pair in
one call. Each call retains the generic producer's current caller/scope/action preparation, mounted exposure lookup,
per-resource batched native read, exact Access decisions, read-only repeatable-read transaction, commit or rollback,
connection cleanup and operational-time release. The final Space and Realm head/lifecycle/address checks run inside
that transaction; address claims are checked on their separate anchor first and that connection is released before
the final home transaction. Missing and denied rows count in the same batches and serialize as unavailable. The page
does no network calls, writes, command receipts or lock acquisition; failure is an error, never an empty success.
Response bytes are bounded by 100 follow rows, labels up to the Space title limit, addresses up to 64 characters and
the finite mounted action/operation catalogue. Existing Subject and Collection FULL readers retain their current
four-worker behavior. Native acceptance and measured cost remain deferred to integration.
Decision: A definitively rejected Follow command can be replaced only after explicit own-edge/current-list review or explicit preparation of an independently permitted removal; an unavailable review retains the rejection, and an uncertain command always retains its original identity.
Personal directory cursors remain opaque and keep their current BFF limits: 4,096 characters for All Collections and
2,048 for Following. Empty, non-string, and over-limit addresses retain the request URL and offer a first-page restart
without a native directory read.
History contains consumption sessions and published logs while permitted by lifecycle policy.
[Occurrence correction and retirement](occurrence-correction.md) owns the native addressed operations,
receipt recovery, private visibility and independent public-snapshot policy.

Decision: A malformed saved published-log position shows a localized explanation and a locale-preserving GET link to the newest page; reading starts only when the owner opens that link.

Authorized signed-in readers can load a private session detail, its changes and completed-units pages, and their
published-log history without a CSRF token. Corrections, publication and withdrawal require a current mutation
credential; an uncertain command retains its original credential, sender, request key and operands. Public log reads
keep their existing public access rules.

At `/library/logs`, the title opens that exact publication at `/logs/$id`. Keep the owner’s page position
out of public links. After withdrawal, the public route shows the same missing-page response as an unknown
log. The owner sees the withdrawal result and any available Undo. Successful restoration makes the same link
readable again. Neither action changes private history. Return to the original list entry when present or
the history heading when it has disappeared.

A visitor reading a published log can open the work and the credited reader independently. Link the reader
only through the current public handle supplied for the matching account. A deleted credit keeps its
anonymous label even if an account summary was also returned.

An owner can read and correct partial reported start/finish dates and a private reflection on the same existing
progress session at `/v1/progressSessions/{sessionId}/journal`. One journal-local revision covers those fields and
remains independent of the session's progress revision. Missing fields are unchanged, `null` clears, and edits do not
change progress, activity or public snapshots. The exact producer and Web318 receiving contract is in
[Private progress-session journal](occurrence-reflections.md); date meaning is in
[Personal consumption dates](consumption-history.md).

Decision: On a Progress detail page, non-whitespace publication notes and changed correction input share one
Stay/Discard departure choice; only explicit Publish sends a public log command.

Continue uses active-session or profile-active-state eligibility, ranked by session activity through a bounded native
read. It never loads the whole library for browser sorting. Until the dynamic runtime exists, an entry-only page is
named **tracked entries**, never Everything.

The same abstraction must support following a readable unlisted Collection, permitted ItemList export and mounting
into a Zone through the Semantic-owned [Collection source](collection-source.md) contract. Curated export preserves
permitted occurrence notes, order and multiplicity; dynamic export emits unique subjects. Neither export nor mount
discloses private predicates/facts or grants subject access. Common bulk preview and execution bind the same admitted
filtered or selected population in at most 1,000 persisted targets. Larger selections refuse preview and ask the
user to narrow the selection. Confirmation executes those rows without rerunning the filter; changed entries are
skipped individually as changed since preview while other targets continue. Durable operation identity and per-target
results support navigation and retries without repeating completed effects. The
[bulk owner contract](../../services/kernel/src/library/bulk-contract.md) defines the native boundary.

Visitors can browse and use available exports without encountering private Library commands. Signed-in
readers can choose a labeled status for matching entries already in their own Library. Use the current release’s
accepting profiles across types because later pages may have different types. Keep the exact status ID for
the command and distinguish ambiguous labels. Native checks determine each entry’s outcome. A different
choice needs a new review. Uncertain confirmation retains the original sealed command and native deadlines.

Decision: Filtered bulk capture binds one explicit source Collection ID and canonical Members filter to the current source revision, viewer scopes/exposure and action target; it exhausts the installed Members reader before sealing a fresh operation, preserves preparing/unavailable results, and admits a zero-target preview only after a stable, genuinely exhausted empty source.

The native preview accepts `selection: {kind: "query", sourceId, filter?, sort?}` and uses the installed Collection descriptor and Members readers for every page. It admits at most 100 pages of 100 candidate rows (10,000 source candidates), refuses the 1,001st unique Subject or action occurrence, and stores at most 1,000 immutable effects. The request is capped at 64 KiB. A source descriptor read before and after capture binds Collection ID, revision, membership kind and visibility; the source digest additionally binds the canonical filter/order, viewer account/client/authentication epoch/scopes and complete selected Subject list. The operation response returns these capture operands and counts. A stable, fully exhausted empty source produces a zero-target preview; `202 {preparing:true}` and `503 dependency_unavailable` retain their typed meaning, and missing source authority never becomes empty success.

Decision: Once review is sealed, page cursors change only the displayed rows; the admitted operation remains the complete captured target set after later source revisions or filter edits, and confirmation never re-enumerates it.

Subject actions deduplicate canonical Subjects before existing action admission. Occurrence removal uses the captured Subjects to select every matching live row in the exact active curated target Collection, with a 1,001-row refusal and each member ID, revision, transaction and added time retained independently. Confirmation uses the existing immutable manifest, action writers, current authorization and original receipts. Source drift during capture refuses the preview; later target drift produces an individual stale outcome, and refreshing selection requires a new preview.

Cost: one caller performs at most two Collection descriptor reads and 100 existing Members page calls, with at most 10,000 returned source candidates and 1,000 unique selected Subjects. Each Members page retains its owner-defined nested authority, preparation and byte/row bounds. Status and Library removal resolve at most 1,000 Subjects and capture at most 1,000 owner-entry rows; add also admits the destination and captures the owner-entry counter/rows; occurrence removal performs one indexed target-occurrence query with `LIMIT 1001` and at most ten 100-Subject readability batches. The shared executor processes at most 100 targets per step and recovers each reached effect through its original receipt. Existing 24-hour execution, 48-hour result retention, 100-row physical cleanup and Accounts-owned erasure remain in force. Whole-caller native acceptance and physical cost measurements remain deferred to integration.

Each worker page reads at most 100 pending manifest rows and attempts every reached target, including conflicts, refusals and unavailable targets. Same-home writers retain the native action's existing authority/effect bound plus the operation and target locks, one terminal manifest transition, one receipt and a bounded remaining-target check. A remote Collection target adds its target-home native command and original receipt, then a source-home checkpoint that rereads that exact receipt, locks the operation and target, records the supplied result and checks whether the operation is terminal. A lost response retries the same target key and operands; an unknown receipt remains reconciling. After cancellation, the worker checks each reached remote receipt before closing pending rows, so a committed effect remains accepted. This accounting is per target and includes unchanged, refused and failed outcomes.

The operation endpoint supplies the same review identity and counts to the existing phone and desktop flows. For example, a phone may show the operation header and one page from `GET /v1/libraryOperations/{id}/outcomes?limit=10`, retaining `next` for continuation; a desktop can show a wider page from the same operation and use `state=applied` and `state=conflict` as separate result groups. Both receive the same stable operation ID, decimal target ordinal, Subject/member identity, state and reason. Rendering, keyboard behavior, theme, reduced motion and measured shell clearance remain Web-owned.

Decision: Whole-filtered personal Library removal requires a separate acknowledgement and confirmation of the native target count; ignored or unsupported filters disable admission until corrected, while Collection occurrences, Copies, Progress and purchases remain independent.

Decision: Web bulk add captures only the loaded selected canonical Subjects in first-selection order before destination choice; choosing a destination freezes its identity and revision independently of subsequent list refreshes.

Decision: Collection placement browsing retains the current page plus one previous cursor; Previous steps back once, and Restart explicitly rereads page one, so deep browsing never stores cursor history. The [Web placement journey](../../apps/web/src/library/collection-placement-journey.md) owns bounded destination/anchor browsing, exact occurrence review, native transfer recovery and destination-only bulk-add reuse.

Decision: Web selected occurrence-removal review captures loaded selected member IDs in first-selection order; whole-filtered removal instead uses native complete query capture and reviews one stored occurrence page at a time, preserving duplicate Subjects, native order and the captured source independently of later filter edits.

Decision: Whole-filtered Web add uses an explicit writable curated destination and one native query capture, separate from loaded selection; a new destination or predicate requires a new review, while preparation and uncertain retries keep the original request and confirmation keys.

Decision: Inline bulk add recovery reads one native outcome page at a time; a new confirmation uses the preview's captured sender, credential and headers with its own key, and uncertain retries retain that entire command.

[Public search metadata](../seo.md#metadata) describes the public occurrences. A downloaded ItemList
also includes their identifiers and preserves permitted curator notes. Markdown includes titles and links only.

Web captures the current reader, address, revision and occurrences when the reader requests a file.
The native source confirms the same complete window at admission and delivery. Each FULL read has a
100-member limit. Together they read at most 200 members, two headers and four viewer actions or follow
states. Malformed and noncanonical addresses stop before native reads. A changed or incomplete window
produces no file.

Larger, later-page and filtered curated populations remain explicitly unavailable until native durable preparation
is integrated. Decision: unavailable preparation never falls back to exporting the displayed partial population;
expired preparation will require a new admitted request. The default Members factory and worker are unavailable
specification adapters, not a delivered preparation backend. Native and browser verification remain launch
integration obligations; focused tests and typing do not establish whole-feature completion.

Decision: A complete admitted export is retained only within its mounted capture for explicit Copy or Download retries; local delivery failure keeps that exact file available, and Cancel or capture retirement clears it.

Decision: Copy Markdown checklist uses the complete anonymous public Collection projection at admission and terminal read.
Signed-in readers use the anonymous route projection for this action. Each occurrence contributes an unchecked item in
native order with its literal title and linked Subject identity, including the exact Edition when present. Clipboard delivery
is explicit. A local failure retains those bytes for retry within the same mounted capture. The focused Web export case
covers title escaping, repeated Edition links, session capture refusal, and terminal public disclosure loss.

Public ItemList and Markdown exports save Edition links using the active interface locale and the exact Edition Subject
ID. The existing ID-only Subject route checks current readability and opens the localized Edition Overview after a
title change.

Decision: Revision-zero export admission requires the current owner's native logical built-in identity in read provenance; complete bounded dynamic reads emit unique Subject URLs in native order without occurrence identifiers or notes, while larger prepared consumption remains held for the final Members and export interfaces.

Tracked-entry state actions retain unattempted targets for explicit per-entry recovery with their captured state,
revision, incarnation and command key, independent of later selection; a refused unknown replay keeps its exact intent.

Decision: Loaded shelf Entries seal the removal credential before dispatch; uncertain document POSTs retain the exact removal operands and key for explicit retry. Native Entry write adapters encode logical keys once as structured strings.

Decision: Library entry Undo captures a distinct restore key with the deletion receipt and retains its original sender, headers and operands for explicit retry; cookie-backed credentials travel only as a session-bound encrypted command field, and read recovery never replaces them.

Decision: Reopened bulk Library removals offer one explicit restore at a time; a separate POST rechecks the exact native target and seals its original credential before the ordinary restore command, while a typed decoder retains the installed result-evidence fields until generated client declarations are refreshed.

## Personal portability

[Personal Library export](export.md) defines the canonical v1 archive and its 22 sections.
[Private annotation and occurrence journal export](journal-export.md) covers retained annotations,
accepted source observations and occurrence journals.

Provider-imported date adoption uses the [consumption-date contract](import-consumption-dates.md).

[Personal Library export](export.md) mounts authenticated capture, status, bounded pages and cancellation
at `/v1/libraryExports`. It preserves independent native facts and accepted pins with explicit source omissions;
Web assembles the versioned artifact after the final manifest. Native edits require restart, and terminal deletion
immediately denies delivery. Installed Bangumi and unexpired MAL source rows preserve personal evidence and provider identifiers;
this is neither a full account export nor an automatic restore. The separate [archive review and merge](archive-merge.md)
consumer accepts a completed file, keeps unsupported sections as private evidence and requires current explicit
mapping before selected entry, label or assignment effects. Reviewed annotation and journal-date adoption is
specified in [Personal archive annotation and journal recovery](archive-personal-fact-recovery.md). Archive confirmation names each ordinal and its native `reviewRevision`; a replaced or mixed review is refused before effects, and accepted retries retain original keys and operands.

## Indexed filtering and disclosure

Decision: Collection filter links reject the whole requested read when any predicate group is invalid, exceeds
64 supplied facet values (before deduplication), or repeats a range (even identically); explicit correction removes
whole rejected groups and retains complete accepted groups, while clear removes all predicates. Original addresses
and exact accepted values remain inspectable, label hints affect display only, unrelated context survives, and only
a changed predicate resets the members cursor.

Evaluate a complete identified catalogue observation or private owner observation. Admission covers filter, source
and order together: run a direct plan bounded by the page, otherwise use prepared indexed results built in bounded
durable steps, otherwise reject with `422` before enumeration. Return filled pages or a final page, or preparing;
never chains of successful empty pages. Derive honest per-plan allowances instead of universal candidate multipliers
or a universal 256-key cap. Metadata, native authority, label parents and background preparation are charged work.

Keep the shared grammar and pure matcher semantics: same-statement qualifiers, declared units and unknown under NOT.
Owner-only NOT state includes subjects with no entry; absent catalogue evidence never proves a property. Every
disclosure, including membership, exclusions, order and fields, checks current native authority; index revisions
never grant permission. Healthy catalogue freshness is at most 60 seconds; more than five minutes behind returns
readiness. Privacy reductions take effect immediately. Owners see their own writes on their next read.

Private facts never enter public indexes, full text, totals, facets or subject membership projections. Public lists
expose no totals/facets over unchecked candidates. Publishable dynamic Collections are private until explicitly published and
disclose permitted subject membership, never the private facts or predicates that selected it. Only public membership
contributes to public listing counts; private/unlisted membership never does. Public/unlisted reads still
check each subject's current native authority; a follow or Zone mount grants nothing. Unknown and hidden private
identities share not-found. Under the [native persona contract](continue.md#native-authorization-boundary),
no valid suspended bearer exists: suspension advances the authentication floor/fences before Auth revokes sessions.
The actual pre-suspension token receives `401`, JSON `invalid_credentials`, and
`WWW-Authenticate: Bearer error="invalid_token"`. Correct-password sign-in returns `403 ACCOUNT_SUSPENDED` and creates
no session. Kernel's defensive `403` is not a fixture scenario; do not invent SQL or token personas. Missing,
invalid and revoked credentials retain `401`; insufficient scope retains `403` and its `insufficient_scope` challenge.
Invalid credentials never downgrade to anonymous, including public/unlisted reads.

## Lifecycle and terminal erasure

Ordinary individual deletion hides immediately and preserves exact owner undo only while kernel time is strictly
before the original 720-hour deadline. Restores recheck authority/CAS/capacity and retain accepted pins and identity;
replay never renews the window. Takedown withholds the least covered material and alone schedules no purge.
Web removal requires actual `library_entry.delete` admission independently of optional Undo's
`library_entry.restore` admission; group presence grants neither operation.

Terminal account time T immediately fences every private/unlisted read, export, count and producer. Accounts owns
one erasure coordinator with fixed versioned participants, including separate Library and financial Commerce.
Acknowledgement means actual cleanup or no applicable data, never dispatch. Minimal completion persists outside
DBOS history and defeats late resurrection. No account Undo, hold engine, custody engine or consumer wait precedes T.

Erase published logs, private/unlisted/already-deleted graphs, every old or building private generation and shared
private payload via exact producer locators and store-owner minimization. Only eligible contributions active and
PUBLIC at T retain de-identified published material. Dynamic output retains last COMPLETE A, never pending B or fresh
evaluation of private facts; curated output preserves permitted published occurrences. No unlisted output survives.
The module's [retention inventory](../../services/kernel/src/library/README.md#retention-inventory) covers the whole graph;
entry/copy/follow removal alone is not whole-graph erasure. Every directory/support/change/registration/frontier/
prepared/intent store and identity first-apply/ACK custody joins that A5 inventory and terminal fence. Shared
artifacts retain exact locators under their actual store owners; the [native owner plan](owner-queries.md#shared-operational-identity-and-disclosure-producers)
does not certify missing whole-role cleanup or Source2a disclosure producers.
The [personal-fact/lifecycle review](../research/library-outcomes-quality.md) distinguishes owned cleanup from shared
Source/DBOS minimization and durable acknowledgement. Empty local stores, queued or dispatched work establish
neither. Reuse Accounts' coordinator and actual store-owner minimizers with exact locators, fenced late inputs,
child-before-parent crash/replay and no-resurrection evidence; no Library-local service or completion writer replaces
those interfaces. Its fixture gaps are source findings, not observed native failures.
The private owner counter, stored live/archive `owner_write_seq` and original-keyed `entry_clear` registers belong
to that inventory. T immediately fences
state writers; bounded participant cleanup erases ordering metadata after its dependent private facts. Late repair
must never recreate it. This adds neither account restore nor a public activity counter.

## Acceptance and cost evidence still required

Decision: adopt the eight linked quality reports as source-bound evidence inventories; keep behavior in its existing
owner documents and every unmeasured acceptance clause open.

The [Collection review](../research/collections-outcomes-quality.md) records installed curated/private built-in
ready-source support and native Liked identity/source. It does not establish a useful-page or original-outcome pass.
Preserve genuine empty `200`, exactly committed Members preparation `202 {preparing:true}` with `Retry-After` and
private/no-store, absent authority `503`, and unsupported `422` before enumeration. Zone `202 {next}` is a separate
wire contract. Duplicate occurrence editing and unique canonical browsing remain distinct; removing a Zone mount
does not delete the Collection. Original dynamic/shelf/source/Zone entry points remain in that report.

The [growth review](../research/library-growth-quality.md) retains every authored triple, relation population,
same/other-partition history and repetition, including filtering at 64/512/4096. Apply corrected static C3: derive
the entire finite additive declaration before admission, including at least 16 Members + 464 History + 429 receiving
= 909 before executor, cleanup, Source and Access costs. That lower bound is not completed preparation evidence.
The live Members checkpoint remains `bd18969f/current10`; cancelled `97ef` supplies no completion. Export/filter
consumers remain held until that checkpoint supplies actual remaining scope, installed Source/read-work interfaces,
finite bounds and check evidence. This adoption changes no Members implementation or completion assignment.

Keep direct source pages within 100 candidates, at most 32 leaves and common pages within 16 reads/128 output slots.
The [filter owner](../filtered-lists.md#budgets) derives `c <= min(600, 6s + 3)` for admitted per-read size `s <= 100`.
For `P=2,c=15`, the two-read bound is 608 rows, 3648 blocks, 161792 request bytes and 155648 response bytes.
The looser existing growth assertion is insufficient proof, not an observed failed exit; preserve frozen assertions
and measure the tighter owner bound. Performance owns cross-pool attribution, original attempt/phase and physical
measurements; unavailable counters are never zero. No growth measurement was supplied by these reports.

The [Library Goal](../areas/library.md#dependencies-and-acceptance) links all five Library reviews and the exact page route/story appendix;
the [Commerce Goal](../areas/commerce.md#dependencies-and-acceptance) links the three Commerce reviews. Preserve each report's original
source binding and runner commands. Stories and recordings are inventory, not native or rendered approval. Native,
acceptance and browser execution remain deferred to integration; Library Done-when 1–7 and interface evidence remain
unmeasured. Capability-manifest and page-stories mapping belong to the separate mapping brief.

One capability suite varies definitions and fixtures across curated, Everything, state, public/unlisted/private and
mounted Zone surfaces. It covers membership, filtering, bulk, export, follow, mount, lifecycle and actual cost.
Examples are harem-tagged light novels, books strictly over 1,000,000 words (equality and absent counts excluded),
both together, sparse matches, and withheld harem under positive and NOT predicates. Catalogue owns concepts,
properties, mappings and fixture configuration. [Platform holdings](#platform-holdings) filter a person's own copies
across media. Catalogue `schema:gamePlatform` describes where a game runs. A matching runtime never establishes
that a person holds that game on a service. User-saved queries remain deferred.

Required membership/filter measurements cover actual first/deep pages under
[the shared three-scale checks](../filtered-lists.md#three-scale-checks), with duplicate
histories, stale labels and sparse filters. Charge private owner indexes, native fact points, catalogue/disclosure
anchors, rows, statements, buffers, bytes and bounded background/epoch maintenance; no account/history scan or free
witness work. Terminal measurements cover complete indexed child inventories and exact cross-store locators, bounded
child-before-parent pages/checkpoints and finite workflow segments. Completion requires every phase and store-owner
acknowledgement. Whole-graph crash/replay, public A/pending B, immediate concealment and no-resurrection evidence are
required. Runtime and these measurements remain incomplete; documentation adoption runs no native checks.

### Owner state-write order

- Touches: one owner-partition counter primary-key update/lock, the addressed entry/archive, and existing account
  authorization, receipt, source hooks and outbox transaction. No global counter or owner-history scan.
- Bound: constant native counter rows/statements per actual state write plus indexed depth, including first-row
  initialization and bigint fields. Only that owner's state writes serialize; charge rollback and contention.
  Ordering metadata is not free, and `noEffect` must not conceal a mutation.
- Growth check: require native same-kernel-time writes across two merged originals, concurrent same/different
  owners, clear/Undo fresh order, denied/CAS/replay/overflow rollback and terminal no-resurrection, with three-scale
  owner/entry/history captures. This document task executes or claims no such runtime/growth test. Filter-plan
  numeric budgets remain owned by [filtered lists](../filtered-lists.md).

### Native identity expected effects

Library's native Source plan owns the complete expected effect set for one admitted job, native Source identity
and `collection-source` scope. The default module advances the actual saved input-generation transform through
bounded raw member/entry/label/session/copy/output pages, withdraws OLD derived readiness separately, and
builds a distinct structural canonical generation. It preserves immutable facts/pins, occurrence IDs, order,
notes, duplicates and owner state-write sequence. Existing owner selection still uses the highest live
`owner_write_seq`, including retained conflicts. Planning needs no ordinary ready Source or receiving ACK.

Only exhaustive applicable native coverage, enrolled OLD/NEW/first-apply/handoff work, final native writer and
prearm/claim/owner/capture fences, and a retained genuine commit receipt can seal a generation/version/frontier.
An actual zero takes the same path. Native late birth, writer change or rekey invalidates old currentness before
commit. Expected pages are bounded to 100 and sealed pagination still needs caller exhaustion plus current
verification on the SAME Source-home Core transaction. A JSON brand, EOF, count or whole-participant ACK
supplies no substitute. Supported native account-backed same-home work is independent of unsupported public,
frozen or foreign physical execution. Native scope success grants no permission, query publication, follow
completion, ALL-Library acknowledgement, custody release or erasure. Plan-held captures and detached old
metadata remain in existing terminal retention until real control handoff.

#### Cost

- Touches: route-leading native driver/effect/OLD ranges; exact retained plan, source/account/owner/capture,
  admission/input-generation/current-claim/prearm, seal/receipt points and native command controls. Receiving
  application and foreign Source/History producers retain their own bodies and prices.
- Bound: literal SQL and complete eight-axis operation declarations are in the
  [Library module](../../services/kernel/src/library/README.md#native-identity-scope-planning-and-current-seals).
  Limits are 1..100 raw keys, inclusive indexed EOF/FK/control work, schema-bounded bytes or actual
  same-snapshot size admission. One finite static additive declaration includes successful, unavailable,
  failed, repeated and rolled-back work. A local cap cannot establish the complete parent bound; Source/Library
  terms remain unknown until their actual owners supply every additive cost and exact normal receiving recognition.
- Growth check: focused native scope-effects outcomes are authored for six-driver positive pages, omitted
  effect, exhaustive zero, late first apply, changed fences/rekey and failure/repeat/rollback accounting.
  Source delivery defers integrated native, database, browser and whole-feature/growth acceptance; typing
  alone establishes none of those outcomes.

## Independent scalar progress measures

One owner session can retain chapter, volume or other profile-approved scalar values as separate measures. The
existing session unit remains primary; each additional unit keeps its own nullable amount and total. The shared
session revision guards edits and correction retries, and one measure's clear preserves the others. The detailed
HTTP, profile, history and storage contract is in [Independent progress measures](progress-measures.md).
Dates, repeat totals and canonical episode membership remain separately owned outcomes.

## Native foreign listing delivery

The [Library owner contract](../../services/kernel/src/library/README.md#native-foreign-listing-copies) now implements
the normal Collection-home to Subject-home positive copy using a separate native live-copy transition. Original
curator/writer/outbox roles acquire durable account lifecycle holds; after all source clients are released, the
Subject home atomically applies its existing monotone listing/count body, role inventory and immutable receiver
result. Exact cancel/apply arbitration and result-bound consume prevent a delayed first apply after account deletion.
Native projection guards also refuse old prepared writers without an exact current-transaction gate. Negative work creates no new personal payload or missing pair/version; retained versions only advance their
monotone zero cut, and terminal cleanup deletes retained identities without creating a marker.
The existing Work queue recovers incomplete transitions and bounded historical pair/version coverage. Local personal copies
retain their own-account preparation/fence and original profile/session behavior.

Erasure discovers actual copied row/transition/work locators under every retained personal role and minimizes them
in bounded native homes. Shared History/root obligations and retained public-output qualifications stay separate;
local table exhaustion is not an ACK. Restore requires admitted placement plus genuine Database-owner isolated
lineage/committed-tail reconciliation at both endpoints. No universal restore service or native/physical/main proof
is claimed.

The original identity scope-effects page and verifier remain unfinished and pending. The owner must still deliver
actual admitted job/source/scope, exhaustive six-driver expected effects/current seal, same-Source-home native
verification without foreign IO, receiving/custody/fence placement, every intermediate-page and final sealed-zero
verification, and exact nested SQL/cost bounds. The live-copy gate supplies none of that missing effects seal. The
existing SDK/Source/Account/Library/History retirement chain and the held original producer/consumer dependencies
remain as qualified in the [owner dependency contract](../../services/kernel/src/library/README.md#native-identity-participant-prerequisites).

## Uploaded Bangumi collections

The mounted [Bangumi upload](import-bangumi.md) previews the owner's bounded JSON, resolves admitted
provider IDs, accepts explicit unmatched targets and reviews conflicts before native state admission. Current
released state roles supply the only mapping; scores, measures, notes, source privacy, dates and unknown fields
remain private evidence with reasons. Native commands retain account fences, revision guards and receipt retry.
Upload deletion and indexed Library account erasure own retained evidence; no upload publishes a review or vote.

## Personal MAL list portability

[Reviewed MAL tag adoption](import-mal-labels.md) extends the same retained upload/review/apply methods
with explicit existing/new private label selections. Source evidence remains independent; native label commands
never infer Entry, progress, consumption dates or publication. Web retains the existing MAL import interface.

[Personal MyAnimeList XML import](import-mal.md) owns the mounted authenticated preview, review,
apply, cancel and evidence-delete methods under `/v1/libraryImports/mal`. Status uses explicit native entry
admission against the current released role; scores, simultaneous progress measures, private notes, precision
dates, privacy and unsupported fields remain visible private source evidence. Identifier matching uses existing
external claims, with explicit unmatched resolution and guarded conflict replacement. Uploads and reviews belong
to Library account erasure. This source does not provide live synchronization, catalogue creation or public reviews.

[MAL and AniList scalar progress adoption](import-progress-adoption.md) composes each retained source row with
an explicitly selected native consumption occurrence. Exact profile-admitted units only are adopted; counts never
create canonical Episode facts or infer dates, completion, holdings or publication.

## Native personal archive recovery

[Native archive recovery](copy-archive-recovery.md) owns the admitted v1 format, private holding evidence,
and reviewed progress recovery. Holdings never restore an Entry, entitlement, or financial fact. Progress recovery
creates one fresh Session per explicitly selected occurrence and uses current profile meanings and native commands;
it stores exact native operands and expected revisions before effects, replays lost acknowledgements through original
receipts, and reports unreconciled outcomes as recoverable without disclosing uncheckpointed facts. It does not
restore historical dates, History, or journal/reflection annotations. Frozen native growth and whole-caller
acceptance remain deferred.

## Canonical episode facts

[Canonical episode progress](episode-progress.md) defines the installed authenticated per-session checklist.
Canonical completions are separate personal facts over real Episode Subject IDs and admitted direct parent
relationships. They preserve noncontiguous holes, specials and rereads without converting scalar amounts or manual
unit tokens. Catalogue order/membership/visibility changes never rewrite these rows; bounded owner reads redact
concealed identities, and correction/clear survives missing current catalogue support. Native session/profile,
receipt, revision and terminal fences apply. Web's existing canonical checklist consumes that exact contract.

## Reviewed VNDB private labels

[Explicit VNDB label adoption](import-label-adoption.md) adds bounded owner-selected mappings and
canonical Subject review to the existing VNDB provider flow. Native commands create only explicitly named private
labels and add assignments. Source removal/expiry clears consent/results without removing adopted native effects;
terminal erasure uses the existing source and native label coordinators. Ordinary VNDB import creates no labels.

## Web private entry and history visit

The Web-owned authenticated visit is mounted in the existing Subject Library slot and the existing progress-session
detail. The slot reads the installed typed libraryEntries({subjectId}).personal.get method and edits private
annotations through .annotations.put; source privacy corrections use .sourceObservations.patch followed by a
personal-entry readback. Each write is bound to the current viewer, CSRF session, original key and operands. Annotation
fields use field-local unchanged/clear/set operations. Provider privacy is distinct from REZICS disclosure and never
grants publication permission. The source created/updated values and native recorded time remain separately labelled.

The private /library/history route reads one native diary page and the native consumption summary. Next-page
navigation replaces the current page, and leaving cancels its continuation. Addressed occurrence details reuse the
existing progress-session page for journal correction, reopen and retirement. Acknowledged retirement refreshes the
caller and returns to the diary; it does not withdraw any public snapshot.

The [status management page](../../apps/web/src/library/README.md#manage-one-subjects-status) owns a single
Entry’s saved state, [state history and recovery](entry-state-history.md#web-receiving), individual
reading status export and confirmed removal. Both the Subject status menu and the shelf row link to that page.
The consumption diary remains independent.

## Personal shelf ordering

In the private shelf header, **Title contains** finds a remembered fragment anywhere in the selected
title across all pages of tracked entries. For example, `Cat` finds *I Am a Cat*. Choose **Title starts
with** for a prefix. Both use the current language selection. A miss keeps the term, matching rule and
filters visible and describes the scope checked. Unavailable or incomplete title data offers recovery.
Label assignments and assets have independent populations.

Keep state, Type, display and the current title direction. Changing the term, rule, state or Type starts
the first matching window. During a lookup the sort control reverses title order. Clearing the term
resumes normal shelf defaults within those filters. Browser Back retains the private address. Keep terms
out of global search, saved rules and sign-in or account-switch destinations. See the
[native title contract](../../services/kernel/src/library/shelf-contract.md#native-title-order).

The personal shelf reads one native FULL page of twenty entries. Priority and localized title orders use the native
sort and opaque continuation; Web preserves the returned row order and never derives title keys from displayed labels.
Title reads and preparation use the same native Accept-Language selection. Preparing title order exposes one explicit
bounded preparation step and its progress. Query, language, current-viewer and relevant Entry changes retire the prior
page under the existing address/current-viewer fence. Layout changes keep the same query. Unsupported saved sorts
retain their existing recovery, while an explicit supported URL sort is preserved.

Decision: each title-preparation step is user-triggered; retries keep that step's exact idempotency key, and a fresh
key is created only when the user starts the next native step.

Private rating readers consume the published client OwnVotesPage contract. Their response decoder admits external
responses before rendering, while the schema conformance test instantiates the native page schema factory. Existing
inventory, command and mounted reader suites cover this receiving change without adding parallel fixtures.
