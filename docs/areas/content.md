# Content and communities

## Outcome

Readers, authors, members and moderators can publish and discuss content, rate and review subjects, receive eligible
in-app notices, and resolve reports. Current disclosure, authority, attribution, references and erasure apply across
publication places, threads, posts, media and Realms.

## Done when

- Readers, authors and moderators create, read, page and revise threads, posts, replies and exact revisions through
  mounted APIs. Thread creation is one partition command; edits create immutable revisions. Canonical RFC8785 bytes
  are stored as `bytea` with SHA-256, SPDX licences and exact references under the
  [document package](../../packages/document/README.md). Persistent publication-place pins never grant visibility; active, hot
  and newest continuations skip pinned threads without losing sparse-page progress under current container-chain
  disclosure.
- A creator can run a public or protected Realm with its own discussions, rules, membership and moderation
  before choosing an encyclopedia Context. A manager can enable a catalogue later. In a configured Realm,
  readers can open a Character, work or Concept from a category, read its discussions, start a
  discussion and follow that Subject. Category membership is scoped to the category's curated or configured
  population, and a category subscription receives newly published discussions matching current members.
  Realm or Global publication authority governs each discussion. Each place owns its discussion and review publication
  policies, moderation queues, pin order, posting interval and opening watches.
  [Subject discussions and retirement acceptance](../../services/kernel/src/content/README.md#realm-subject-discussion)
- People with an explicit platform grant save a resource once in their private Favorites Collection. They can edit
  a note, reorder a save or share its target, and open it on another signed-in device. Unsave leaves curated
  placements intact. Source withdrawal hides the target and preserves the owner's note. [Favorites](../../services/kernel/src/content/private-favorites.md)
  owns the rollout, disclosure and account-erasure contract.
- Writers publish [interactive maps](../../apps/web/src/threads/subject-boards/maps.md) with a Post. Readers can locate a Subject on the drawing or in the list, control spoilers and follow current links from an admitted revision.
- Authors and Realm managers publish [world atlases](../atlas.md) that connect exact map revisions.
  Readers can enter a building, follow events through time, share a released view across Posts and books
  and continue their own playthrough. Access to each drawing still depends on its original Post.
- Discussion authors publish polls with text or catalogue Subject choices. Eligible readers cast, change,
  and withdraw a ballot while the poll is open. Closing, privacy, and both author and voter erasure follow
  the [community poll contract](../../services/kernel/src/content/README.md#community-polls).
- An author can [start a Book](../../services/kernel/src/content/manuscript.md) and save a private chapter
  without a Thread, Post or posting permit. An author may instead start from a real Post or include one later.
  Moving an occurrence preserves its identity and source. Authors compare revisions, select the exact text and
  explicitly publish a frozen outline. A new save leaves the release intact. Unselected drafts stay private.
  Readers need current access to each source, including any revocable permission for a private Post.
  [Native API acceptance](#acceptance) and
  [Web's mounted author and reader acceptance](web.md#acceptance) are separate launch gates for complete books and
  hosted novels. Chapter body-language choice uses explicit draft associations and immutable publication selections
  of actual authored title/body alternatives under the [native contract](../../services/kernel/src/content/hosted-chapters.md#chapter-body-languages);
  language preference never rewrites an exact selected body. Record a legacy parity comparison against the read-only `../rezics` behavior baseline at `95167ceab`,
  meeting or exceeding it and demonstrating at least one improvement, such as stable exact chapter links across
  moves plus atomic published-revision selection. A flat native first slice alone does not satisfy the launch gate.
- Reports retain exact anchors. Takedown targets the resource partition and security revision. Erased revision bodies
  become `NULL` while exact references disclose erased availability. Author thread erasure makes bounded durable
  progress with current per-post authority; point erasure and takedown keep their synchronous contract.
- Media reservation, uploader-bound completion, derivative processing, current downloads and bounded collection of
  abandoned objects work across the Kernel and site Worker, preserving reserved, uploaded, available and rejected
  states, same-partition claims, the 24-hour collection boundary and the Sharp width ladder.
- A creator with the Global creation grant can open a Realm immediately. Choosing a catalogue at creation
  or later requires access to the selected [Context](../../services/kernel/src/community/README.md#realm-commands-and-reads).
  The Realm owns its stable identity, optional address, membership, roles, bans, publication policies, slow
  mode, watches and local Subject selections. Publication grants no global Subject ownership or rights.
  A ban denies protected reads immediately while removal continues.
- Reactions, ranking, Realm rating sorts, subject ratings and reviews expose only eligible aggregates with declared
  freshness. Reports, independent appeals, in-app reply, mention and moderation delivery honor current read access,
  send-time access and preferences.
- Public Collection, review and Realm discovery, mixed Home and moderator work follow their owner disclosure rules.
  The moderator directory stays unavailable where authoritative Access currentness is unavailable; exact and manual
  report queues remain independent.
- Articles and non-book hosted works stay grant-closed until polished; media retains its existing [public-scope
  policy](../scope.md). Email and account mute/block remain deferred under [public scope](../scope.md).

Decision: uploader-inventory snapshots carry the original request deadline through checkout and transaction control;
late checkouts issue no SQL, and expired or uncertain native work discards its connection without queuing rollback.

Completion covers the scoped outcomes on main with recorded HTTP/API, native command/effect/relay, default-worker,
growth, installed public-root/callable, applicable browser receiving and promoted-commit checks. Specified,
implemented, exposed, tested and promoted remain separate stages; documentation advances none.

## Scope

Content includes Kernel content, community and rating services and their composed product outcomes: publication places, threads,
posts, media, publication, reactions, ratings/reviews, Realm rating sorts, moderation, slow mode, watches, discovery
and minimal in-app notices. Content owns Book structures, manuscripts and Post revisions. Web owns the shared Studio and
book reader, document package, editor, media transport and shared browser lifetimes. Accounts owns membership
authority, preferences and lifecycle ports. Semantic owns Book/Series/Edition bibliography, subjects, Context and
identity. Commerce owns personal Library, follows, Collections, financial and rights authority. Search owns public
discovery sources, results, continuations and their query and default-worker assembly.

Decision: Report and moderation reads use one Content-owned repeatable-read transaction wrapper for the full original
deadline; unresolved native I/O is discarded without queuing rollback behind it.

Decision: Bounded read callers preserve PostgreSQL query timeouts, array rows and exact result types; Library dashboard
reads retain their separate savepoint and accounting lifetime.

Decision: Content owns large-serial Book release-candidate acceptance; Web links to it for the mounted journey.
Chapter, outline and complete-release size has no 512 ceiling; request envelopes, pages and preparation steps may
follow [architecture bounds](../architecture.md) without limiting total book size. Authors publish a new chapter or
exact selected revision with bounded index/ancestor work and an atomic pointer change, without copying/revalidating
prior chapters. Initial and whole-book builds use exact bounded resumable steps; the prior release stays visible until
atomic publication, and work stays private before the first release. Staged advance preflights current receipt
authority, reads foreign attachments, then refreshes same-attempt Access evidence before the original deadline.

Decision: The kernel route inventory lists `prepareRelease` and all six installed preparation-stage methods using
internal `/$method` paths; activation routes remain with their existing owner. Pin that unmounted factory with the
HTTP candidate composition and the Kernel inventory absence assertions; KernelClient stays preparation-only until
mount.

Decision: Hosted version write handles retain `Value` through an erased optional private unique-symbol member, so
`hostedVersionSequence` infers node values without adding runtime state.

[Knowledge](../knowledge-workspaces.md) supplies reusable ordered structure capabilities. Book publication selection,
release lifecycle and current authority remain product-owned by Content; reuse does not import Knowledge's rollout
scope or make an outline an authorization source. These requirements leave physical storage to implementation.

## Ownership

Content owns `services/kernel/{src,db,test}/content/**`, `community/**` and `rating/**`.
[Content](../../services/kernel/src/content/README.md),
[community](../../services/kernel/src/community/README.md), [rating](../../services/kernel/src/rating/README.md)
and [deletion](../deletion.md) own the detailed behavior. Content owns mixed Home composition through the existing
Home port; Search owns the public discovery source/result/continuation entry, real adapters, query/default-worker
assembly and minimal caller migration. No second renderer or private Library merge is introduced. Semantic owns its
small acyclic reader for Copy/census/relocated mapping and narrow binding/import repair; Commerce owns Copy/Follow
semantics, Library and showcase Collections. Content retains census, reaction/Rating, native compiler,
installed-root, original mapping and growth acceptance.

Decision: Each own-draft census and source-home snapshot uses the active request deadline or a fresh 5,000 ms
maintenance-read budget. Expiry leaves the page frontier unconsumed; repair keeps key order and advances progress only
after every locator has completed the existing receiver-before-acknowledgement sequence.

Content's existing `document-public.ts` owns the public document schema, type and mapper consumed by routes and
Semantic. One official-client publisher owns compiler and construction inputs, schema/module/bootstrap/dependency
closure, generated callables, declarations and exports. Web consumes installed contracts without local DTOs, casts,
private native imports, generated edits or another publisher. Content supplies Board, work and edition publication
helpers; Imports owns its persona/seed wrapper and dev stack, Commerce its ranked/grid/mixed showcase Collections,
eligible offers and rights, and Accounts operator bootstrap, replay after revocation and atomic grant/receipt/event
behavior. Web completes membership/publication through its existing current-source host
after authoritative acknowledgement, admitted refresh and committed render, then focuses the eligible supplying
shelf. Return destinations cover entry only; preserve retired/unknown guards and uncertain commands without a new
host, interception or storage. Standalone ReviewList/ThreadList mounts work without Router; directory and
Previous/First controls navigate only, while selection changes reset selection-bound cursors under native authority.
The [Home](../../apps/web/src/features/feed/README.md), [threads](../../apps/web/src/threads/README.md),
[Content](../../services/kernel/src/content/README.md), [community](../../services/kernel/src/community/README.md)
and [rating](../../services/kernel/src/rating/README.md) owners retain the detailed receiving and lifecycle rules.

The shared rules are owned by [architecture](../architecture.md),
[Access](../../services/kernel/src/access/README.md),
[commands](../../services/kernel/src/command/README.md),
[events](../../services/kernel/src/events/README.md), [durable work](../../services/kernel/src/work/README.md),
the [document package](../../packages/document/README.md) and [deletion](../deletion.md). Consumers adapt to
producer-owned interfaces; Content does not copy another module's storage or authority.

Decision: Content contract/core/application/adapters separate ambient operands and native effects; composition
installs activity, current review context, exact document-media and bounded mention capabilities with real Access
reading adapters. Explicit optional outcomes preserve unknown/deleted identities, historical citations, exact
revision anchors and partial sibling presentation. Existing closed reading/history shapes and final native
authorization remain; HTTP mapping stays at the compatibility boundary. Focused application/composition tests pin
these states without new stories. Runtime/growth acceptance stays with the designated release walks. Platform defineModule
is undelivered, so contentDeclaration()/contentHttpDeclaration() remain. Work registrations compose in
composition/work-modules.ts; startWorker binds Content and shares the original database pool with WorkClient and
composeWork. Native queue registration refuses a stub; edition consent stays explicit with no pool WeakMap.

Decision: pin Community construction with declaration inventory, ambient deadline refusal, and one populated Realm
witness revision/replay native test including stale work; no extra stories. Domain clocks stay required on holders;
deadlineNow is a separate ambient; Access-facing public entry includes realmReadEligibility. Command pools supply
declared receipt keys before setup and grants; `createKernel` reuses a pool ring when composition omits `receiptKeys`.
Policy catalogues drop resource types that did not resolve for the mounted action subset. JSON-array readers bind
keys as text so `jsonb_to_recordset` never sees a non-array. Composition tests compare installed roles with
`accessActionCatalogue` of the mounted routes. The Realm minting test records `preparePage` for the Global parent.
An explicit catalogue choice adds the Context check to that same attempt. Authorization binds the Context evidence
deadline to that attempt. Growth isolation pools that run authored erasure commands bind the same dedicated
receipt-key ring as HTTP fixtures. GrantDeniedError maps to forbidden before its write-denied superclass. Native HTTP
fixtures carry dedicated receipt keys and the shared 30s request budget. Sequential fixtures unfence and re-issue tokens at the current
authentication floor after suspension and never decrease `minimum_authn_epoch`.
Boolean Realm-read and publication disclosure checks conceal eligibility `not_found` as a closed miss;
a metadata revision rechecks current visibility. The publication list fixture deletes
`search_selection_state` then the subject under Semantic erasure cleanup. Existing realm visibility
and publication disclosure tests pin those states; no extra stories.

Decision: mixed Home construction is one Content feed application over continuation, public-summary and
presentation ports. Library and Semantic own the real Continue and disclosed-summary adapters; composition
binds them once. HTTP mapping stays on the existing feed route. Missing authority is unavailable. Fewest
tests pin those states in `feed-application.test.ts` and `feed-composition.test.ts`; the existing Content walk
keeps runtime acceptance. No extra stories. Destination kinds stay distinct union members so thread, subject,
collection and account extract; public summary/Continue schemas stay TypeBox objects for composition and stamp the Content contract page types. Cover
credit obligations stay the CC literals. Existing feed tests keep their assertions.

Decision: compose Realm community, exact disclosure and Subject scope as one Content application over
consumer-owned ports; bind independent Community/Semantic evidence and Search execution at existing roots.
Focused identity, unavailable-authority and final-currentness tests preserve existing outcome assertions; no extra
stories or positive default-journey claim. Typing is implementation acceptance; the release walk owns runtime acceptance.

Decision: Own Realm directory snapshots carry one request deadline through checkout and every transaction statement;
in-flight timeouts discard the connection, and cleanup never queues rollback after expiry.

Decision: Rating counted preparation/read/finish and vote admission consume required Rating application ports;
Semantic supplies native adapters through composition. Rating owns exact readback and vote events; Semantic owns
immutable review operands. Extend vote-review for original actor/Pool/deadline/transaction handoff, receive installed
repair/default-worker acceptance, and leave native/browser/growth receiving to the designated release walks. See the [Rating boundary](../../services/kernel/src/rating/README.md#vote-and-semantic-application-boundary).

Decision: source-statistic and source-observation reads carry the request deadline through checkout, repeatable-read
fence snapshots, queries and cleanup; late or uncertain native work discards its connection, while settled snapshot
errors roll back within that deadline.

## Dependencies

Requires Accounts membership, role, ban, preference and lifecycle ports; Access authorization and resource grants;
Semantic subject and Context publication; Commerce Library, follows and Collections; registered Kernel commands,
events and durable work; Web uploader transport and authenticated pages; and Search's public discovery projections.
Content owns only its composed outcomes and native adapters.

## Acceptance

Native book API acceptance covers author draft management, nested part/chapter add/reorder/move, chapter editing,
history/comparison and explicit atomic publication of exact TOC/body revisions. Read back the frozen public selection
after further draft edits and moves; exact chapter links retain their selection, and unauthorized readers cannot read
private drafts. Record the legacy parity comparison and demonstrable improvement required above. This gate does
not replace [Web's mounted discovery, Library, Studio and reader journeys](web.md#acceptance).

Large-serial Book release-candidate acceptance additionally requires these native cases and their mounted journey
on the same candidate:

- **Incremental release.** Starting from a published large book, publish one new chapter, then update one chapter to
  a selected exact revision while a newer private revision and unpublished siblings exist. Anonymous readers see
  only the selected release; admitted members retain their ordinary access. Later draft edits and moves do not alter
  prior versions or their exact chapter links. Current native read authority still applies to those versions.
- **Complete release.** Prepare a large first release and a whole-book update from exact occurrence/revision
  selections across multiple bounded steps. Resume after interruption without restarting completed work or changing
  selections. Readers see the prior complete release throughout preparation, then the complete new release after
  one atomic pointer change; no partial TOC, private sibling or unselected body becomes public. A first release is
  unavailable publicly until complete.
- **Current admission and recovery.** Exercise changed draft/outline selections and revoked author or reader access
  during preparation and before activation. Preparation never substitutes for current native publication admission
  or read authorization. A stale selection cannot silently publish newer revisions; require a fresh explicit
  selection. Replay preserves the original command result without duplicate release effects or reactivation of an
  older release. Incomplete, cancelled or superseded preparation cannot advance the public pointer; resume an
  eligible interrupted preparation explicitly, and reclaim abandoned preparation in bounded steps.
- **Counted growth.** Cover 511, 512 and 513 chapters and outline occurrences, then representative books with 1,000
  and 10,000 chapters, including nested parts and unpublished siblings. Grow unrelated siblings and descendants
  while counting examined index keys/rows, ancestor work, reads/writes, authorization, validation, expanded/output
  bytes, history, events and cleanup. Single-chapter publication stays within its declared local bounds rather than
  growing linearly with the book. Initial and whole-book preparation have bounded steps and O(n) or O(n log n) total
  work, without accumulated-result copies or repeated full-prefix scans. Response limits alone are not evidence.
- **User journey.** On that same release candidate, an author uses Studio to select and publish, an anonymous reader
  opens the frozen TOC and exact chapter links, and a member discovers the book, adds it to personal Library, saves
  progress and continues reading. Include preparation, interruption/resume and stale review recovery through the real
  APIs and mounted pages. [Web](web.md#acceptance) owns the interface evidence; native results alone do not pass it.

Use [capability acceptance](content.capabilities.md) for frozen scenarios and stage distinctions,
[thread outcomes](../../specs/content-thread-outcomes.test.ts),
[disclosure outcomes](../../specs/content-disclosure-outcomes.test.ts),
[media outcomes](../../specs/content-media-outcomes.test.ts),
[notification outcomes](../../specs/content-notification-outcomes.test.ts),
[community outcomes](../../specs/community-outcomes.test.ts), native content/community/rating and
[deletion acceptance](../../services/kernel/test/content/erasure-workflow.test.ts).
Cover anonymous, author, member, moderator, banned, suspended and protected non-member personas. Exercise mounted
HTTP/API, real command/effect/relay and default-worker paths. Use owning kernel checks, installed callable/root and
receiving checks, browser evidence where applicable, growth checks and promoted-commit verification. Publisher
acceptance separately covers clean/incremental generation, workspace resolution, package dependencies, named
OpenAPI/client exports and installed callable/root; native reconciliation and consumer receiving remain separate.
Native units alone do not prove the composed workflow.

A creator can open a new Realm by ID with no Context, claim or change its address using the current
Realm revision, and use the same Realm ID for Follow, Join, publication, reporting and Check-In. The address,
search card, feed and sitemap honor current Realm visibility and lifecycle. Verify a protected Realm and a
removed Realm through their address and ID routes. With the catalogue unavailable, verify that discussion and
moderation still work. A Realm without a Context has no category identities. Create a Realm with a readable
Context and separately select one for an existing Realm. In both cases, verify that Characters, Works and
Concepts receive distinct identities with the first configured revision, even when empty. Retry the selection
and change the Context. All three rows and their IDs must remain unchanged.
Exercise Zone creation, configuration and disclosure through
its existing native Zone scopes. [Community](../../services/kernel/src/community/README.md) · [Zones](../zones.md)

## External conditions

Object storage, image delivery and production moderation operations require configured services. Isolated repository
acceptance proves lifecycle and disclosure behavior; private operational setup remains external.

## Native conversation publication

[Conversations](../conversations.md) coordinates Content storage, publication and exact reads, Semantic model identities, Studio import and reading, and the portable agent workflow. Accept an imported multi-speaker exchange with two answer branches, model and topic references. Review an anonymous excerpt, publish, discover through the correct model, cite the exact answer, fork privately and withdraw. Verify hidden turns, old citations, change conflicts, owner isolation and account erasure through the native contract. Check the reader and publisher journeys separately. Live inference and Messaging delivery remain distinct operations.
