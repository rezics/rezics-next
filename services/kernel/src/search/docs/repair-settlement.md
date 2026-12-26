# Repair settlement and physical winners

[Kernel Search](../README.md)

Require the Search writer’s actual winner and the producer’s current evidence before advancing an original repair.

## Consumer settlement

Native consumer repair settlement is retained under the existing custody execution. The exact storage is:
`public_filter_execution.repair_settlement` holds `{id, bootstrap, covered, execution, pages, frontier, closed, fence}`;
`execution` is the immutable parent id, whose existing record retains the original start and own rows.
`public_filter_repair_page`, keyed by `(partition_no, observation, execution, ordinal)`, holds immutable
`{sourceStep, predecessor, frontier, complete, repairs}` (each repair retains kind, locator, own-home Source observation
and projection plus `receipt: {bootstrap, execution, step, locatorDigest}`; the private Source brand is never
serialized). `public_filter_repair_effect`, keyed by the same execution plus page/item, retains each actual native
writer receipt before advancing the scalar page frontier. The existing `identity_writer` row
holds `repair_locator`, `repair_action` and `repair_receipt` beside its ordinary enrollment, dispatch,
owner epoch, incarnation and visible/settled command positions. The locator binds observation, execution,
page and item. No repair writes bypass this writer. Native bulk receipts or exact winner/refresh recovery
are retained there; a lost response retains the dispatched token until recovery.

During first-generation Subject publication and Discovery preparation a complete original Book can already
have its physical winner. One Source step with one to four ordered locators can use a comparison if each
locator verifies the same complete projection and has an exact, indexed record. The Book must still be the
original visible terminal at revision one, with unchanged birth lineage, security revision zero and the same
meaning. The active home and epoch, exact allocated UUID and writer alias, and the settled Subject writer or
single live Discovery copy must agree. A pending identity handoff, a prior keyed repair, another retained
kind or an incomplete page excludes the comparison. The actual writer projection includes the current
listing and sort inputs. Discovery compares its complete body at the settled copy's recorded source position.
Both targets require the exact search-visible key, physical index, external version and body between two
matching owner reads. A comparison miss leaves the ordinary keyed writer responsible.

For a match, the page's `comparedBook` digest binds the observation, consumer, execution, ordinal, original
step, source and ordered locator receipts to a single `compared-book` effect at item zero. That effect
identifies the allocation, external version, document key, full body digest, encoded body size and native settlement digest.
A settled Subject writer binds either its positioned enrollment or its reservation. The latter
binds the observed home cut, original event ID and position, checkpoint reset revision and reservation
timestamp. Both bind the writer transaction and actual positive settlement. Intent and effect commit
together. The comparison creates no enrollment, command, dispatch, refresh or event. Replay
before advancement must recover that exact comparison. Independent settlement checks every original
locator and reopens the physical winner under the ordinary refresh, authority and shard checkpoint checks.

A strictly newer settled physical version under the original home, epoch and allocation can supersede a
comparison while its Source page remains current. Compare with the retained physical version.
Discovery can initially verify an older winner, then replay it up to the very same Source cut.
That replay must enter replacement even when the home has made no further progress.
The settlement attempt fails and returns one repair
coordinate to its maintenance caller. Outside the verification transaction the worker verifies the
original page again and dispatches the ordinary writer. Items one through the number of locators retain
each new native receipt in order. Item zero is unchanged. Interrupted dispatch reuses that exact writer
locator. Settlement then requires the entire sequence and a fresh winner pass. A missing witness, changed
allocation, changed Source or changed body at the same version cannot authorize replacement. In particular,
this protocol cannot restart a generation whose adopted Source step has itself become obsolete. Serving
reads and withdrawal checks gain no authority from this maintenance record.

## Reading the original receipt

`readPublicFilterRepairSettlement(pool, {queried, execution}, context)` in `public-filter-custody.ts`
returns `PublicFilterRepairSettlementResult`; its settled value contains the retained definition, queried
observation, original `CustodyExecution`, opaque `NativePublicFilterRepairSettlement` locator and actual
`CustodyCost`. Its private producer brand lives only in the canonical custody type module. The reader
uses the configured native `OPENSEARCH_URL`, never a process receipt cache. It verifies the immutable
native page advancement from the original bootstrap cut, the actual final/effectful Source step locators,
finished retained-copy work, every actual writer receipt and
current searchable winner, physical allocation and final locked writer/owner state before returning.
The real Source binding is installed by the existing consumer constructor through
`createPublicFilterCustody(pool, binding)`. That weak association routes constructor configuration only;
it stores no receipts, retained evidence or successful verification. Recovery installs the owner binding again.
The temporary structural consumer declarations in `public-filter-custody-contract.ts` match the committed
Source item ABI and selected step ABI until those original-module declarations arrive in this checkout.
Unsupported ports and legacy intents without their original locator remain typed unavailable.

The reader stages a bounded local snapshot, commits and releases its checkout, then calls the actual Source
`readRepairStep` and `readRepairReceipt` ports. Step verification compares the exact native successor,
predecessor, completion/frontier and ordered original locators (at most 256). Item verification compares the
actual owner-loaded repair body, including its original locator digest. Semantic projection data must match;
replay accounting may change, as in Source's original projection digest. The actual owner verification cost is
charged and the retained original intent is preserved. The final owner step additionally proves its original
complete window/chain and creation/change closure; an empty final step needs no item receipt.
Search does not infer this from counts, a current equivalent page, callback completion or a serialized brand.
For an exact bound Subject publication, the same native step invocation can supply the verified repair bodies.
Search compares them to its retained intent. The other paths keep separate receipt and Account owner reads.
A bounded pass checks contiguous linkage across every retained page, including empty pages.
The ordinal and predecessor cursor is bound to the closed execution, registration, definition,
queried cut and exact settlement excluding its renewable fence. When only the Source authority
changes, retain this local prefix and restart every owner check, effect and winner. An insert,
update or removal of a retained page or effect clears the prefix in the same transaction through
the evidence trigger. A different execution starts at the first ordinal. A fresh local
transaction compares the staged custody identity and evidence revision before it records the verified Source page. The same execution owns an ordinal and item cursor, unfinished copy sources and the latest
effect coordinate per subject. A later call resumes from that cursor. The original intents, writer receipts
and settlement locator keep their existing encoding. A terminal Source read verifies the original complete
seal again before each attempt to authorize acknowledgement.

## Bounded repair passes

For the first generation, [native maintenance](../public-filter-custody.ts) can stage up to eight
effect-bearing pages for distinct original Books. Each page must have exactly its item-zero comparison.
An ordinary receipt, a replacement, a duplicate Subject or a larger input ends the run in order.
The batch admits at most 64 KiB per intent, 4 KiB per comparison and 64 KiB per encoded document.
The ordinary reader handles larger items. Source can share its immutable execution join. Each step,
predecessor, current projection and ordered locator still needs independent verification outside the
Search transaction. Reopen the same custody identity, authority revision, evidence revision and progress.
Only the verified prefix can commit together. Each Subject must still have no unfinished projection,
no prior command completion and no newer position in that revision.

The [physical pass](../existing-book-repair.ts) can reopen a separate run of at most eight such
comparisons in home and Subject order. Keep the same per-key gate, owner, writer and copy locks.
Check every current custody digest and require one versioned hit per original from a complete physical
search. Match by document key and check every index, version and body regardless of hit order.
A failed member earns the group no progress. A proven superseding writer returns one coordinate
to the ordinary replacement path. The [native case](../../../test/search/existing-book-repair.test.ts)
covers a shared fold beside a replacement, reversed physical hits and rejection of a changed winner.

Winner checks read the original receipts and exact native Search winners in bounded batches. Source-head
and owner changes invalidate the page proof. Writer, gate, copy and native shard checkpoint changes
invalidate the winner pass. The reader refreshes before a new winner pass, includes every active copy and its
primary term in the native checkpoint, and rechecks the physical allocation, original custody and locked
authority revisions before it writes the final fence. A stored fence alone cannot authorize acknowledgement.
Subject and mixed targets retain their original receipt and refresh rules. Immutable release authority is
resolved before taking the local checkout. Source operations use the native binding.

For a Subject index, charge all 16 physical revision keys at opening and lock
all 16 in the same order at closure. Require a complete vector both times.
[A change in the last row](../../../test/search/public-filter-repair-settlement.test.ts)
invalidates a retained pass even when the Source revision stands still. An
unstarted pass may initialize up to 16 keys. Allow 36 more keys for these three
operations inside the same per-turn budget. Moving from four to 16 rows takes
the chance of two uniformly distributed homes choosing the same row from one in
four to one in 16. Doubling again would save at most another one in 32 such pairs
and charge 32 extra keys per verification. Discovery, Source and acknowledgement
clocks keep their four rows. The wider Subject vector invalidates old winner
digests and never extends a retention or delivery deadline.

The existing caller allowance charges all phases, including actual escaped intent and effect bytes, owner
reads, SQL controls, refreshes and engine work. Nonterminal progress returns the original execution as
pending. The FAA receiver still verifies and acknowledges its own original Source window independently.
The all-copy erasure worker now consumes the agreed `semantic/account-erasure-source` page port. It passes the
producer's opaque receipt unchanged to its native verifier in the receiving command, and advances a raw frontier
only after exact physical effects settle. Page verification transfers native custody, so it runs in the
same command as frontier advancement. Until then the native unconsumed page remains replayable. The final
complete-page receipt ID remains the replay frontier while independent personal cleanup finishes. The native producer supplies sealed page custody and separate all-home terminal proof;
page completion alone cannot authorize acknowledgement. Accounts' `HistoryBarrier` is only a locator.
