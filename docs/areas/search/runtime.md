# Evidence for a live Search installation

Use these checks when a reader can find a result but its freshness, authority, origin or
cost is uncertain. Start with [the actual visit](../search.capabilities.md). An analyzer
can tokenize a title correctly while the public page still shows the wrong author. Verify
each boundary and then the same observation end to end.

[Search contract](../../../services/kernel/src/search/README.md) ·
[Worker harness](../../../services/kernel/test/search/README.md) ·
[Public scope](../../products/scope.md#public-systems) · [Verification](../../development/verification.md)

## Installed analyzer acceptance

Use the [pinned engine and base digest](../../../services/kernel/db/search/opensearch/image.json)
with the [OpenSearch image](../../../services/kernel/db/search/opensearch/Dockerfile) and `analysis-icu`.
Update the receiver descriptor with the engine. The [image builder](../../../services/kernel/scripts/search.ts)
checks both inputs before reuse. Check the installed `cjk_bigram_v2` mapping and stored
offsets. Keep three observations separate.

1. Compare actual [tokens](../../../services/kernel/test/search/index-definition.test.ts)
   for Traditional and Simplified Chinese, voiced Kana, width, case and Latin text. Exercise
   word prefixes, phrases across values, duplicate names and a nonmatching longer phrase.
2. Send real released labels, aliases, `schema:name` and alternate names through the
   [ordinary writer and physical index](../../../services/kernel/test/search/cjk-engine.test.ts).
   Preserve each language, including `und`. Compare original-script offsets, alias languages,
   romanization and prefix evidence through a locale switch. Overlapping CJK tokens can
   explain additional current aliases. Require the queried original name.
3. Change the source before indexing. Independently read its current terms. A stale engine hit
   cannot establish eligibility or explain the match using retired evidence. Check installed
   analysis on the queried generation within the 32 KiB scan bound. Empty tokens or malformed
   replies from a text analyzer produce typed unavailability. Normalization has its own contract.
   Repeat the [served visit](../search.capabilities.md#observe-six-connected-journeys) against
   the same identities. A renderer fixture alone cannot confirm indexed disclosure.

## Observe the default worker

Use the production module list, native source and real credentials in the
[isolated harness](../../../services/kernel/test/search/README.md#run-and-observe-the-default-worker).
Keep the check’s database, physical index names and process ownership private.

- Verify issuer-bound JWKS transport, exact scopes and ordinary grants on the real anchors.
  The Auth supervisor and Kernel worker each launch their own SDK once. The installed worker
  uses the actual ordered registrations, Content environment, current Access action catalogue,
  shared native applications and receipt keys. Wait for the child’s listener before initialization.
  A registration alone cannot prove service startup.
- Check the original starters, including the Search runner and Trending service. Observe a
  real Semantic command, relation projection, current Search result, suggestion, checkpoint
  and continuation. A stop handle can exist before the initial inventory is ready.
- Pause only Search. Let other relays converge independently. Resume through the same installed
  starter exactly once, then stop the replacement. Exercise a node outage, worker restart,
  failed startup and overlapping isolated fixtures. Closing one fixture leaves the other
  operational. Confirm drain before removing its resources. A signal or forced exit cannot
  establish successful drain.
- Keep failure phases and bounded elapsed times. Require a completed response for each request.
  A child exit, timeout, ambiguous send, refused delegation, pool-concurrency error or omitted
  dependency cannot become an empty result. Do not relax deadlines or bypass native readiness
  to obtain a response.

[Public runtime](../../../services/kernel/test/search/default-public-runtime.test.ts) ·
[Mixed runtime](../../../services/kernel/test/search/default-discovery.test.ts) ·
[Real sources](../../../services/kernel/test/search/real-source-composition.test.ts) ·
[Review delivery](../../../services/kernel/test/search/review-discovery-receiving.test.ts)

## Rebuild without losing a record

While serving a real query, rebuild through the [Kernel operator command](../../../services/kernel/README.md).
Retain the original job, source revision, checkpoint, physical identity and generation. Change
one source during replay. Include a withdrawn record and a permitted record with the same label.

| Interruption | Evidence after recovery |
| --- | --- |
| A later source chunk fails | Bind each native snapshot to its own at-most-256-key chunk including the tail. Verify the separate 64-envelope batch. Replay from the committed frontier without inventing versions or skipping a key. |
| A bulk response conflicts or disappears | Reconcile the winning data per key, including same-version conflicts. Confirm actual refresh and successful shards before checkpoint advancement. A reported success count cannot identify a losing write. |
| An imported source loses permission | Recheck the actual configured route key and current source fence at rebuild. A former public projection cannot restore a withdrawn fact. |
| Workers race, lose progress ownership or restart | Check committed versions and per-partition coverage. Resume the native job against the same databases and prefix. Preserve the reader on the old generation until the replacement is reconciled. |
| The alias changes but its response is lost | Reread the physical identity before retry. Compare missing and extra keys, including equal-size wrong sets. Verify every home’s position and epoch against the same source cut. Existing readers retain their verified generation, including empty pages. A new traversal uses the replacement. |
| A delayed old write arrives after pruning | Inspect actual stored copies and external versions. A retired generation cannot be recreated implicitly. Verify that deliberate creation still works. API suppression alone cannot establish physical absence. |

Exercise complete producer coverage for each configured kind. A producer present under a
different registry or target set cannot satisfy the current generation. Verify signed,
filtered and terminal cursors, interruption of metadata reconciliation and a lost metadata
write response. Require a new useful result on the active generation after restart.

[Native source batches](../../../services/kernel/test/search/source-batching-native.test.ts) ·
[Bulk visibility](../../../services/kernel/test/search/bulk-visibility.test.ts) ·
[Source fences](../../../services/kernel/test/search/rebuild-source-fences.test.ts) ·
[Worker rebuild](../../../services/kernel/test/search/coverage-default-worker.test.ts) ·
[Physical identity](../../../services/kernel/test/search/physical-incarnation.test.ts) ·
[Metadata](../../../services/kernel/test/search/native-generation-metadata.test.ts) ·
[Automatic creation](../../../services/kernel/test/search/subject-auto-create.test.ts)

## Prove current disclosure

Use the [actual reductions](../../../services/kernel/src/semantic/public-filter-source-contract.md)
behind the [reader privacy cases](../search.capabilities.md#query-privacy).

- Require lossless recording at the source transaction and complete routing. Observe all
  4,096 homes logically using the homes behind or changed. Tracking only emitted IDs would
  miss exclusions. Scope narrowing can avoid irrelevant repairs but cannot replace current
  Access or per-row disclosure.
- Include local and foreign affected holders. Acknowledge only a contiguous reduction prefix
  after every dependent change is refresh-visible on the intended physical incarnation,
  consumer generation, projection generation and definition. Verify a late registration,
  old snapshot, lost conditional update, ambiguous sink reply and premature pruning.
- Observe before execution and revalidate immediately before disclosure. Race a whole reduction
  and acknowledgement between those two observations. A fresh final checkpoint alone cannot
  make the earlier rows safe. Verify useful pages after ordinary relay recovery.

[Native races](../../../services/kernel/test/search/query-privacy-user-cases.test.ts) ·
[Aggregate proof](../../../services/kernel/test/search/query-privacy-aggregate.test.ts) ·
[Owner revalidation](../../../services/kernel/test/search/owner-current-disclosure.test.ts)

## Receive a new identity

Follow a published mapping through the native Search participant and original custody.
Check old and new traversals, first application, release and replay in the Source maintenance
frame. Require the resolved public-filter definition and actual retained copies.
A release digest alone cannot identify a mapping. A missing self mapping stays unavailable
until initial publication or bounded recovery.

Use the full Library application for the matching case. Create the Collection through ordinary
own-account commands and scopes, keeping the real actor for follows and the complete Collection
owner role. Reject a substitute Collection grant on an Account. Check transfer to the current
owner, preserved occurrences and current disclosure on the next read.

[Identity participant](../../../services/kernel/test/search/identity-receiving-native.test.ts) ·
[Stored copies](../../../services/kernel/test/search/identity-receiving-native-store.test.ts) ·
[Canonical traversal](../search.capabilities.md#canonical-keysets-and-generation)

## Native account erasure participant

[Accounts](../../../services/kernel/src/access/erasure-contract.md#erasure-consumers) coordinates
[erasure](../../capabilities/accounts/deletion.md#account-erasure). Search is responsible for its own
[live copies and acknowledgement](../../../services/kernel/src/search/docs/erasure.md#native-account-participant).
Observe the following independently in the [participant cases](../../../services/kernel/test/search/erasure-participant.test.ts).

1. **Registration and absence of data.** Check both Search tombstone handlers in the full
   default worker, including without configured per-account data. Inspect actual live Subject
   generations. An empty inventory still requires current source proof. Reject more than three
   generations. Disabled configuration cannot establish that historical data never existed.
   Discovery Account copies have their own purge.
2. **Immediate disclosure and physical cleanup.** Use the same real persona setup for creation,
   fresh sign-in, human approval and execution of account deletion. Observe public reads at
   the account barrier. Check grace, active and rebuilding generations with actual
   documents. Include a personal name, withdrawn copy, private candidate, selected fact and
   surviving contribution with minimized provenance. Examine all applicable roles, verified
   terminals, foreign dependencies and private or unlisted cases. A derived personal Agent
   locator alone cannot cover them.
3. **Delayed effects and final acknowledgement.** Delay native bulk dispatch and response,
   prune a deletion version and replay a real effect. Preserve point-in-time custody until
   the exact native success receipt. Reject missing, failed, partial and foreign receipts.
   Wait for source minimization, copy removal and pending writes. Then observe the effect
   checkpoint and permanent Search acknowledgement separately. Verify that replay leaves
   the outcome immutable. Pending work precludes both an erased and a no-data result.

The [physical replay cases](../../../services/kernel/test/search/late-write-pruning.test.ts)
include both hiding and takedown, pruned tombstones, checkpoint loss before dispatch and
checkpoint loss after an applied response. Verify actual copies even if the API already refuses
the record. Without the producer’s complete locators and completion proof, leave that coverage
open. Shared-store cleanup, backups, legal holds and restoration require their own owners.

## Measure the work

Use [current budgets](../../capabilities/search/filtered-list-cost.md#budgets) at 64, 512 and 4,096. At fixed output
size vary population, matching rows, sparse gaps, duplicates, history, aliases, owner pools,
depth and privacy traffic independently. Include 4,096 actual originals in one group.
Exercise direct and prepared public and owner reads plus an aggregate page with 16 distinct
reads and 128 visible slots. Check final, empty, denied, retried and interrupted steps too.

| Plan | Observations at the boundary |
| --- | --- |
| Direct read of `s` slots | At most `min(600, 6s + 3)` examined candidates, three refill rounds, six catalogue searches or three owner seeks. Include rejects, duplicate support, lookahead and rereads. |
| Ready prepared result | At most `2s + 2` candidates and two index reads. A raw tag-property superset can require examining up to 600 retained rows before current proof. Account for that preparation separately from serving a ready result. |
| Common page at full limits | At most 816 candidates, 6,784 points, 14,080 examined rows, 72 statements per backend, 96 engine searches and one connection per backend, including shared disclosure. |
| Privacy observation | At most two statements and `64 + 2 × (behind homes + changed homes)` examined rows. Include the final status check. A full head scan exceeds this budget. Attribute keyed row checks in the complete measurement. |
| Retained preparation | Per step check 1,000 inputs, 1,000 writes, one frontier write, 16 statements, four engine searches, one connection per backend and 4 MiB returned. Apply the owner’s separate funded allowances for Members. Confirm forward progress after interruption. |

Include examined and removed rows, blocks, request and response bytes, Access and dependency
points and every backend pool. Sum `next_doc_count` and `advance_count` across the whole
engine query and every shard. Small output cannot justify scanning every match. Vary repair
latency and privacy reduction rates. More unrelated reductions must not reduce the served
share. A missing measurement cannot be recorded as zero.

Use the [released Book composition](../../../services/kernel/test/search/growth-book-composition.test.ts)
to compare the same 128 slots anonymously and as an owner. Collect direct and prepared
[query](../../../services/kernel/test/search/growth-query.test.ts),
[rating](../../../services/kernel/test/search/growth-rating-query.test.ts) and
[page](../../../services/kernel/test/presentation/growth-pages.test.ts) evidence where each plan
is admitted. Library measures personal sources. Semantic measures the composed Zone consumer.
One owner’s helper counts cannot certify the whole request.

## Native Search and page checks

Use the [real-worker harness](../../../services/kernel/test/search/README.md). Each wrapper must
run every current declaration in its linked specification with zero skips, todos or failures.
The specification owns the exact titles. The checks below identify their observable outcomes.
Record a demonstrated failure, registration, exposed implementation, native result at a named
revision and promotion separately. The [verification rules](../../development/verification.md)
and [runtime checks](#installed-analyzer-acceptance) apply alongside the served visits.

### Search

[Search outcomes](../../../specs/search-outcomes.test.ts) ·
[Wrapper](../../../services/kernel/test/search/outcomes.test.ts) ·
[Driver](../../../services/kernel/test/search/outcome-driver.ts)

`bun run --cwd services/kernel check test/search/outcomes.test.ts`

Check Chinese, Kana and Latin normalization, alias and description boundaries, editor and
guest parity, suspension, new-Subject freshness, adopted Global filters, paused reductions,
name ties and confidential cursors, rebuild, prefix suggestions, text and filter admission,
and outage recovery. Public responses omit totals.

### Relation facets

[Relation outcomes](../../../specs/search-relation-facets.test.ts) ·
[Wrapper](../../../services/kernel/test/search/relation-facet-outcomes.test.ts) ·
[Driver](../../../services/kernel/test/search/outcome-driver.ts)

`bun run --cwd services/kernel check test/search/relation-facet-outcomes.test.ts`

Check positive and negative membership beyond the preview, disclosed overflow identities
and labels, source loss while paused, updates, hidden targets and a refused qualified
control that preserves unqualified author matching.

### Public pages

[Page outcomes](../../../specs/pages-outcomes.test.ts) ·
[Wrapper](../../../services/kernel/test/presentation/outcomes.test.ts) ·
[Driver](../../../services/kernel/test/presentation/outcome-driver.ts)

`bun run --cwd services/kernel check test/presentation/outcomes.test.ts`

Check one aggregate public read, identical concealment for missing, hidden and taken-down
Subjects, publication grant, activation, executable-input rejection and route fallback.
A dispatch helper or recorded upstream renderer alone cannot establish the native page.
