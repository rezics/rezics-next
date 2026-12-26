# Personal facts and actions on a result page

A signed-in reader can see their own status and score beside a subject in someone else’s list.
Two appearances of the same Subject still have two occurrence keys. The personal facts may match
while the available action or return address differs. Keep this response private and `no-store`.
The [curator’s publication](collections.md) and [record audiences](visibility.md) remain independent.

## FULL personal list facts

FULL Library entries and static curated members use the row’s Type and current Semantic release
to select properties. The Collection presentation kind cannot override a member’s Type. Keep the
usual summary and cover with optional `facts`. A visible Subject without configured values has
`facts: {}`. BASIC retains its existing shape. A missing or denied original or terminal exposes
neither the row nor sibling facts. Unavailable Semantic data or a changed native page fails closed
with `503 semantic_not_ready`.

Pass only returned rows to the producer, up to 100 raw occurrences. A keyset lookahead determines
`next` without entering Semantic or Rating. Preserve order, original UUIDs and duplicate occurrences.
Forward `Accept-Language` to both the fact and summary batches, including cover selection.
Use Semantic’s default when absent. Semantic rechecks active release, identity, disclosure,
related items and source tuples. Once the producer releases its connections, Library or Collections
reauthorizes and rereads the same native page before disclosure.

## Select the viewer’s own facts

The [viewer facts reader](../../services/kernel/src/library/viewer-facts.ts) offers
`prepareViewerFacts`, `readViewerFacts` and `viewerFactsCurrent` for staged calls, and
`readViewerFactsPage` for a complete read. Each batch specifies a question. Admit at most
100 raw rows, 16,384 encoded input bytes and 65,536 response bytes. Preserve repeated row keys
and requested Subject IDs in native order. Deduplicate only the underlying lookups.

Look up the exact requested Entry first. Only its absence permits fallback to the current terminal.
For standard question `00000000-0000-7000-8000-000000000001`, revision 1, units 0–20 in steps
of 1, use Content’s `createOwnCountedVoteReader` for every requested Subject, including a merge
survivor. A single reader, actor and ordered ID array survive prepare, read and finish. Its local
WeakMap retains the actual preparation, source epochs and selected-row evidence. A serialized
response cannot reconstruct them.

Prepare before checkout. Read in the caller’s account-home repeatable-read transaction. Release
the client before finishing. These are separate observations across native snapshots.

| Response | Native evidence |
| --- | --- |
| `present` | Includes zero. The supplied revision is the selected original vote revision. The counted revision remains separate. |
| `absent` | A missing vote has no selected row. A clear retains its tombstone, original and counted targets and revisions, time and transaction ID. The final comparison distinguishes them. |
| `unavailable` | Missing scopes or unavailable question meaning withhold the corresponding fact. A nonstandard question yields `unavailable/question` without rescaling. |

Identity, currentness or response-size failure can withhold the entire page. Unavailable disclosure
conceals the terminal. Pending mappings or changed account standing, authentication epoch, scopes,
question meaning or lifecycle, identity, disclosure or selected votes invalidate provisional results.
Retry the same admitted input with fresh preparation. Imported scores, session assessments, raw vote
presence and public aggregates cannot establish a counted vote.

The overlay cannot order an owner’s shelf. [Personal score ordering](personal-score-order.md)
uses Content’s separate whole-owner `readPersonalScoreCurrentness` check, including effects outside
the returned page. Pending preparation, identity repair and ineligible voter standing remain distinct
`503` outcomes.

## Offer actions on one occurrence

[Viewer personal actions](../../services/kernel/src/library/viewer-personal-actions.ts) exports
`readViewerPersonalActionsPage` and `ViewerPersonalActionsReader`. Add the exact disclosed
`resourceType` to each `rowKey` and original `subjectId`. Never replace an occurrence with a
sibling or a canonical target when matching commands.

A current `actions: {state: "current", allowed: []}` means a readable resource with no available
action. Unavailable actions carry a reason of `admission`, `currentness` or `dependency` and
leave unavailable facts concealed. Mounted `ViewerActionBindings` and `readViewerActions` supply
each action and operation pair.

- The owner’s Library authority governs entry update and deletion and progress-session creation
  and update. The resource’s rating authority governs manual votes. Only the standard question above
  permits `rating.vote_put` or `rating.vote_delete`. Imported conditional vote effects stay unavailable.
- Entry and progress commands and Content’s `createVoteCommands.putVoteOutcome` remain the writers.
  Web owns controls, pending writes, recovery and readback. Observing an action cannot execute it.
- An optional Book completion read matches the accepting Type and pin on an actual state.
  [Historical meaning](../../services/kernel/src/library/viewer-book-completion.ts) requires
  the original release. The batch allows up to four cold releases. Withhold completion evidence
  if a release is unavailable.

### Consumers and final checks

Search composes mixed results. Preserve original keys through the account-home read. Retain the
actual preparation and actor, release the client and call `viewerFactsCurrent` before Search’s
final `finish`. A false result discards the whole provisional page. Search still owns candidate
admission, source evidence and final disclosure. Preview consumers must batch the entire bounded
prefix with source connections released and recheck source membership afterwards.

Home receives the callable through `FeedDependencies.viewerPersonalActions`. Content owns
candidate disclosure and feed admission. Collection FULL members use `viewerPersonalActions`
and repeat `assertMemberPageCurrent` afterwards. Both callers must recheck the source once
foreign work finishes. Public discovery uses `readPublicCollectionDiscoverySummaries` and
`createCollectionDiscoveryAdapter` to return the current public ID, title and description and
omit withdrawals.

A public Collection visit may request one authenticated FULL member page. Join only exact
occurrence keys and original Subject IDs. Collection admission alone permits no personal actions.
Use the supplied action and operation pairs for that occurrence. Withhold controls if the generated
response cannot express the grant. Open the canonical Subject’s Library controls with a `via`
return to the filtered page and occurrence. A row without a native occurrence ID returns to the
page without a fragment.

## Work in a complete read

For N admitted rows, U distinct requested IDs and T distinct counted destinations,
`U,T <= N <= 100`. A successful nonempty standard `readViewerFactsPage` call adds the following
work to the caller’s own admission.

1. Prepare one bounded Library mapping and one visible question read. Native preparation adds one
   account-home snapshot, one standard question read and two mappings around one Subject disclosure
   batch.
2. Check out the caller snapshot, bind the account home and read the Library account. One Entry
   statement performs at most 2U exact or fallback seeks. The native read binds and checks its account,
   then performs at most T seeks and reads T rows in one counted-target statement.
3. After release, recheck the account and repeat the selected Entry lookup on a fresh home snapshot.
   Compare exact or fallback identity, incarnation, state, revision and pin. Native finish repeats
   the question, two mappings around disclosure and the account-home snapshot with its account point
   and T counted-target seeks. Repeat Library’s mapping and visible-question observations.

This path includes five account point reads, four question observations, six direct mapping calls
plus disclosure mappings, two disclosure batches, two Entry statements and two counted-target
statements. Each snapshot pays its own checkout, begin, commit or rollback and release. Mappings
retain Content’s supplied-source and control-home double collection. Disclosure also pays its
bounded mapping and original and terminal Access preparation and evaluation. Use the actual native
row, operation and connection limits. The response size alone cannot bound them.

Correlation and encoding cost O(N) plus bounded serialized bytes and native fingerprints. Indexed
positioning can grow with unrelated retained history. Avoid owner-wide scans, blanket reservations,
maintained caches, extra payers, vote mutations and repair. Empty, no-scope and unsupported-question
paths skip native vote work. Mismatch discards provisional facts. Overflow returns unavailable.
Deadline, cancellation and dependency errors retain rollback and release. A retry pays for fresh
preparation and snapshots without hidden refill or internal retries.

### Additional work for actions

Validate raw multiplicity and typed input before deduplicating `(resourceType, subjectId)`.
Release Library’s home connection before Access preparation. Read generic Subject and exact
resource-type batches, recheck Library facts, repeat both batches and check facts again.
Changed actions or mounted bindings yield unavailable.

The two passes add four bounded Access preparations and reads and two complete
`viewerFactsCurrent` finishes. With Entry access this costs three Entry statements in total.
Each batch has at most 100 distinct references. The per-Type Access caps are 64 actions and
256 operations. All repeated occurrence action lists must fit the same 65,536-byte total response.
Use one request deadline with no per-row network calls or internal retries. This is an internal
callable. Content retains client publication.

These are source bounds. Measuring unrelated owner and vote history growth with fixed admitted
identities, page size and bytes remains part of [Library acceptance](lifecycle.md#acceptance-and-cost-evidence).
BookWyrm’s owner reviews and Bangumi’s Subject scores illustrate why personal values stay distinct
from public aggregates. REZICS independently checks every contributing source.
