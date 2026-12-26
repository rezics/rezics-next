# Historical scenario titles

[Commerce evidence guide](../commerce.capabilities.md) · [Current Library cases](../library.capabilities.md)

Use these literal names to find the case an older report referred to.
The mixed register preserved 263 titles across eleven suites, including
23 in Commerce. Earlier reports that counted 276 included 37 profile cases
instead of 24. The count measures titles only. A case title may describe
a fixture with explicit test access even though Commerce is closed.

Links lead to the outcome suites and their driver interfaces in this tree.
The [binding register](../commerce.capabilities.md#native-binding-register)
explains which tests supply implementations. The annotations below
identify differences observed at `8bbe12e5dd221`. Follow the source at
the relevant revision for exact assertions and the current owner for product
behavior.

| Suite | Historical titles |
| --- | ---: |
| [commerce](#commerce-23-scenarios) | 23 |
| [library](#library-24-scenarios) | 24 |
| [library-profiles](#library-profiles-24-scenarios) | 24 |
| [library-labels](#library-labels-29-scenarios) | 29 |
| [dynamic-collections](#dynamic-collections-30-scenarios) | 30 |
| [library-bulk](#library-bulk-38-scenarios) | 38 |
| [collection-source](#collection-source-30-scenarios) | 30 |
| [library-listing-freshness](#library-listing-freshness-14-scenarios) | 14 |
| [library-deletion](#library-deletion-18-scenarios) | 18 |
| [follow-counts](#follow-counts-17-scenarios) | 17 |
| [viewer-actions](#viewer-actions-16-scenarios) | 16 |

## commerce (23 scenarios)

[Outcome suite](../../../specs/commerce-outcomes.test.ts) · [Driver contract](../../../specs/commerce-driver.ts)

- `anonymous reads an offer but cannot create orders list entitlements or discover private IDs`
- `buyer checkout snapshots the offer at T in the buyer partition and sends inline Stripe prices`
- `checkout without Managed Payments enables automatic tax`
- `same Idempotency-Key replays one order and session while a changed body conflicts`
- `signed paid completion grants once and other sees only the same 404 as an unknown ID`
- `async unpaid completion stays pending until async payment succeeds`
- `async payment failure settles failed without an entitlement`
- `expired unpaid checkout settles failed without an entitlement`
- `identical signed bytes replay before and after processing with one event workflow and grant`
- `wrong secret tampered bytes missing header and stale timestamp reject without durable changes`
- `forged completed for an unpaid session grants nothing while a real paid completion grants`
- `validly signed payload claiming paid cannot override an unpaid current Stripe session`
- `refunded buyer keeps a listed inactive entitlement after a full Stripe-originated refund`
- `partial refund preserves the entitlement and a subsequent full refund revokes it`
- `refund events arriving before checkout completion never grant an entitlement`
- `dispute needs_response revokes and won restores the same entitlement`
- `lost dispute stays revoked and does not emit a restoration`
- `warning_needs_response inquiry preserves an active entitlement`
- `delisting prevents new checkout but preserves an existing entitlement`
- `suspended account cannot create an order while an active account can`
- `definitive Stripe create rejection records failed with no checkout URL`
- `lost Stripe create records unknown then same-key retry recovers the single session`
- `create order webhook delivery and entitlement listing use equal statement counts at three seeded scales`

## library (24 scenarios)

[Outcome suite](../../../specs/library-outcomes.test.ts) · [Driver contract](../../../specs/library-driver.ts)

The source at `8bbe12e5dd221` has one additional title,
`entry incarnation guards reject missing foreign and ABA writes while exact receipts retain their captured guards`.

- `public private and unlisted Collections enforce owner other and anonymous visibility`
- `Collection revision guards update and deletion without changing stale snapshots`
- `members preserve first after last moves notes deletes and duplicate subjects across pages`
- `two hundred inserts after one member respace bounded keys and reject the pre-respacing cursor`
- `five thousand members succeed and the next member fails collection_full without any change`
- `another account cannot mutate private or public Collections or their members`
- `deleted Collection becomes unknown and leaves public subject and curator listings after settle`
- `library entry states are exclusive and missing stale or unknown revisions change nothing`
- `entries list newest updates first once each through cursor pages`
- `in_progress follows by library and explicit unfollow survives later entry transitions`
- `progress creation requires exactly one mode and records must match that mode with one intent`
- `completed units preserve the sparse set removals and both exact change intents`
- `completed unit requests accept one hundred opaque ids but reject larger batches without changes`
- `percent is bounded while elapsed minutes never implicitly complete a session`
- `cursor positions can move backward and session revisions reject stale records and transitions`
- `completing then restarting a subject retains the first session completion timestamp`
- `two copies of one edition remain independent through revision updates and deletion`
- `explicit follow and unfollow of a public Collection remain private and list only following`
- `entries sessions completed units changes copies and follows conceal all owner data from other and anonymous`
- `public subject listings count each public Collection once with multiplicity and exclude private derived rows`
- `published logs are anonymous immutable snapshots and only their owner can publish or delete them`
- `suspended credentials refuse every library write and private read without changing authoritative state`
- `list limits are one through one hundred with a default twenty and stable cursor traversal`
- `member insert members page entry write entries page and unit record use equal statements at three seeded scales`

## library-profiles (24 scenarios)

[Outcome suite](../../../specs/library-profiles-outcomes.test.ts) · [Driver contract](../../../specs/library-profiles-driver.ts)

The older 37-case profile inventory remains at
`4efc9fd9cc534f8f9d53ec8a874502a7719aff00`. The 24 retained titles below
match the source count at `8bbe12e5dd221`.

- `replaying an accepted entry preserves its original release pin`
- `definition publication is immutable and profile activation or rollback never changes fact pins`
- `game recipe and record profiles are data-only and bundled book and anime profiles stay valid`
- `nearest complete inherited profile wins while incompatible repeated profile IDs fail compilation`
- `profile absence does not grant People or Concepts new profiled state values`
- `changed and removed IDs remain readable from their stored release and fail for fresh writes`
- `callers cannot supply an accepting profile as new fact metadata`
- `fresh copy creation requires a declared kind`
- `fresh state unit kind and status IDs are checked as profile data`
- `owner other anonymous and suspended personas use real authorization for private library facts`
- `authorized exact receipts replay before current subject membership validation and changed bodies conflict`
- `release change preserves an authorized exact replay but current authorization revocation denies it`
- `numeric profile bounds compare decimal strings exactly and scalar percent alone caps at one hundred`
- `sparse completed-unit identity preserves exact opaque keys and never fills ordinal ranges`
- `two holdings of one book edition keep independent copy IDs and update history`
- `exclusive state does not create or couple independent labels sessions holdings or ratings`
- `import source declarations remain inert and create no provider adapter or import run`
- `historic reads use their pinned release after head change and rollback`
- `profile pins and hidden accepting types are absent from fact responses public collections and published logs`
- `profile writes perform one bounded lookup across three unrelated fact scales`
- `ten and one hundred profile manifests stay inside canonical release caps without owner catalogue copies`
- `unprofiled readable subjects accept labels without default state but reject new state progress and holding`
- `removed profile values remain pinned and readable and their owner can clear them without reacceptance`
- `removing a profile preserves historic state progress and holding pins while permitting own clear and delete`

## library-labels (29 scenarios)

[Outcome suite](../../../specs/library-labels-outcomes.test.ts) · [Driver contract](../../../specs/library-labels-driver.ts)

- `independent personal labels coexist with exclusive state and disclose nothing without a Collection`
- `reapplying one assignment has one native row and one private assignment effect`
- `a subject has a race-safe cap of 32 distinct live labels while duplicate assignment still succeeds`
- `owner partition and active library admission gate owner other anonymous suspended and scope-less actors`
- `receipt replay completes current authorization before lookup and skips lookup on denial`
- `foreign and unknown owner-scoped label identifiers have the same not-found result`
- `assignment requires an admitted catalogue subject and unknown subjects create no owner fact`
- `a foreign label query is hidden as not-found from another account`
- `normalized same-name labels conflict while rename preserves identity and delete permits a new identity`
- `stale label and assignment CAS revisions conflict without changing native rows`
- `exact receipt replay is inert and cannot revive a logically deleted label`
- `state changes leave labels and label changes leave the current exclusive state`
- `creating and assigning a label creates no implicit state session holding follow or entitlement`
- `only explicit public Collection visibility may disclose returned subjects and never label values`
- `state-only and label-only subjects contribute distinct source facts while follows contribute none`
- `logical deletion revokes assignment reads and query facts before physical cleanup`
- `bounded assignment cleanup survives a committed-page crash and concurrent same-name recreation`
- `the account-deletion barrier fences label writes receipts and cleanup resurrection`
- `label commands reject duplicate JSON keys unknown fields and coercion without partial writes`
- `deep catalogue and assignment keysets stay within candidate and memory bounds`
- `assignment rename and logical delete stay fixed-cost as owner data grows at three scales`
- `readable unprofiled labels and curated membership use real admission while new profiled facts stay unsupported`
- `real hidden unprofiled subjects remain concealed and failed label admission has no native effects`
- `logical built-ins are read without writes and keep their identity through first owner writes`
- `empty logical Everything detail and members remain read-only without a stored resource`
- `one stale reservation is reclaimed and parent undo cannot revive it above the live cap`
- `parent hiding and unchanged-claim undo affect Everything before any cleanup worker`
- `retained assignment identity survives reassign reclear and stale purge but ends at whole purge`
- `read-only reserved source and current parent plans stay bounded through same-subject inactive history`

## dynamic-collections (30 scenarios)

[Outcome suite](../../../specs/dynamic-collections-outcomes.test.ts) · [Driver contract](../../../specs/dynamic-collections-driver.ts)

Two titles differ in the source at `8bbe12e5dd221`. For the corresponding cases,
look for `bounded Collection filters return useful full or final pages after finite native preparation without cross-partition joins` and
`three-scale native page work stays within admitted plan budgets and shared counted-unit growth bounds`. The list retains the original wording.

- `curated and builtin dynamic Collections share one members page cursor and visibility boundary`
- `curated duplicate occurrences keep order and notes while builtins return each subject once`
- `game recipe and record profiles share Everything and use scoped profile state identities`
- `an empty owner has one private Everything identity and no state-set fanout`
- `profile activation and retirement preserve old pins and do not relabel state identity`
- `labels overlap optional state and retained sessions or holdings preserve Everything membership`
- `source fact changes invalidate old cursors and expose current keyset membership`
- `curator authorization and viewer-native subject reads apply to dynamic members`
- `private predicates stay owner-only and public dynamic output contains only readable subjects`
- `public dynamic revocation withholds stale membership and older projection events cannot restore it`
- `bounded Collection filters advance opaque prefixes through hidden and filtered candidates without joins`
- `shared cursors bind viewer Collection sort size profile generation and keyset and reject tamper or expiry`
- `follow mount export and bulk selection use the Collection identity and unique dynamic subjects`
- `unpublish hides dynamic results immediately and a visibility-revocation stamp defeats stale events`
- `account deletion freezes adopted public subjects without waiting for consumers and erases private predicates`
- `three-scale native page work stays within the candidate cap and shared growth classifier`
- `retired profile facts can lazily resolve their old pinned state Collections`
- `dynamic members have no curated occurrence fields and reject every curation mutation`
- `curated Collections preserve curator order while dynamic members use the unique subject keyset`
- `shared cursor lifetime and key retirement follow the common anonymous and account policy`
- `first and deep native pages stay bounded with sparse catalog filters and hidden candidates at three scales`
- `shared cursors bind Collection identity, the effective filter, and the admitted sort`
- `Everything counts live personal facts once and excludes follow-only curated-only and unprofiled state views`
- `profile retirement preserves every own fact until clearing or soft deletion without accepting new profile facts`
- `terminal durable handoff retains completed public A through pending private B and stale delivery only`
- `terminal deletion fences new private writes while completed public output remains visible`
- `unprofiled curated occurrences remain removable and foreign or hidden mutations have no native effects`
- `terminal deletion preserves completed A and purges private payload through bounded work with no consumer wait`
- `Collection DTOs discriminate curated metadata and localized dynamic presentation without private keys`
- `opaque state lookup uses one native point and terminal deletion defeats delayed repair and follow`

## library-bulk (38 scenarios)

[Outcome suite](../../../specs/library-bulk-outcomes.test.ts) · [Driver contract](../../../specs/library-bulk-driver.ts)

- `explicit status deduplicates subjects and replays admission and target receipts once`
- `explicit admission rejects empty over-limit mixed selection and unknown predicates`
- `query selection exceeds one hundred and seals before status writes shrink its filter`
- `growing sparse and no-match input advances bounded raw pages to the admitted high-water`
- `entries created after admission high-water are excluded even on later discovery pages`
- `delete and recreate before discovery cannot admit a new revision-one incarnation`
- `external edits before a candidate page change discovery-time membership`
- `state edits before discovery match live predicates while post-seal edits conflict`
- `frozen incarnation CAS rejects delete recreate ABA and missing expected entries`
- `explicit absent status uses validated create and conflicts with concurrent creation`
- `already desired unchanged status has a native no-effect receipt and never rewrites revision`
- `owner other anonymous suspended and consent-revoked use real private admission boundaries`
- `scope role and personal-library gate refusal cannot create a durable operation`
- `target Collection gate and update scope are required in addition to personal-library authority`
- `delegated initiator restoration stops undispatched work on midway consent revocation`
- `account and delegation revocation after a commit reconcile its evidence without another effect`
- `one target denial records partial completion and continues other authorized targets`
- `bulk add skips existing occurrences preserves duplicates and appends one missing subject per operation`
- `Collection capacity skips present subjects and fails only when an absent subject needs an append`
- `explicit occurrence removal deletes only its member identity and deduplicates member ids`
- `query Collection removal freezes all occurrences once and later additions survive reorders`
- `explicit subjects remove all captured occurrences while a missing captured member conflicts`
- `library removal retains sessions progress history copies follows and Collection members`
- `cancellation during discovery labels selection incomplete and applies nothing`
- `cancellation reconciles an in-flight commit and never compensates over later edits`
- `crashes at discovery commit and seal recover atomic manifest checkpoint and enqueue intent`
- `crashes before target commit after commit and before or after acknowledgement never duplicate effects`
- `occurrence transfer commit and acknowledgement crashes preserve immutable pages across partitions`
- `enqueue success never reports mutation success and unavailable receipt evidence remains reconciling`
- `failed enqueue leaves native admission recoverable without a second admission or false completion`
- `missing immutable source fails closed and cannot use current-state inference`
- `progress is bounded truthful and outcome pagination does not repeat or expose the manifest on summary`
- `foreign and unknown operations share 404 for summary outcomes and cancellation`
- `opaque cursors bind viewer route operation filters and page size and reject tampering`
- `cursor key rotation retirement and clock expiry use the accounts opaque helper`
- `durable chunk budgets retry the same index and unavailability is retryable without logical counter drift`
- `native expiry and bounded GC prevent retained DBOS segments and stale admission keys reopening effects`
- `growth axes retain indexed admission replay summary and fixed outcome pages without manifest recounts`

## collection-source (30 scenarios)

[Outcome suite](../../../specs/collection-source-outcomes.test.ts) · [Driver contract](../../../specs/collection-source-driver.ts)

- `one Collection source owner preserves native authority covered canonical prefixes and aggregate charged work without rewriting stored identities`
- `5000 duplicate occurrences use strict stored subject index seeks with quotas one and 256 and actual bounded EXPLAIN work`
- `stored a to z c z cannot masquerade as covered canonical order and exact stored misses cannot prove canonical absence`
- `257 aliases with only the last readable retain the boundary and recover the actual positive witness after accepted bounded native repair`
- `identity basis merge unmerge and repoint restart valid continuations while unrelated partition writes do not`
- `current owner other anonymous grants and source sink anchors conceal denial before any candidate work`
- `canonical coverage precedes subject rejection and truthful EOF lookahead rereads and empty seeks are all charged`
- `aggregate reservations across multiple calls never exceed 256 and zero or indivisible extra dimensions stop before work`
- `essential unknown retains its boundary independent true OR settles and ordinary rejection permits advancing empty pages`
- `Everything uses all four native facts overlaps clearing soft deletion unprofiled labels and immutable old profile pins`
- `empty builtins are real identities and missing runtime canonical index profile and publication never report empty readiness`
- `actual activated A private pending B terminal freeze and erasure preserve one public identity without private projection facts`
- `unactivated dynamic publication is withdrawn at terminal deletion and revoked generation cannot be resurrected by older events`
- `activated unlisted output freezes through native public adoption while private builtins remain curator authorized`
- `active public curated Collection survives terminal deletion deidentified with its occurrences intact`
- `native direct membership and shared Boolean proofs do not turn unknown into false under NOT or render to probe`
- `encrypted native continuations bind viewer request basis and route without exposing receipts pins rejected keys or aliases`
- `native first and deep plans at three legal geometric scales bound actual rows buffers statements bytes aliases and duplicate history`
- `257 and 4096 last-readable aliases recover through explicit bounded source group continuation after native repair`
- `pending alias groups reject other targets and stale source or identity bases before candidate work`
- `all-concealed alias groups terminate only after complete windows and late grants require a fresh traversal`
- `positive alias discovery rechecks current original terminal and Collection authority at final use`
- `optional positive evidence is only a current witness hint and rechecks original terminal and Collection authority`
- `native resumable alias first and deep windows at 64 512 4096 measure fixed quota and actual last-alias success`
- `actual advancing alias cursors retain the settled union boundary before the pending group until the last readable witness`
- `an independent current true native source settles a group while another owner has resumable unknown alias evidence`
- `prepare final use and resumed native calls reserve both identity sweeps separately and settle actual work on errors`
- `bounded alias fetch lookahead and unchecked suffixes are charged without adopting an unprocessed native frontier`
- `direct native eligibility resumes beyond 257 and 4096 aliases through shared private 202 cursors with both keysets advancing`
- `direct zero-progress maintenance returns standard retryable 503 Retry-After with no continuation`

## library-listing-freshness (14 scenarios)

[Outcome suite](../../../specs/library-listing-freshness-outcomes.test.ts) · [Driver contract](../../../specs/library-listing-freshness-driver.ts)

- `a paused old positive first application cannot restore a pair after a newer private zero`
- `first publication followed by private withdrawal fences a positive that never reached the target`
- `a newer delete zero fences an unknown target pair before an old positive first application`
- `duplicate delivery is inert while public private public cycles advance native versions`
- `arbitrary same-source delay and reverse arrivals preserve distinct counts and zero tombstones`
- `partition epoch and Collection member truth share one released authoritative RR client`
- `moved and unavailable source ownership never becomes a successful withdrawal`
- `equal stamps with different projected payload or source binding abort without partial effects`
- `real source commands order bigint positions beyond the safe integer boundary`
- `never-public private and unlisted zeros leave no target holder version receipt or outbox`
- `target failure rolls back version pair count and outbox together`
- `legacy bootstrap learns public evidence without marking private rows and rejects old prepared writers`
- `public pages omit tombstones and reverse history pages cover many current and obsolete public pairs`
- `native apply and bounded public pages keep fixed work as unrelated current and obsolete histories grow`

## library-deletion (18 scenarios)

[Outcome suite](../../../specs/library-deletion-outcomes.test.ts) · [Driver contract](../../../specs/library-deletion-driver.ts)

- `first-scope owned Library records hide on delete restore within thirty days and purge only through bounded authorized lifecycle`
- `other anonymous and suspended actors cannot delete restore read retained payload or use receipt replay`
- `public references expose only tombstone identity and private existence stays concealed`
- `authorized same-key delete and restore replay once but current revocation precedes receipt lookup`
- `exact kernel day-thirty rejects undo while real purge is parked after durable capture for every kind`
- `replacement ordinal name and capacity collisions and stale CAS never overwrite newer facts or allocate another identity`
- `profile absence allows clearing and exact pinned undo but rejects new profiled values`
- `automatic due purge needs no platform grant and explicit early purge cannot borrow delete authority`
- `purge preserves safe public skeleton references and never decrements visible aggregates twice`
- `stale positive projection and old page cursor cannot resurrect deletion or replace restored generation`
- `restoring a private fact fences its parked stale purge before private state reopens`
- `account retention freezes completed public A discards pending B and erases unlisted private deleted and log payload`
- `child before parent pages recover rollback and commit before enqueue without duplicate effects or broad scans`
- `real SQL examined rows blocks and statements stay bounded at three legal geometric populations`
- `entry undo contracts adopt independent deletion addresses replacement-safe incarnation CAS and unchanged authorized replay`
- `entry deletions retain independent complete snapshots and restore only the addressed occurrence`
- `an exact parked D1 purge cannot consume D3 after restoring and clearing the same incarnation again`
- `entry undo preserves user dates and provenance and permits an old pinned clear and undo without its current profile`

## follow-counts (17 scenarios)

[Outcome suite](../../../specs/follow-counts-outcomes.test.ts) · [Driver contract](../../../specs/follow-counts-driver.ts)

Two titles differ in the source at `8bbe12e5dd221`. For the corresponding cases,
look for `Realm management uses its installed role through native Access` and
`initial and final management authorizations stay independent of follower edges`. The list retains the original wording.

- `follower counts are visible only through existing target management authority and outgoing follows only to their follower`
- `Space management uses its installed role through native Access`
- `person agent self automated operator and organization owner resolve the actual account before management`
- `revoked Collection management and ordinary unowned subjects conceal follower counts`
- `anonymous suspended no-scope and closed gate requests fail closed without disclosing counts`
- `outgoing keyset cursors stay signed and bound to the authenticated follower`
- `hidden account agent resolution is empty and cannot be replaced with guessed ownership`
- `one management authorization is performed per count page independent of follower edges`
- `follow unfollow receipt replay and duplicate projection effects preserve a single source edge`
- `explicit unfollow wins over later implied library follow until a new explicit follow`
- `a delayed reverse positive cannot beat a newer negative even on its first target application`
- `suspension and reactivation reconcile current truth and never resurrect explicit unfollow`
- `a positive first application rechecks current account state without waiting for its notification`
- `terminal account event starts bounded private purge immediately and all old work remains fenced`
- `unready projection and unavailable Access never masquerade as observed zero`
- `private follow data never enters public responses FTS public counts sitemaps or notifications`
- `three legal geometric growth scales bound target and outgoing rows blocks and statements`

## viewer-actions (16 scenarios)

[Outcome suite](../../../specs/viewer-actions-outcomes.test.ts) · [Driver contract](../../../specs/viewer-actions-driver.ts)

- `the curator of a Collection with the scope and an admitted gate is offered collection update on the detail read and on its list row`
- `a delegated editor who is not the curator is offered the same operations`
- `the same editor after the grant is revoked is offered nothing on the next read with the same bearer and the edit is refused`
- `a token without the collection update scope is offered no edit operation even with a grant an open gate or gate any`
- `an anonymous reader of a public Collection is offered no mutation and the answer is private no-store`
- `a suspended account gets its normal refusal and never an old positive or an anonymous answer`
- `a banned Realm member loses join and participate while unrelated reads keep their own answers`
- `an assigned actor whose principal lacks the action or is suspended or whose assignment was revoked is offered nothing for it`
- `opening a closed gate offers nothing to an ungranted caller and the granted caller sees the operation only while the gate admits it`
- `one action behind two differently gated operations offers only the admitted operation`
- `a visible resource with no allowed action answers an empty list while a failing dependency answers 503 with no partial positives`
- `a concealed and an unknown resource answer the same not_found item`
- `malformed duplicate oversized or unsupported references answer 400`
- `answers keep request order and are sorted and unique within a resource`
- `two personas never see each other's answers`
- `statements and rows stay constant as unrelated grants resources and history grow`
