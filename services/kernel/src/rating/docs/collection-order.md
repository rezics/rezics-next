# Keep a prepared Collection in rating order

Use [the private change reader](../collection-changes.ts) only on the same native store as the
Collection and the shared writer fence. Search owns the watermark, the intersection with Library
and the fresh checks around projection. Keep [both exact Realm proofs](realm-order.md#exact-subject-sets)
or the Global published figures, current epoch and views. A change result grants no access.

## What survives between requests

[The writer](../../../db/rating/migrations/20261227061600_collection_changes.sql) keeps the greatest
committed stamp for each standard population and routed Subject. Both figure and Realm rank mutations
cover the old and new keys, including deletion. No vote or figure values enter this index. The first
pending mark on a previously absent key matters just as much as publishing or removing a score of zero.
An active job makes the selected population unavailable. A completed job or prior change still leaves
a population reset, even if the active epoch looks unchanged. Figure readiness follows the existing
[publication rules](figures.md#public-figure).

A normal rank generation advance accompanies exact key changes. A lost generation resets its
population. A canonical population or certificate change can affect any Realm using that home.
Conservatively reset Realm orders on that evidence, even when the changed Subject is outside the
Collection. Standard question, label and lifecycle changes apply to both orders. Key pruning leaves
a population loss marker in the same transaction. Truncation also leaves a reset.

## Bound per cut

[Semantic](../../semantic/collection-changes.ts) attaches the [Rating suffix](../collection-changes.sql)
to its own validated placement and change observation. Each combined statement reads the standard
question, lifecycle, selected prior and pending jobs by exact keys plus at most three indexed reset
probes. The eighth seek reads 1–101 places including the caller's lookahead in the selected population's
stamp index. No home enumeration. Preserve the native Rating decoder and order by numeric stamp.

In addition to the Semantic cost, charge eight points and possible misses, seven control rows, the
requested bound twice for the range and window, 512 bytes and 320 bytes per place before checkout.
Charge the complete SQL text once. Exact proofs, Library probes, authority and the opening barrier
are separate.

Seek strictly after the validated watermark without an upper bound. A later update can replace a
change that was already inside the reader's interval. Only advance through a jointly verified prefix
under the shared sealed barrier. A reset retires the episode. Unknown evidence withholds results.

A row trigger updates at most two local keys or reset markers, with a fresh shared stamp per upsert.
Count nested publication work too. A single figure publication can change the figure, its rank and
the target and predecessor edges. Each changed row pays its own capture. Storage follows distinct
population and Subject keys plus local reset markers, independently of the number of Collections.
