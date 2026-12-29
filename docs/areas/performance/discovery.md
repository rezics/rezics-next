# Find a Book or Recipe across lists

[Performance capabilities](../performance.capabilities.md) · [Filtered-list budgets](../../capabilities/search/filtered-list-cost.md#budgets)

A reader looking for a long light novel should get the same eligible Books from a
prepared catalogue filter as from the direct query. A cook excluding recipes she
has made needs a different guarantee. The answer depends on **her** completed
sessions and the population she is allowed to search. Saving a public filter
must never publish that history.

## Expected answers

Use the [released fixtures](../../../services/kernel/test/support/released-discovery.ts)
and [catalogue release](../../../packages/definitions/release/rezics.json). The
[fixture groups](../../../packages/definitions/src/released-discovery-fixtures.md)
are `words`, `classification`, `books`, `diet`, `recipes`, `personal`, `sources` and
`privacy`. Resolve each logical name to the actual created ID. Use the Book and
Recipe Types, Concepts, `schema:wordCount` and `schema:suitableForDiet`.
Titles and private labels cannot stand in for released facts. Install the Zone and
TypeList configuration separately.

| Request | Expected IDs and boundaries |
| --- | --- |
| `long-harem-light-novels` | A light novel tagged harem with **more than** 1,000,000 words yields `B-long`. Form and tag alone add `B-edge` and `B-characters`. Exclude equality, unknown counts, characters and edition pages from the word filter. |
| `quick-vegetarian-recipes` | Vegetarian and at most 30 minutes yields `R-quick`, `R-edge`, `R-cooked` and `R-other-cooked`. Keep the time boundary inclusive. |
| `quick-vegetarian-not-cooked` | In Alice’s curated or Everything population, expect `R-quick`, `R-edge` and `R-other-cooked`. In own-state expect only `R-quick` and `R-other-cooked`. |
| `bulk-long-harem-light-novels` | Capture the Book Source, combined filter and ID order. Only `B-long` should become a pending target. |

Evaluate the private predicate as `NOT` of an admitted current-owner completed
session. Clearing the Entry for `R-cooked` preserves Alice’s completed session.
`R-edge` has no Entry and can still have support outside own-state. Bob’s
completion of `R-other-cooked` cannot change Alice’s result. Check Entry-state
inequality separately. It answers a different question.

## Which surface may use history?

Run the public Book and Recipe filters on every surface below. Anonymous and
Alice can use the public surfaces. Only Alice uses her private populations,
her completed-session filter or her bulk selection. Deny anonymous private-history
requests. Distinguish a hidden Subject or Source from genuine exhaustion. A
[pre-suspension bearer](../../../services/kernel/test/library/support/released-library-population.md)
receives `401 invalid_credentials` with an `invalid_token` challenge. The
[defensive suspension case](../../../services/kernel/test/performance/composed-discovery-user-cases.test.ts)
covers `403 account_suspended` separately.

| Surface | Population and observable behavior |
| --- | --- |
| `catalogue-direct` | Public Search returns current released predicates and order. |
| `catalogue-prepared` | More expensive public plans agree with direct answers. Interrupt and resume preparation. |
| `curated-collection` | Intersect with `C-public`. Alice may refine the request privately. Preserve the stored Source, ordered occurrences and duplicate notes. |
| `everything-without-state` | Use Alice’s full support union, including subjects supported through labels or holdings without an Entry. |
| `own-state` | Intersect the accepted state population with Alice’s request. |
| `mounted-zone` | `Z-public` combines overlapping public mounts and scopes. No private predicate enters the stored definition. |
| `configured-typelist` | The installed Book and Recipe TypeLists stay public and shared. |

Only curated, Everything and own-state admit the two owner jobs. Preserve
canonical identity on deduplicated surfaces. Compare occurrence IDs on a curated
Source with the [native plan’s expected rows](../../../services/kernel/test/performance/support/composed-discovery-plans.ts).

## Check the operation through HTTP

```sh
bun run --cwd services/kernel check test/performance/composed-discovery-user-cases.test.ts
```

Read the [suite](../../../services/kernel/test/performance/composed-discovery-user-cases.test.ts)
alongside the [scenario matrix](../../../services/kernel/test/performance/support/composed-discovery-matrix.ts).
The name pattern is `<job>/<surface>/<scenario>`. A single executable can exercise
several outcomes. The matrix does not by itself prove every cross-product.

| Scenario | Required observation |
| --- | --- |
| `first-page`, `deep-page`, `sparse-page`, `empty-page` | Correct ordered continuation or exhaustion. Count sparse rejects and lookahead. |
| `composed-page-at-limits` | `POST /v1/zones/{id}:readPage` completes 16 reads and 128 total slots under every summed ceiling. |
| `aliases-and-duplicates` | Use native `POST /v1/subjects:merge`. Charge originals, terminals and duplicates. If identity publication is preparing, record that producer outcome. |
| `unrelated-owner-history` | Bob’s growing history leaves Alice’s results and work bounded. |
| `privacy-reduction-served-share` | Grow hidden unrelated subjects. Check nondecreasing served share. Separately establish each repair and acknowledgement delay. |
| `preparation-frontier-resume` | Resume from retained progress with at most one step reread and linear total preparation work. |
| `foreign-dependency-revoked-midway` | Recheck current dependencies before disclosure, including continuation. |
| `hidden-control`, `denied-control`, `suspended-control`, `empty-control` | Return the native disclosure or error envelope within the same work bounds. |
| `bulk-captured-population` | Verify preview and pending outcomes for the three eligible Collection Sources. |

A [Library preview](../../capabilities/library/bulk.md) sends `POST /v1/libraryOperations`
and expects `201`, phase `preview`, one selected Subject and one pending target.
The curated example examines two candidates and the other two examine one each.
Verify the saved Source, sort and filter. The preview is inert. Outcome reads
return `200`. The composed suite stops at that boundary.

For `bulk-retry-cancel-revoke`, take separate [operation evidence](../../../services/kernel/test/library/collection-bulk-operation.test.ts)
through confirmation (`POST /v1/libraryOperations/{id}:confirm`), replay, cancellation,
revocation and [bounded outcome pages](../../../services/kernel/test/library/growth-bulk-outcome-page.test.ts).
Only the captured, still-eligible targets may change, once. A preview cannot qualify
those effects.

## Measure each source of work

Derive the [native bound](../../../services/kernel/test/performance/support/composed-discovery-bounds.ts)
before inspecting results. The ordinary two-slot page asks for five native refill
slots initially (`2 × remaining + 1`). The composed case uses eight slots per read.
Include preparation, overlap, rereads, rejection, lookahead, nested Access and
engine work, even when the final answer is short.

At [64, 512 and 4,096](../../capabilities/search/filtered-list-cost.md#three-scale-checks), grow each of
catalogue size, matching population, sparse nonmatches, unrelated history, owner
pools, aliases and duplicates, cursor depth and privacy reductions independently.
Fix the selected neighborhood. Enforce all counted ceilings without slack,
including candidates, dependency points, index work, connections per backend,
output slots, request and response bytes, statements, rows examined and removed,
and shared blocks. Rows, statements and bytes stay constant in population,
blocks logarithmic and engine work constant or logarithmic. Bound total
preparation separately.

The [fixture](../../../services/kernel/test/performance/support/composed-discovery-fixtures.ts)
needs actual Auth, Access and History. The isolated Auth child installs History and
the event catalogue and shares the Kernel receipt ring with its Access pool.
Keep original Access failures visible and settle acquired resources on setup failure.
Share classification, diet, Book and Recipe setup on one editor stream so concurrent
consumers cannot duplicate Subjects.

Search owns direct and prepared public plans, Library and Commerce the admitted
owner plans, and the Zone owner the composed page. Keep browser, security,
full native scope and integrated-revision evidence distinct. A served-share
observation alone cannot certify a production acknowledgement bound.
