# Authoritative per-home privacy log

[Kernel Semantic](../README.md) · [Filter source](../public-filter-source-contract.md)

The future native storage needs home-leading head and `(partition, position)` history keys. `position` is bigint
throughout the native interface, canonical decimal only at a serialization boundary. It is a dedicated monotonic
privacy counter, not UUID/time order, `securityRevision`, catalogue identity epoch or an outbox delivery checkpoint.
A genuinely initialized pristine home has explicit zero. Missing initialization on an existing home is unready;
missing, moved or unavailable ownership cannot be inferred pristine. New owner acquisition preserves log/head;
ownership epoch mismatch forces a new current observation, never resets the counter or inherits an old ACK.

`recordPrivacyReduction` accepts only a live existing authorized `CommandTransaction`, its executor-minted
`transactionId` and `AuthoritativeTime`. Verify `currentCommand(tx).partition` and T; `transactionId` comes from the existing `runCommand` body context,
not `currentCommand`, which does not export it. It performs no independent
checkout, cross-home write or post-commit callback. Lock/increment the native home head and append its bounded cause
and affected keys in this SAME reduction transaction. Head/log/domain state all commit or all roll back. Concurrent
serializable reductions cannot reuse/regress positions; retry uses the existing command executor. Uncommitted
returned entries are not ACK evidence. At most one bounded entry per authoritative reduction invocation, deduplicated
by native command identity and affected operation; successful receipt replay never enters the body. Repeated native
noEffect/nonreductions do not advance. A command that really removes public evidence cannot choose noEffect.

No fact bodies, private source consent, user predicates or saved permissions enter the log. `affected` has at most
1000 native keys and is sufficient to find bounded repair work through maintained reverse dependencies. A broad
subject/tuple/Collection cause names the native key for paged repair rather than enumerating all affected subjects
in the transaction. Existing outbox/durable owner work routes repair; no new worker/service or scheduler is needed.

## Concrete producer ownership

| Reduction                                                          | Existing authoritative transaction that must append; future integration status                                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Subject hide/takedown, foreign target hide/takedown                | `semantic/moderation.ts:moderateSubject` body, subject's actual partition, before receipt/outbox. Missing append. Foreign referencing sources must not wait for link/Search relays.                                                                                                                                                                              |
| Candidate hide/takedown                                            | `semantic/moderation.ts:moderateStatement` appends a property reduction at the holder's home when visibility changes to hidden or taken down. This also covers unselected candidates. Restoration does not append.                                                                                                                                               |
| Selected public candidate removal/suppression/rejection/retraction | `semantic/candidate-adoption.ts:recordGlobalSelection` appends when a Global replacement removes or reranks an existing selection. Adding a selection alone does not reduce coverage. Global rejects suppression mode. Rejection and bulk retraction need their own producer evidence.                                                                           |
| Consent withdrawal                                                 | `semantic/statement-disclosure.ts:changeStatementDisclosure` terminal retract body, candidate/subject home, using native account-agent ownership. Missing append. No invented account epoch. Account unlink/erasure that removes eligibility also needs the account-agent native command's authoritative home before async cleanup.                              |
| Imported source tuple takedown                                     | `content/source-fence-command.ts:takedownSourceFence`, `tupleRoute(routeKey, source, external_id)` home; `content/takedown-source-fence.sql` increments real security revision. Missing privacy append. Content event delivery alone is too late.                                                                                                                |
| Collection public population reduction                             | `library/collections.ts:createCollectionCommands`'s `updateCollection/deleteCollection/removeMember` native bodies, actual Collection/owner route. Missing privacy append; ordinary `collectionEvents`/source projection is not immediate invalidation. Dynamic completed-publication replacement must append where that generation is authoritatively replaced. |
| Source eligibility/identity unlink                                 | Native `semantic/account-agents.ts:unverifyAccountAgent` reversal and the native erasure/subject identity command when public support is lost. Missing append, with source original retained; shared pending identity epoch is additional gating.                                                                                                                |

These are integration obligations, not changes to any shared writer here. Existing publication hooks remain closed.
Native implementation owners must distinguish actual removal from restore, unchanged proposal, rejection of an
unselected candidate, successful replay and genuine noEffect. Whole-query safety must include excluded-subject homes.

## Affected keys and narrowed admission

`PrivacyReductionLogEntry.impacts` is a bounded union: `subject` affects EVERY key of that original subject;
`keys` records affected source keys; `dependency` records the authoritative foreign locator requiring complete
reverse routing. `affected` preserves bounded cause/provenance; it is not copied facts. Both arrays share the
append's 1000-key input ceiling. Index subject-wide scope and affected source inputs, never translated labels.

The canonical Search capture retains the actual admitted `FilterDocument`, `TextNode`, accepted release,
Source binding, order, size and typed keyset. Derive its FULL key closure through the SAME `admitFilter`,
`compileFilter`, `compileText` and sort compilers, not a second interpreter or requirements AST/ABI. Saved
expansion is retained against the immutable accepted release; remaining saved nodes reject. OwnerLeaf anywhere
under NOT/OR/expanded saved input rejects before native I/O. Compatibility DSL fields must match the retained
shared input and cannot override it. Explicit undefined is absent filter/text. Native registration binds this
immutable definition against caller mutation. Population callers supply no key vector or positive-leaf list.
Do not use only `matched_queries`, positive leaves, returned candidates or a released-property whitelist.

Closure is the union over the FULL admitted trees, regardless of Boolean truth or engine matches:

- Always include the implicit `{kind: 'type'}` dependency, including catalogue-wide captures without an explicit
  type leaf. This dependency tracks actual Subject type changes; the admitted `FilterDocument` supplies type
  membership. `and` and `or`: union every child; `not`: recurse unchanged. `type`: include `type`; `statement.in` and
  `statement.range`: include the containing `property`, including every same-statement qualifier dependency.
  Qualifier changes map to the containing source property, not only their own qualifier property. Saved expansion
  contributes every expanded branch and retains the accepted release/read-definition binding.
- `TextNode.term/phrase`: include `field:labels`, `field:aliases`, `field:descriptions`; `and/or/not`: recurse
  through every child, including negative/unreported text. Actual `text.ts:parseText/compileText` and
  `db/search/indices/subjects.json` define search_text from names and descriptions. [Searchable names](../../search/document-names.ts)
  include selected `schema:name` and `schema:alternateName` statements alongside stored terms. On reduction, Source
  keeps the exact property in the log and queues both that property and its projected field (`labels` or `aliases`).
  Text with `order:id` still depends on these fields. A label-only sort may therefore wait for a title reduction.
- Include the actual `order` key and `field:id` tie-breaker for EVERY admitted order. `name` additionally includes
  `field:name_sort` and `field:labels`, covering all language choices, missing/overlong-name behavior and fallback.
  `collections` includes `function:public_collection_count` (current public Collection membership/eligibility),
  plus the name closure and id. `rating` includes `function:public_rating` (published Global score, threshold,
  standard question/population/prior epoch and scored/unscored phases), plus native name/id fallback inputs.
  `relevance` includes every actual score/boost input of the admitted text/plan and id; `id` includes id.
  Inspect actual sort declarations in `query.ts` and `rating-query.ts` rather than inferring functional inputs
  from order spelling. New admitted input paths require extending this ONE closure before publication.
- Returned field language/alias/description fallback choices and original/terminal identity remain current-row
  disclosure dependencies even where no query text/order reads them. Every returned row gets subject-wide
  reduction checks; no fixed language whitelist or missing translation may prove irrelevance.

A `subject` impact intersects any nonempty query closure, for that subject anywhere in the admitted population,
including excluded subjects. For returned originals AND terminals it also intersects the own-row check even if
its changed fields are outside query keys. A `keys` impact intersects query closure by source-input identity, or
intersects ALL keys for a returned original/terminal. A foreign `dependency` must first resolve to every affected
SOURCE key through complete internal routing; unresolved routing is never noEffect.

A query waits only for unacknowledged reductions whose affected keys occur in its FILTER OR ORDER. Every returned
row additionally checks unacknowledged reductions of ITS OWN SUBJECT. A subject-wide foreign target reduction
routes to every affected SOURCE property/order key, including sources excluded by the engine result. Comparing
only the target's own changed property is unsafe. Source/population authorization, original/terminal and current
candidate/field checks remain required independently of narrowing. Missing reverse registration, unknown cause,
withheld source or incomplete foreign routing stays preparing, never irrelevant. Global blocking is permitted
only as an initial launch slice; it does not satisfy the final served-share gate.

## Current heads, history and ACK

`readPrivacyReductionHeads({kind: 'home', partition})` reads one actual current home head for native history and
producer verification. Its `home` result distinguishes explicit initialized zero from failure. It is not a query
coverage algorithm. The `population` request always logically covers ALL4096 homes/current physical owners,
including excluded subjects, tuple/qualifier/consent and Collection dependencies.

The population input is ONLY canonical `queried`, retained `start`, actual `context.deadline`, plus the native
`execution` locator for final revalidation. Start is `{start: null}` without an execution. Final supplies the
retained start AND execution returned by actual `operations.query`. Resolve the immutable registered definition,
FULL filter/order key closure and actual returned original/terminal own rows INTERNALLY from native state.
No caller `requirements`, `filterAndOrderKeys`, `returnedSubjects`, nullable consumer/queried diagnostic mode,
live snapshot or `readStatus` verdict is accepted. The Source-owned `PublicFilterQueryRequirements` and
`PublicFilterReturnedSubject` duplicates are removed. `PublicFilterAcknowledgementNeeds` describes native
execution evidence only; it is no ACK setter or callable permission.

Validate physical incarnation, consumer/projection generations, accepted meaning, registered Source/read definition,
immutable PIT/build/generation, covered cut, retained execution/start and deadline independently. Missing, wrong,
closed, expired or unknown registrations cannot yield clean public-ready `observed`. A latest live-target ACK
cannot certify old PIT/prepared data. Starting a NEW execution on an already unsafe old observation must fail even
when every reduction predates that execution's start: compare its retained covered cut as well as its start.
A copied locator is not authority, and an independent Source final check cannot trust diagnostic Search status.

With `start: null`, `observed.start` identifies a retained native consistent start cut. Revalidation passes that
same token, returning relevant current `unacknowledged` and `changed` home heads plus `blocking` summaries.
Heads are narrowed by query keys AND returned originals/terminals through the native indexed path. Each summary
names a home, pending/changed phase and filter_or_order/returned_subject/unresolved scope. At most one summary per
(home, phase) uses unresolved first, then filter_or_order, then returned_subject when scopes overlap; this is not an unbounded impact list. Unknown routing returns unresolved and cannot
admit. Relevant changes remain in `changed` and `blocking` even after current ACK removed pending work. `coverage: all_native_homes` means current
complete logical coverage, NOT an array of every home. `changed` contains homes with reductions committed since
the start even if already repaired/ACKed now; it is empty at start. Duplicate heads are not emitted within either
array; a home may occur in both. Both arrays use current epochs/lossless positions. `routingComplete: false`
prevents a complete irrelevance classification. Partial coverage, expired/lost start evidence, ownership movement
or missing retained change history is unready/unavailable. A token never authorizes disclosure on its own.

A separate status read of a finished private Subject PIT page still needs its live reference and
exact children. If a returned Subject moved past its covered position after FINAL, report the current
home head as a changed returned subject. Missing or inconsistent controls cannot supply that diagnosis.
The status read cannot finish a page, waive an own-row check or extend a reference.

Search records this actual start evidence before execution, comparing contiguous ACKs for that exact queried
observation, then revalidates immediately before disclosure. Relevant pending/changed classification is part of the two coverage reads; separate keyed own-row work remains inside the whole page cost. Log paging is asynchronous repair work; it is NOT an uncharged
per-query fallback that scans history after enumerating heads. All reads compose into the same page allowance. Changed relevant heads prepare/restart even if
current ACK covers them: the earlier engine result might still contain the removed evidence. Irrelevant changes
may proceed only under complete source-key routing plus returned-subject checks. No saved allow, wall-clock or
UUID ordering substitutes for the native cut. Independent pending identity epoch also prepares. The final
current authoritative observation is the disclosure consistency boundary; ordinary 60-second/five-minute
freshness remains separate.

`readPrivacyReductionPage` uses an exclusive `after` and observed inclusive `through` in one home/epoch. Validate
nonnegative positions, `after <= through`, 1..1000 raw-key limit and real retained head. Its `head.position` is
exactly the requested observed `through`, not a later unbounded window. `after` advances over EVERY examined key,
including rejected/tombstoned entries; charge lookahead without skipping it. Complete exhausts that fixed window,
not future reductions. `after == through` is complete empty only with real retained coverage. A window limit is
not EOF. Pruned required history or epoch mismatch is unready/changed, never empty complete repair.

ACK is monotonic only after local searchable/prepared repair AND all dependent FOREIGN repair is refresh-visible.
Delivery, outbox/checkpoint settlement, dispatch and local repair alone cannot advance it. Registration racing
an ACK either belongs to its complete repair frontier or stays fenced from publication until a later repaired
observation. Sink/source generation fencing must prevent late old snapshots, lost CAS and delete-version pruning
from resurrecting data. A crash after sink effect/ambiguous response cannot acknowledge assumed success: replay
must establish actual winner visibility and shard success. Foreign privacy position is NOT native subject source
external version. Dependent own-home refresh must genuinely advance the anchored source version before an
external-version sink repair. A conflict at the unchanged version cannot prove the repaired body or justify ACK.

## Commit-visible changes and bounded observation

Before a real public-filter producer is admitted, its owners need a concrete, commit-visible indexed NARROWED
behind/change path, atomic registration and maintenance, and complete durable custody of old writers and retained
copies. It must join the actual native Source identity and read definition, current owner availability and epoch,
and a bounded lifecycle. The existing narrowed observation protocol remains canonical: the same PIT or prepared
observation checks both its original covered cut and retained start. A reduction committed during execution stays
detectable after repair and ACK; a new execution on an already unsafe older observation must also be rejected.
There is no extra coverage sweep.

Native top-level snapshot visibility can catch a lower-allocated XID that commits late, but an XIP split copies,
sorts, enumerates and probes active XIDs even when no home changed. Packing or retaining the token does not make
that work free. An xmin scan can read many already-committed unchanged heads. Last-key-only tracking can lose an
earlier relevant change; key/history scans and per-definition summaries must prove their K/L read work or
registration fanout and atomic completion. A transactional global stamp is a separate cross-home placement and
serialization choice, not adopted here. The shared coverage limit remains two statements and
`64 + 2 * (behind homes + changed homes)` examined rows per page, with all 4,096 homes logically covered and
actual metadata, probes, removed rows, control bytes and maintenance charged. If the selected final split reads or
probes active XIDs, its independent fixed-data-scale growth check holds 1, 8 and 64 allocated native XIDs across
the inclusive measured read. Growth fails the adopted bound, which has no active-XID term; this adds no allowance
and no concurrency axis to layouts independent of active XIDs.

Physical write-block verification can drain admitted shard writes while blocked, but it cannot identify a delayed
old request or prevent it after unblock. External versions, refresh, checkpoint CAS and finite delete retention do
not establish physical absence after an old write resumes. Keep physical no-resurrection and retained-copy
custody mandatory; no permanent soft tombstone or independent fence is selected. Foreign repair must advance the
dependent source's own anchored version and establish repaired-winner visibility; a same-version conflict alone
does not prove repair. Cold internal key enumeration may reuse subject-PK seeks without label/history hydration,
but finite activation still needs a retained creation/change bridge, log-gap and movement recovery, and reverse
dependencies for currently ineligible inputs. All-role erasure locators and actual minimized-source completion
remain owner prerequisites. Semantic/editorial/Zone, shared-history and Content delivery ownership remain intact.

No new service/store, ABI, coordination layer, global serializer, numerical allowance, public enumeration/Source
API, matcher, or private fact copy is selected. Native plans and actual maintenance captures must prove the
existing ceilings before feasibility or growth is claimed.
