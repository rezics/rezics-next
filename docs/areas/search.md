# Search and composition

## Outcome

A reader finds a title in its original language, distinguishes a series from a particular
printing and compares the works on the page. After checking a credit they can return to the
same ranked result. They can tell which values are missing, when results are still being
prepared and what they can retry.

[Reader guide](../products/knowledge/search.md) · [Acceptance cases](search.capabilities.md) ·
[Runtime evidence](search/runtime.md)

## Done when

1. Starting from Books, the same title leads to distinct Book, Book series and Edition results.
   Search finds an admitted original name or alias. The result explains the match. A wrong
   printing, similarly named account or unrelated work cannot replace the intended identity.
2. Applying a change starts a new traversal. Continuing uses the same request and reader.
   The reader gets a useful page, genuine exhaustion, explicit preparation or a recoverable
   problem. A failed request cannot silently clear the scope or widen the audience.
3. **Analyze this page** describes the distinct catalogue entries here. A shared credit needs
   the same role and target. Repeated appearances, namesakes and unrelated kinds cannot inflate
   the answer. The reader can open an entry, check its source and return to the right row.
4. After a permission change or takedown, the public result, its position, omissions,
   suggestions, counts and displayed evidence remain safe through a delayed index and rebuild.
   No amount of index freshness replaces current authorization.
5. An editor publishes a valid profile and can recover a lost confirmation. The public page
   uses the selected revision, honors each component’s ordinary permissions and keeps working
   siblings in order when a component fails. The same configuration model serves each released
   vertical.

## Scope

[Public scope](../products/scope.md#public-systems) includes Book, Book series and Edition discovery.
Other Search requires separate grants. The [broader cases](search.capabilities.md#check-other-discovery-surfaces)
retain acceptance for advanced facets, selected sources, mixed resources, profile contributions
and rating order. Presenting a page or supplying a fixture does not open those systems.

Public comparisons use the already disclosed rows. A [citation count](semantic.capabilities.md#check-what-the-citations-support)
belongs to a Subject reading. A [reported score](benchmarks.md) belongs to its particular method,
measurement and conditions. Neither is a Search result count. Private Library facts stay with
their owner.

### Collection search at scale

A [guest Collection search](search.capabilities.md#guest-collection-search) must have a
[completion path](../architecture/scale.md#bounded-operations) for each supported reader and source.
The shared route covers direct reads and can continue beyond them. Compare the
[shared title index and materialized orders](../capabilities/search/filtered-list-cost.md#complete-collection-visits).
A dense materialization can exceed storage. Even in an indexed title order a sparse filter
can require thousands of requests.
Keep those cases open. Confirm the same caller reaches the last item within the
[whole-operation budgets](../capabilities/search/filtered-list-cost.md#budgets) before claiming support
at the target scale. Qualification also needs sustained recovery and
[erasure evidence](../../services/kernel/src/search/docs/erasure.md).

## Ownership

| Decision | Owner and dependency |
| --- | --- |
| Which entries match, in what order, and can this reader continue? | [Search](../../services/kernel/src/search/README.md) owns public indexing, admitted plans, preparation, current disclosure and continuation under [shared list rules](../capabilities/search/filtered-lists.md) and [Search conditions](../capabilities/search/conditions.md). |
| Which fact or identity supports a match? | [Semantic](semantic.md) owns released meanings, public facts, identities, relation projections and Zones. [Imports](imports.md) owns provider bindings. [Accounts](accounts.md) owns credentials, grants, consent and account state. |
| What can a selected source expose? | [Library](library.md) owns personal facts, Collection eligibility and public output. [Content](content.md) owns readable reviews, Spaces and public rating figures. The source supplies its complete eligible population and current summary. |
| Which profile and reads make this page? | Search owns [presentation](../../services/kernel/src/presentation/README.md) and [composition](../../packages/composition/README.md). [Web](../../apps/web/src/search/README.md) owns interaction, page analysis, navigation, rendering and public metadata. |
| Can a real installation keep serving this result? | Search owns the analyzer, default worker, checkpoints, rebuilds and physical copies. Kernel supplies relays and storage. [Performance](performance.md) owns budgets and capture. |

## Acceptance

Follow [the public Book visit](search.capabilities.md#find-the-right-book) and
[page comparison](search.capabilities.md#compare-the-visible-page). Use a real changed source and
a second reader when checking [recovery](search.capabilities.md#freshness-and-recovery).
Link native and served evidence to the same revision. Keep setup, authorized experiments,
independent observations and release checks distinct. A local analyzer, fixture or story
alone cannot establish coverage. Production capacity and deployment remain separate conditions.
