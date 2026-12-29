# Web capability acceptance

[Web outcomes](web.md) · [Public scope](../products/scope.md#public-systems) ·
[Choose a running journey](web/walk-evidence.md) · [Implementation owners](#implementation-owners)

Begin with the task and repeat it under a changed viewer, missing source or delayed result.
Check the served page, the actual native decision and the return path. A successful destination
alone cannot establish the source link, caller authority or disclosure after return.

- **Find and understand a work.** [Subject and credits](#subject-pages-relations-editions-and-credits),
  [Search](#search-page), [public metadata](#publication-metadata-sitemaps-and-sharing),
  [routed sites](#zones-as-routed-sites).
- **Use a private account.** [Auth pages](#auth-pages), [sessions and media](#session-transport-uploads-and-downloads),
  [Library and Collections](#library-collections-progress-and-copies-interfaces).
- **Publish or participate.** [Studio and reading](web/walk-evidence.md#book-and-knowledge-journeys),
  [community and content](#community-and-content-surfaces), [staff workspace](#staff-workspace).
- **Check a boundary.** [Page states](#page-states), [later journeys](#second-scope-interfaces),
  [closed checkout](#checkout-start-and-return).

## First-public-scope walk

Use the [walk guide](web/walk-evidence.md) for seeded paths and separately hosted browser cases.
Use the following for served-page contracts under the
[Web host procedure](../../apps/web/docs/checks.md#select-tests-and-network-access).
Select the relevant command from the repository root for a qualifying run.

```sh
bun apps/web/scripts/check.ts --host tests/native/web-publication-outcomes.host.test.ts
bun apps/web/scripts/check.ts --personal-host
```

- The [publication wrapper](../../apps/web/tests/native/web-publication-outcomes.host.test.ts)
  sets `WEB_PUBLICATION_DRIVER` and runs [publication outcomes](../../specs/web-publication-outcomes.test.ts).
  Provision [the shared fixture](../../specs/fixtures/web-publication.json) through ordinary Kernel
  APIs using released Book word count, form and tag, Recipe diet and profile definitions.
  Missing definitions block the case. Never invent a release or substitute a serializer.
- The [personal wrapper](../../apps/web/tests/native/web-personal-driver.host.test.ts) sets
  `WEB_PERSONAL_DRIVER` and runs the [personal outcomes](../../specs/web-personal-outcomes.test.ts).
  Use its [native setup](../../apps/web/docs/native.md#personal-outcomes) for real sessions,
  independent readback and per-case cleanup. The presence of a checkout example grants no authority
  to operate the closed product.
- Each factory owns an isolated native Kernel and production Web Worker. Served assertions cross
  actual HTTP. Preserve native producer coverage and inspect the mounted results separately.
  A missing-driver diagnostic checks the specification harness alone. A test name, fixture or
  link to a native suite is insufficient evidence of a served path.

## Subject pages, relations, editions and credits

Start with an anonymous reader. Repeat with an editor, a verified agent and withheld-source controls.
Use released definitions for a Book with an author, 1,200,001 words, light-novel form and harem tag,
a Recipe, a game and its distinct release, and three agent kinds. Retain imported provenance.
Editors and identity tools use Semantic's definitions and operations.

1. **Traverse every full view.** Use `subject-traversal` with 105 targets per view created in reverse
   order. Follow editions, contents, cast, crew, credited works and relations once in declared order
   across native pages. Include moderated hidden targets. Check released edition dates, native
   content names and credit positions. After a merge require `related.redirect` to identify the
   selected surviving Character. A 308 to a Subject ID is a Subject survivor, never a handle.
2. **Return to the same reading.** On Character and Person pages keep the role, kinds, sort, cursor
   and ordered Japanese and English language parameters. Use repeated parameters. Reject JSON arrays.
   Keep local previews at twenty works plus twenty credits. Preserve the BookSeries inverse preview
   limit of three with eight localized titles. Check complete episode, person and organization
   catalogues separately from illustrative family stories.
3. **Inspect a claim.** Open conflicting dates and two attributed sources. Keep public facts,
   competing evidence and private history distinct. Require a current signed-in reading for
   candidate comparison and resuming a private correction. On a book or film follow a fact note
   and a passage citation to the single Sources section. Return to each value. Use the field
   finder and compare a permitted value without repeated controls in ordinary reading.
4. **Compare coverage.** In [Sources](../capabilities/catalogue/sources.md#citation-coverage), cite one value
   twice from the same work and another from two works. Distinguish a sole reference, overlapping
   evidence, an uncited value and an incomplete comparison. Test **View fact** and return to the
   same expanded group. Withheld values cannot affect the counts. Changing the reading must retire
   the previous disclosure.
5. **Inspect credits.** Follow a byline to [Credits](../capabilities/catalogue/credits.md#credits-directory).
   Compare the original and alphabetical orders, open a role and inspect a translation on its
   edition. Check a game team, a software application and release, actor and voice pairings,
   credited name, position, Character and return. Book roles have peer headings and one column
   of names. Keep qualifiers with the contributor and citations in Sources.
6. **Check spoilers and layout.** Inspect the shared controls and inline wrapping. Reveal a blurred
   row once without navigating. Keep it readable until reload or a change of reading. A hidden row
   cannot name a group or influence sorting. Continued and failed pages retain controls.
   Apply the [overview contract](../capabilities/catalogue/overview.md#reading-first-overview) to Book, Screen,
   Game and Software. On desktop and phone verify the Book cover handoff to tabs, independent
   contributor links, useful compact facts, labelled expansion in place, actions and return.

For curated Collections, Everything and entries with personal state, check the source navigation
and destination separately. Hydrate private facts independently. Add real Zone routing or an
installed TypeList slot when starting there. Preserve the producer checks for uncapped and Context
relations in `services/kernel/test/semantic/` and
[imported fields](../../specs/imported-field-outcomes.test.ts). Prove contribution, import review
and identity resolution on the served editor as well.

## Search page

As an anonymous zh-Hans reader, search three matching Books whose native order differs from insertion
order. The `search-page` case uses real index and facet responses. Check localized unique light-novel
and harem Concept labels, correct typeahead, native order and no engine totals. Include public and
withheld classification controls.

- On a submitted page with at least two visible catalogue identities,
  [analyze that page](../capabilities/catalogue/entity-analysis.md#compare-a-page-of-results). Open a shared credit or
  genre and return. Change pages and verify the sample changes. Do not group two people solely
  by their displayed name or count non-Subject hits as Subjects.
- Verify Collection filters on curated, Everything and personal-state lists through the personal
  driver. Keep private population filters private. Verify configured presentation with
  [page outcomes](../../specs/pages-outcomes.test.ts). Test routed Zone search on its own reader.
  [Search outcomes](../../specs/search-outcomes.test.ts) remain with Search.

## Publication metadata, sitemaps and sharing

Use `published-vertical-metadata` and `public-discovery-and-cache`. Check every launch locale
as anonymous crawler and reader, a member warming the cache, another member, a verified agent and
an editor with access to otherwise withheld evidence.

- Compare visible facts, sharing previews, canonical URLs and safe JSON-LD across seven examples.
  Require Book author, length, form and tag. Check Recipe instructions, diet and `PT25M` cooking
  time. Preserve distinct game and release identities. Each person, organization and automated
  account has one public identity page.
- Withheld author, tag and source sentinels must be absent from HTML and JSON-LD. Redirect a stale
  zh-Hans slug to its localized canonical path and a verified agent Subject to the handle. Use the
  configured alternate public origin when present.
- Check robots and every sitemap shard against the complete native feed. Use 23 eligible resources
  of each kind, private, unlisted and taken-down controls, small pages and one nonterminal empty
  page. Only emit a last-change time when known. Include public curated Collections.
- Warm a public page while signed in. Private facts must stay absent for anonymous and other readers.
  On hydration require the original viewer's current authority. Keep Library routes disallowed or
  noindex as applicable, filtered and Search pages noindex and nonpublic Zone routes noindex.
  Use the general Subject URL for shared facts reached through a Zone or configured list.

[SEO](../capabilities/search/seo.md) owns the publication rules. Semantic, Content and Commerce produce their native
feeds. Web consumes exports and serves documents. Overlay HTML, sharing heads, JSON-LD, Home
TypeList admission and question-management transport fixtures cannot establish integrated delivery.

## Page states

Use `page-states` with an anonymous reader, owner, suspended account, real dependency outage and
cold Subject projection held behind its worker.

| Condition                                | Expected reader behavior                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Preparing projection                     | Useful retryable page. Do not cache the error                                                                       |
| Unavailable owner                        | Unavailable page and `Retry-After`                                                                                  |
| Private Collection requested anonymously | Same 404 as an unknown Collection                                                                                   |
| Successful sparse page                   | Keep the exact opaque continuation even with zero visible rows. Offer the next native read without automatic refill |
| Terminal public list with no rows        | Explicit localized empty state                                                                                      |
| Suspended personal request               | [401 challenge](accounts.capabilities.md#authentication), no personal content and no renewed session                |

Apply [loaded-content continuity](../design/lists.md#keep-loaded-content-visible-during-updates)
during same-scope reload. Keep the committed body and metadata until the current result settles.
Show the shell's top progress indicator for foreground route and explicit query reads unless another
visible loading state covers them. A confirmed refusal or known scope change retires the affected
body, metadata and callbacks together. Retry from the admitted continuation with current locale,
viewer and CSRF provenance. Preserve native observation times and action advice. Route identity
cannot grant Subject actions.

- **Question and label history.** Use `@rezics/client` runtime schemas and the existing Stay/Leave
  control. Re-rendering an equal address preserves the admitted read and focus. Changing it retires
  authority. Keep the closed notification-kind decoder and settlement and server-boundary assertions.
- **Subject.** Filter viewer and actions once in `cataloguePageBody`. Admit identity recovery only
  on HTTP 202. Poll its Location under the current session until `done:true`, then follow the
  supplied canonical return. Provide a QueryClient when the router has none. Isolated markup shares
  this composition without a RouterProvider. Use the visit's `currentHref` or Subject fallback
  for tag return.
- **Community.** Preserve native cards, current Context and tabs from composition. The overview
  cannot invent review or discussion tabs. Omit `subject=` write destinations without native advice.
- **Collections.** Link public CollectionList destinations independently of private management.
  Hide an empty preview slot even when wrapped in artwork. Retain continuation on sparse paged
  results. Recheck personal Everything, routed Zone and configured TypeList states through those
  actual entry points.
- **Copies.** With an indeterminate session show unavailable and a safe sign-in link. Start no
  private read. Include Subject `types` for covers. Deleting the last visible copy keeps first-page
  recovery available. During an uncertain command keep that recovery visible but inert.

Keep focused Subject community, CollectionList, Copies session and Person Location checks.
The isolated Auth metadata fixture supplies `trustedAccessPorts`. Keep the native path independent
of component test doubles.

## Library, Collections, progress and copies interfaces

Use `library-surfaces` and the [Library acceptance criteria](library.md). Keep the production
`LibraryApplicationBoundary`. Exercise an owner, another account, a visitor, a delegated or unscoped
caller and a token issued before [suspension](accounts.capabilities.md#authentication).
Keep sparse facts unknown.

1. **Build the Library.** Track a Book and Recipe. Check boundary and unknown word counts, form,
   tags and Recipe cooking histories. Use state-only, label-only, history-only and holding-only
   records alongside shell-only and follow-only controls. Test two profile releases, independent
   private labels, progress and copies. Inspect personal hydration separately from catalogue pages.
2. **Compare memberships.** Across real pagination compare the public catalogue, a curated
   Collection, Everything without a state and the person's selected state. Keep filters available
   anywhere the shared Collection abstraction appears. Check the same filter for Books over
   1,000,000 words with the harem tag across supported lists and a permitted Zone mount.
   Include withheld facts and overlapping sources. Verify shared Subject controls through the
   configured TypeList slot separately.
3. **Edit a Collection.** Verify visibility as owner, other user and anonymous reader for public,
   private and unlisted Collections. Exercise first, after and last placement, moves, notes,
   deletion and duplicates across pages. Browse destinations and occurrence anchors within bounds.
   Review exact duplicate occurrences, transfer atomically and recover both source and destination.
4. **Follow a member.** Inspect public Collections containing the Subject with the exact native
   total and opaque continuation. Open one, return and add the Subject to a later owned curated
   Collection. Composed Members use explicit bounded continuation, canonical deduplication,
   announcements for newly visible items and keyboard focus recovery.
5. **Publish.** Distinguish built-in dynamic Collections from user-saved queries. Publish only
   the selected facts. Use anonymous provenance to check public export order as schema.org ItemList.
   Another account must see none of the owner's private state, labels, copies or progress.
   [Follows and owner counts](accounts/authority.md#follow-owner-counts) have their own readback.
6. **Recover.** Exercise private export and separate entry and label, Collection and progress
   recovery visits. Completed export bytes stay bound to the original caller. Upload the exact
   archive accepted by the installed version. Check the owner and another member on the actual
   pages and in Kernel. Unsupported fields cannot offer actions. For personal list imports keep
   independent review and consent for Library changes and scores.

Retain [Library outcomes](../../specs/library-outcomes.test.ts),
[dynamic Collections](../../specs/dynamic-collections-outcomes.test.ts),
[profiles](../../specs/library-profiles-outcomes.test.ts), [labels](../../specs/library-labels-outcomes.test.ts)
and [listing freshness](../../services/kernel/src/library/listing-freshness-contract.md#verify-native-behavior). Confirm each
source-to-destination journey separately from the owner operations.

## Session transport, uploads and downloads

Use `session-transport` for the owner, a different user who knows the URL, an anonymous visitor,
a suspended account and a revoked session. Use actual Auth sessions, an upload intent, completion,
public and private attachments and source fences. The backend for frontend (BFF) must preserve
caller identity and the current native decision on **every** request.

- Exercise covers and media through catalogue and curated pages, shared TypeList media, private
  Everything and the owner's own state. Verify the routed Zone and a delegated agent separately
  with their own session fixtures.
- Reserve, upload, complete and attach as the owner. Refuse another reader and an anonymous
  download. Revoke or suspend before completion, then try completion and download again.
  Treat a signed redirect as a transport step only.
- For a Realm appearance retry, keep the file with the original caller and finish the same
  reservation for that Realm and purpose. A rejected image removes retry and leaves appearance
  unchanged. Exercise [publishing and replying with an attachment](../../apps/web/tests/native/publish-attachment-reply.host.test.ts),
  including type refusal and recovery.

Preserve [media outcomes](../../specs/content-media-outcomes.test.ts),
[Content disclosure](../../specs/content-disclosure-outcomes.test.ts) and
[session authority](../capabilities/accounts/sessions.md). Separate a direct fixture request from an
observed browser request.

## Auth pages

Use `auth-journeys` for a new visitor and a returning person with actual issued credentials,
consent scopes, session epochs and step-up. Repeat with revoked and suspended accounts.
The [account outcomes](../../specs/account-lifecycle-outcomes.test.ts) and
[authorization cases](../../specs/account-authorization-outcomes.test.ts) govern identity.

- Start from a guarded page or shared sign-in entry. Establish signup and sign-in, a safe
  requested return and sign-out. Test a Subject, private Library, curated action and routed
  Zone return separately. TypeList contributes shared entry navigation only.
- Open Security from the Web account menu. Review website standing consent separately from
  third-party approval. Resume the original native Security page after step-up. A delegated
  agent and principal require their own fixture. An operator's session cannot stand in.
- Visit Web Settings and the Auth deletion page. Stop before deletion in this navigation case.
  [Actual deletion](accounts/lifecycle.md#terminal-erasure) needs a separate, isolated graph.
  An unknown session must show unavailable and a safe sign-in link before any private loader runs.
- Stop the page-app process group while the first user keeps the website and issuer session.
  Start serving the pages from that issuer again. A second user must sign in under a separate
  context without inheriting the first user's session.

## Community and content surfaces

Use an anonymous reader, author and ordinary member, moderator, banned member with independent
read authority, outsider, suspended account and notification recipient. Exercise public and
protected Realms, paged discussions, revisions and licences, privacy-threshold Global votes,
private Realm controls, moderation decisions and notices.

- An anonymous reader can read a public Realm and every discussion sort, thread, published Post
  and reply. Refuse creation, join, reaction, posting and revision. A protected non-member sees
  an unknown-equivalent 404. After actual owner admission verify reading and posting.
- Publish and revise attributed content. On explicit history continuation focus the newly admitted
  revision heading. Give empty and terminal pages a concise localized status. Keep retry focus
  through failures. An old scope cannot announce or focus stale content.
- Check ratings and reviews against the exact target, question and audience. Private Realm figures
  cannot appear in the public index. Report readable content, resolve as the proper owner, inspect
  the affected-author receipt and appeal. Verify reply, mention and moderation notices in the app,
  including preferences and source access **at send time**. Email is outside this scope.
- Check protected bans over independent reads and [suspension](accounts.capabilities.md#authentication).
  A Collection links to shared conversation routes. Everything supplies no discussion membership.
  Use dedicated visits for private notices, settings and moderation queues. Test routed Realm
  composition and configured discussion and rating slots separately.

The publication suite covers public inventory, cache isolation and protected private hydration.
Verify interaction through the mounted paths and the native drivers for
[community](../../specs/community-outcomes.test.ts), [threads](../../specs/content-thread-outcomes.test.ts)
and [notices](../../specs/content-notification-outcomes.test.ts). Keep the rating and moderation
cases with Content. A public URL cannot establish successful participation.

## Staff workspace

The [workspace](../../apps/web/src/staff/README.md) opens each current duty independently. A reader with
no duties sees an empty state. A partial failure preserves other authorized links and allows retry. Replacing
the session clears the previous directory and any private results. An expired account selection cannot become
a public content search. Reviewers can follow a scoped task into the existing case, hand it off for acceptance,
review an exact account or examine an authorized activity page. A suggested grant remains editable until
explicit confirmation. The [coverage map](../../apps/web/.storybook/coverage/accounts.md#staff-workspace) names the routed
examples. The Web native staff tools and Board discovery journeys own entry and scope acceptance.

## Zones as routed sites

First-public acceptance uses a configured static address, localized authored page and browser
return. Apply [Zone scope](../products/scope.md#public-systems) before testing any saved scope, direct
catalogue source or mounted Collection. Those paths require explicit grants.

- For a permitted mount, choose the Zone editor, anonymous visitor, owner of a private mount,
  another member and banned or suspended callers. Use a curated Collection and overlapping
  saved scope, public, private and unlisted controls, long Book, form and tag filters, Recipe
  controls, withheld facts, aliases, duplicates and sparse pages.
- Check native `readPage` slots, useful preparation, native order, unique targets across
  overlapping sources, opaque Zone continuation and server-rendering isolation of private mounts.
  A private owner population can never become public through routing. Recheck personal session
  and media access on every request.
- Open the canonical Subject in the same tab. Inspect the public facts and return to the same
  Zone. Keep `/search/list` for Global TypeList controls. The Zone reader owns its own list.

Verify [Collection source composition](../../specs/collection-source-outcomes.test.ts) through
Semantic and [configured slots](../../specs/pages-outcomes.test.ts) through Search with their
native drivers. Neither a public destination nor a personal control alone proves the routed
journey.

## Checkout start and return

**Closed for the first public release.** Retain [Commerce](../capabilities/economy/commerce.md#system-boundary-and-release-status)
authority for this separately granted flow. Points remain deferred. Use the buyer, an unrelated
account, an anonymous visitor and a token issued before suspension.

- Inspect two equally priced offers with different targets, controlled checkout snapshots and
  public and private benefits. Follow an offer from the catalogue, a shared Collection or routed
  Zone. Library discovery and configured lists can link to an offer but cannot fulfill a purchase.
- Use `checkout-journey` for return before settlement, paid receipt and entitlement, and failure
  without an entitlement. A redirect proves no payment. Recheck downloads in `session-transport`.
  Preserve the [native order and fulfillment cases](../../specs/commerce-outcomes.test.ts).
- Fixed-Edition buyers must recover the exact order, entitlement and both independent list positions
  using route state and fresh private admission. Keep canonical reader links public.
- For Creator Sales inspect the exact supplied sale. Follow localized offer and Subject links,
  then return through fresh admission to the same opaque cursor. Distinguish charge unit, tax,
  settlement, timestamp and payout. Statement periods and lines keep their own authority.

## Implementation owners

Choose the module closest to the operation. For shared route ownership see
[Web boundaries](web.md#ownership).

<!-- prettier-ignore -->
| Journey | Detailed owner |
| --- | --- |
| Shared navigation and Subject purchase entry | [Shell navigation](../../apps/web/src/shell/README.md#navigation-contributions), [purchase slot](../../apps/web/src/features/pages/overview.md#subject-purchase-entry-slot) |
| Composed member continuation | [Page composition](../../apps/web/src/features/pages/lists.md#composed-member-continuation) |
| Collection placement and containing-Collection return | [Placement](../../apps/web/src/library/collections/editor/collection-placement-journey.md), [Subject Collections](../../apps/web/src/library/subject-collection-journey.md) |
| Library shelves, native preferences, active progress and descriptive facts | [Library](../../apps/web/src/library/README.md), [Progress index](../../apps/web/src/library/activity/progress/progress-index-windows.md), [episode checklist](../capabilities/library/episode-progress.md) |
| Export, archive recovery and personal list import | [Private export](../../apps/web/src/library/private-export/README.md), [entry/labels](../../apps/web/src/library/archive-entry-recovery.md), [Collections](../../apps/web/src/library/archive-collection-recovery.md), [imports](../../apps/web/src/library/personal-list-import/review-and-retry.md) |
| Commerce reader lifetimes, offer/Edition review, sales and buyer return | [Creator reading](../../apps/web/src/checkout/creator-sale-reading.md), [buyer history](../../apps/web/src/checkout/buyer-history-navigation.md) |
| Realm members, current bans, claim review and My Realms | [Members](../../apps/web/src/community/members/README.md), [bans](../../apps/web/src/community/realm-ban-lifetime.md), [claims](../../apps/web/src/community/realm-claim-current-review.md), [My Realms](../../apps/web/src/community/my-realms-lifetime.md) |
| Realm page composition, catalogue/ranking handoff and selected publication | [Page lifetime](../../apps/web/src/community/realm-page-lifetime.md), [catalogue entry](../../apps/web/src/community/realm-catalogue-navigation.md), [publication](../../apps/web/src/community/realm-publication-lifetime.md) |
| Graph selection, exact return and catalogue family recovery | [Graph](../../apps/web/src/features/pages/graph-browser/README.md#selection-and-return), [catalogue editing](../capabilities/catalogue/corrections.md#specialist-reading-and-correction) |
| Resource/acting-as/transfer identity and lifecycle fixture reconciliation | [Resource access](../../apps/web/src/accounts/resource-access/README.md#recognizable-and-exact-identity), [lifecycle](../../apps/web/src/accounts/lifecycle-controls/README.md) |
| Auth transfer hierarchy and action-adjacent warnings | [Auth](../../apps/auth/automation.md#operator-transfer) |
| Subject ratings, populations and sourced classification/Character identity | [Subject pages](../capabilities/catalogue/scores.md#scores-on-pages) |
| Private ratings and classification inventories | [My ratings](../../apps/web/src/ratings/own-votes/README.md), [classifications](../../apps/web/src/ratings/own-classifications/README.md) |
| Subject community citations/actions and native conversation activity | [Community](../../apps/web/src/features/pages/subject-community-entry/README.md), [activity](../../apps/web/src/threads/thread-activity/README.md) |
| Server drafts and current-context post history | [Drafts](../../apps/web/src/threads/own-drafts/README.md), [history](../../apps/web/src/threads/post-history-lifetime.md) |
| Settings watch inventory and current Inbox context/individual acknowledgement | [Settings](../../apps/web/src/settings/notifications.md#watches), [Inbox](../../apps/web/src/inbox/README.md) |
| Ordered Source closure and useful default coverage | [Search Source delivery](../../services/kernel/src/search/docs/runtime.md#source-closure) |

## Second-scope interfaces

Retain the original interface acceptance for later delivery. Verify that a reader can return to
Home and to a selected Following target. Check public Collection, review and Realm discovery
independently of Search by Book. A missing native producer blocks that positive path only.
Use [public scope](../products/scope.md) before scheduling acceptance.

<!-- prettier-ignore -->
| Journey | Detailed owner |
| --- | --- |
| Saved query create, reopen, owner management and explicit publication | [Saved-query directory](../../apps/web/src/library/collections/directory/saved-query-directory.md#save-and-reopen-a-query), [results](../../apps/web/src/library/collections/reader/saved-query-results.md) |
| Common advanced facets and retained operands | [Library filters](../../apps/web/src/library/collections/README.md#collection-filters) |
| Reviewed resource scopes, selected labels and rating populations | [Scope editor](../../apps/web/src/search/resource-condition-editor.md), [Search](../../apps/web/src/search/criteria.md#filters-and-condition-authoring), [rating population](../../apps/web/src/search/rating-population.md) |
| Pins, opening, slow mode and watch | [Pins](../../apps/web/src/threads/board-pins.md), [reading](../../apps/web/src/threads/navigation.md#publication-reading-and-return), [slow mode](../../apps/web/src/threads/slow-mode.md), [place watch](../../apps/web/src/threads/board-watch.md) and [thread watch](../../apps/web/src/threads/actions.md#thread-watch) |
| Following inspection and public discovery | [Following](../../apps/web/src/library/following-reading/README.md), [Collection directory](../../apps/web/src/library/public-collection-discovery.md), [mixed discovery](../../apps/web/src/search/discovery-public-results.md) |
| Staff workspace, duty discovery, search, assignment, permissions and activity | [Staff](../../apps/web/src/staff/README.md), [operator stories](../../apps/web/src/stories/staff/README.md) |
| Moderator directory, queues, exact cases, appeals, history and affected-author receipt | [Directory](../../apps/web/src/moderation/workbench-queue/README.md), [cases](../../apps/web/src/moderation/workbench-case.md), [moderation](../../apps/web/src/moderation/README.md) |
| Bulk review keyboard recovery and bounded-memory integration regression | [Moderation regression](../../apps/web/src/moderation/README.md#bulk-review-focus-regression) |
