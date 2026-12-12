# Costs on the first public paths

The [historical inventory](../../research/performance-cost-audit.md#inventory) grouped related
operations at one source revision. Its counts remain historical. The rows below identify the
current operations behind the 39 Content and Commerce families selected for C3. They overlap
with [the proposal decisions](neon-proposals.md#phase-3-and-parallel-work). A source inspection
can establish a limit or find a missing case. It cannot supply a runtime receipt.
Use [product scope](../../scope.md) for admission and the [growth contract](../../goals/performance.md#large-data-acceptance)
for the cost of a successful, denied or unavailable visit.

## A reader encounters an image or a cited field

The 23 selected Content rows contained 17 matches, five partial matches and one mismatch.
Keep the [Content owner](../../../services/kernel/src/content/README.md) responsible for
the current cost of each operation. The numbers in the first column refer to the original
audit lines. The last column identifies the limit of the evidence.

| Rows | Current operation and source | What the evidence covers |
| --- | --- | --- |
| 140–148, 150 | [Media lifecycle, claim, exact cover, image publication, collection and source fence](../../../services/kernel/test/content/growth-media.test.ts) | Fixed pages, bounded input and changed set. A cover on a public page does not open a general upload or import capability. Charge image processing and retries to their own owner. |
| 149, 151–152, 171–172 | [Imported fields, author erasure, fence transition and purge](../../../services/kernel/test/content/growth-lifecycle.test.ts) and [initiation authority](../../../services/kernel/test/content/erasure-initiation-provenance.test.ts) | The local SQL boundary excludes external object enumeration, workflow history, redelivery and the total cost of retiring all of an author's records. |
| 169–170 | [URL reservation and status](../../../services/kernel/src/content/media-import-routes.ts) | The two [native growth cases](../../../services/kernel/test/content/growth-lifecycle.test.ts) have distinct owner rows. Each has 1, 4 and 16 scale units. A mounted reservation also records ownership and reads current status even on replay. A status poll rereads the source fence. Price the worker and any repeated polls separately. |
| 173–175 | [Authored append and read](../../../services/kernel/test/content/authored-fields.test.ts), [erasure](../../../services/kernel/test/content/authored-field-erasure.test.ts), [document read](../../../services/kernel/test/content/document-http.test.ts) | The missing owner rows now exist. The [HTTP authored read](../../../services/kernel/test/content/authored-document-http.test.ts) and the native tuple operation have distinct costs. A bounded page does not cap the sum of all viewer requests. |
| 176 | [Avatar selection and owner check](../../../services/kernel/test/content/avatar-media.test.ts) | The two owner rows now cite independent 64, 512 and 4,096 populations. The summary case uses 64 present and 192 missing keys. The separate 256-hit case spans two partitions. Neither measures every caller's identity fanout. |
| 196 | [Delivery, enqueue, status and registered steps](../../../services/kernel/test/content/work.test.ts) | The collection series holds its page fixed and separately grows actual changes. Reachable enqueue, status, image and cleanup jobs also have behavioral cases. Growth and recovery under unrelated workflow histories remain open for those paths. |
| 200 | [HTTP source fence](../../../services/kernel/test/content/source-fence-http.test.ts) | The owner now has a separate row for real HTTP authorization, both roots and current tuple evidence. The selected source scope is fixed. This does not qualify the importer. |

On a populated notice list with 50 distinct eligible avatars, each media pass can use
50 home submissions and up to 600 live variant rows. The [Media query](../../../services/kernel/src/content/read-avatar-summaries.sql)
aggregates before application validation. The database enforces the twelve-slot bound via
the format, width and unique slot constraints, including sub-320 images. Another limit in
the aggregate would not reduce that bound. Measure the occupied connections and physical
page reads at fixed visible authors, including recent deletions. Preserve the second
identity and media observations where the caller requires them.

## An entitlement check on a discussion

[Selling and purchasing remain closed](../../scope.md). The presence of a mounted route or an
old receipt grants no new sale. A signed reader can still incur
[exact Post benefit checks](posts-and-reactions.md#reusing-plans-on-a-long-discussion).
These are charged to the discussion even when no grant exists. Do not charge an ordinary
reader for the entire seller lifecycle or omit the cost of current benefit evidence.

The 16 selected Commerce rows contained nine matches, six mismatches and one missing
growth case. Keep the [current Commerce inventory](../../research/commerce-cost-lifecycle-quality.md#current-suite-inventory)
and [domain contracts](../../../services/kernel/src/commerce/README.md) authoritative.

| Rows | Present evidence | Remaining scope |
| --- | --- | --- |
| 122–129, 136–137 | [Orders and Access](../../../services/kernel/test/commerce/growth-orders.test.ts) and [entitlement paging](../../../services/kernel/test/commerce/entitlement-page-growth.test.ts) | Command envelope and authorization both exercise offer creation. They are not independent measurements of every caller. Keep temporal overlap, settlement dependencies and retries separate. |
| 130–133 | [Payouts](../../../services/kernel/test/commerce/growth-payouts.test.ts), [transactions](../../../services/kernel/test/commerce/growth-transactions.test.ts) and [payout pagination](../../../services/kernel/test/commerce/payout-page-growth.test.ts) | Recording eight new transaction keys with a fixed anchor bounds one change set. Price larger affected sets, provider completeness and retained history independently. |
| 134–135 | [Payment paths](../../../services/kernel/test/commerce/payment-path-growth.test.ts) now include signed ingress, reconciliation, settlement and the previously missing price revision. | Four independent populations at 1, 8 and 64 units use a local provider. Preserve the [reconciliation evidence](neon-qualification.md) for R09. General provider and recovery ceilings remain separate. |

R10 concerns configured money units and amount policy. Keep the
[current writer](../../../services/kernel/src/commerce/money.ts) in charge. R11 remains a
contract gap behind the selling grant. The [request](../../../services/kernel/src/commerce/routes.ts)
admits up to 1,024 characters, while [storage](../../../services/kernel/db/commerce/schema.sql)
allows 200 on the offer and captured order. Resolve with the seller form, command, wire
schema and uncertain replay before enabling the feature. Test exact Unicode boundaries
without truncation. Neither issue justifies opening the gate for a capacity experiment.
