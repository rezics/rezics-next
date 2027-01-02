# Operation bounds and accounting terms

[Kernel Semantic](../README.md)

These bounds follow `subject.ts`, `links.ts`, `page.ts`, `item.ts`, `definitions.ts`, `bulk.ts`, `fences.ts`, their SQL, `http/subjects.ts`, `http/bulk.ts`, `semantic/http/definitions.ts`, and the subject/definition migrations and schema dumps; they are derivations, not measurements.
Let N be total subjects, P subjects in the anchor partition, F current descriptive fact rows of one subject, at most 512, d page depth, s page size, i batch ids, at most 256, D definition revisions (bounding both releases and activations), and M activated vertical manifests together with the bundled catalogue. U×t is one subject's editorial history.
For several subjects, F denotes their maximum; logarithms mean `log(2 + size)`.
Rows means rows examined, including filtered rows, not just returned rows; blocks means shared blocks accessed, including index, heap, and payload blocks, rather than cache misses or elapsed time.
A B-tree point probe examines O(1) rows and O(log size) blocks; range retrieval adds its visited rows and blocks, and inserts add logarithmic index work per row.
The table gives the supported indexed access shape, not a promise that PostgreSQL always chooses it; a possible partition scan is identified explicitly.
Fact indexes have size up to N times F, so write `L = log(N(1 + F))`; with bounded F this is O(log N).
Command history can grow without new subjects: let H count receipts/outbox/write-basis rows and `C = log(2 + H)`; it cannot honestly be bounded by N alone.
For variable-size subject payloads add B shared blocks, where B is the total payload blocks read or written (including the receipt); growth checks hold B fixed. Structural validation caps decimal strings at 127 characters and time years at 16 digits, so every value has a fixed maximum size. Bounds assume fixed payload sizes; definition validation enforces a 4 MiB release limit before publishing, with 1,024 types, 4,096 properties and 104 properties per type, and validates cold reads too. A cold read is linear in the release's canonical bytes and happens once per digest per process. A warm cache, keyed by digest, serves later requests from the validated body. Those requests touch the subject's type and the properties on its facts; they do not iterate the release. Their rows, blocks and statements are constant in M.
Each write command refuses more than 512 submitted facts before SQL. The subject's `current_facts` cap counts descriptive facts only. Each slot's `log_seq` stops at 33, and only an expand row may use 33. Term corrections allocate fresh immutable
slots and use indexed current heads, so current reads do not fold old term history. Head pointers and revision
field/language support locators contain no text; term text retains the existing fact producer/minimizer plumbing.
After validating the resulting terms, a correction compares at most 512 current and 512 resulting field and
language pairs. It sorts changed languages within each field and refuses more than 512 changes before allocating
a source set. Deletions consume a source entry even when they add no facts. An alias list consumes one entry
regardless of the number of aliases. Each entry can reference both its prior and its current revision.
`pageSubjects` enforces 1 <= s <= 100 at read entry (default 25) and fetches s + 1 subjects by primary key. A batched read refuses more than 256 ids before SQL.
For batches, g is the number of nonempty partitions, at most min(i, 4096), and P is the largest touched partition; for authorization, G is resource permission rows, U membership-history rows examined, q candidate organizations, and A total Access rows.
A sourced batch has at most 100 commands. T is the number of distinct source tuples among the candidates a read would show, bounded by the statements on that page. A command checks each tuple partition separately. A reader with a [shared snapshot](../current-relations-cost.md) can verify every addressed home together and read up to 100 exact tuples per statement on that database.
`subject_pkey(route, subject_id)` and `fact_pkey(route, subject_id, slot_id, log_seq)` locate a subject and one slot. `fact_label (route, subject_id, language) WHERE kind = 'label' AND operation = 'assert'` reaches label rows without the subject's other facts.
Counts below exclude the separately listed authorization cost unless a subsection includes it. A page read uses BEGIN, SET timeout, partition SELECT, one page SELECT, COMMIT (five statements). Link and relation pages use an unforced indexed projection range; inverse pages also probe pending merge work for at most `4 × limit + 1` holder ids, then reread the page after that work finishes. A subject read checks the projection requirements in its authorized snapshot, then uses unforced indexed reads for relation previews and counts. It adds one statement per descriptive slot view, one 13-row outbound range and one counter probe per relation property, 12 relation slot views per property, and one requested-id batch per partition plus one redirect-target batch per partition when needed. Related Access decisions use one prepared `subject:read` handle per ordinary page, with requests split into at most 200 ids; each Access eligibility phase probes one exact key per candidate id, batched into one statement per touched partition. The checkpoint read includes the pending merge-member probe when the checkpoints cover all requirements
or the first blocker permits a bounded proof of the Subject's local suffix. For the latter case it also
reports the first unmet caller requirement outside the local cut. The reader uses these observations only
after reading and validating the complete suffix against the Link worker's input classifier. A newer
same-home session or an uncovered foreign component remains a blocker. Polls refresh this evidence in
their next snapshot.

## Editorial revision head

Native creation stores revision 1 on the routed Subject. Writers advance the number in the same
holder mutation as the release, identity or terms. The [consent retraction](../statement-disclosure-retract-security.sql)
uses the security update and clears the head when the candidate's release differs from the holder's.
Security revisions, source loss, identity versions and release activation retain independent authority.

The [deferred guards](../../../db/semantic/schema.sql) require a managed head to start at 1, stay
at the same number or advance one step, and match its exact immutable revision and release.
Every later revision also probes the final holder. A separate history append beyond its head clears
the shortcut in the same transaction. A null head stays null. Such holders can lack history or have a
placeholder release. Readers use the [exact history lookup](subject-reading.md#current-editorial-revision)
in that case. The same lookup applies inside a writer before its deferred checks run.

One native birth adds one deferred Subject trigger and one revision key probe. The revision trigger's
predicate excludes revision 1. There is no second Subject write, new index, worker or client statement.
A normal numbered edit adds one deferred trigger per head and one per append, each probing one key.
The append's conditional update writes zero rows on a matched head. A separate unpaired append can
invalidate one holder, including its ordinary update triggers. A replay or no-effect edit advances neither
side. [Book birth and correction](../../../test/semantic/book-canonical-birth.test.ts) cover the holder
write count, failed advance and a separate append with rollback.

## Anonymous Book preview

An anonymous Global Book Detail without caller session components can supply one incomplete position from the
original authored birth on its authorized snapshot. The current owner head must be the birth, and its Link
checkpoint must cover the immediate predecessor or the first epoch must have an empty prefix. One complete
committed envelope must account for the single public keyword and its dependency. The normal candidate,
provenance, visibility, related and Summary reads resolve that preview. An unsupported or changed observation
uses the ordinary checkpoint wait. Native Link projection and its recorded checkpoint keep their own worker
lifetime, and the response issues the usual current subject component.

## Transaction and operation bounds

For commands, K denotes seven framework statements per successful fresh attempt: BEGIN, two SETs, time SELECT, another SET, fence SQL, COMMIT; add one receipt SELECT when configured and the body statements below.
The fence statement updates one `core.partition` row through `partition_pkey`, inserts one `core.outbox` row per event through `outbox_pkey`, and optionally one `core.receipt` and one `editorial.write_basis` row through `receipt_pkey`, `write_basis_pkey` and `write_basis_partition_no_position_key`; their partition foreign keys probe `partition_pkey`.
Counts are per attempt. `runCommand` and the operational executor retry contention
with fresh per-attempt authorization until the original deadline, using jittered
backoff of up to 100 ms with no attempt-count cap. Fence waits and extra constant-size
partition polls remain charged. The default deadline and executor behavior do not
change.

For a fresh mounted Book on an idle home, count driver submissions and sequential waits separately.
Assume a warm base release, unmetered native pipeline, current actor with complete empty inverse,
Global authority, no terminal mapping, mounted Rating and the [ordered writer](../../command/docs/execution.md).
Rate and release cost two submissions in two waits. Add [time and actor preparation](../../access/subject-birth-admission.ts)
and [Global authorization](../../access/resource-authorization.ts) in two waits,
then three submissions together for the home probe, BEGIN and lock transfer.
Receipt lookup with guarded allocation and enrollment take two submissions together.

* A single English label takes eight more submissions in one wait. They refresh the timeout,
  install grants and identity, write the Fact and Page together, guard History accounts, fence the
  event and receipt, record positioned History and force deferred constraints.
* An English label with a same-home keyword and word count takes ten in that wait. It separates
  Facts from Page and includes native canonical coverage. A qualifying foreign name can add one holder.

Each pays a separate COMMIT. Inside the writer slot this totals 16 or 18 submissions plus Access,
eight waits and three pool checkouts with the retained native account session. Before the slot,
bearer authentication adds one submission, wait and checkout. The release and clock batches include
three additional SQL instructions. Triggers and server execution still count. A retained Page can
consume the entire label submission budget with ROLLBACK in place of COMMIT before a fresh ordinary
attempt. Charge waits inside the slot, retries, cleanup and handoff to occupancy. These counts imply no latency bound.

A fresh Book writes one [erasure index entry](cost-erasure.md#distinct-origins-in-the-erasure-source-directory)
each for Subject and revision. Combining the former two entries per table adds one four-byte integer
to each retained key and removes a two-field key per table. A label also avoids one statement retention
entry. These erasure and retention changes save three index entries for either Book example.
Additional statement Facts still pay for retention.

[Selection maintenance](../search-source-cost.md#selection-writes-and-cold-fold) writes one ready
state row for either Book. A label alone needs no selection slots. A compact keyword and word count
write two selected rows and avoid two empty slot rows and their two primary key entries. The omitted
fields total 82 bytes of row data and 72 bytes of index keys before tuple overhead, alignment and
page occupancy. A first expansion or Global adoption still writes a slot marker.

Each [native Source set](lifecycle.md#native-command-record-sources) costs one insert and one UUID
generation inside its existing trigger. A rolled-back attempt still pays that work. Receipt replay skips
allocation. The 16-byte incarnation replaces a 4-byte sequence value. The home and transaction primary
key bounds each exact lookup to one row. History uses the same pair for its header and checks the
incarnation there. This removes one unique index entry each on the native set and History header.

Each History copy stores both UUIDs once. The primary key `(partition_no, artifact_type, locator)`
identifies a single artifact owner. A pending copy inserted with its position costs two index entries,
one for this key and one for pending rotation. A Book with one receipt and three events therefore
writes four copy rows and eight copy index entries. Account locators remain separate.

Each pending Work copy staged before its position is known costs a third entry in the partial
index on `(source_partition, original_transaction, set_incarnation)` where `original_position IS NULL`.
[Finalization](../../history/adapters/record-source-set.ts#L185) probes the header and only the staged
copies of that set, retaining the original partition check. Charge one update per staged copy.
Setting the position changes index membership and writes the primary and pending entries again.
Purge rotates one original at a time within the source and deletion generation, then reads the bounded
due prefix under that exact incarnation. Physical page, WAL and latency effects remain unmeasured.

Context owner-grant collection and final revalidation keep the 101-row query sentinel and recursively split same-home candidate IDs on aggregate overflow; a single Context above 100 current grants remains preparing, and directory cursors resume after the last consumed raw key.

| Operation                                           | Touches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Bound                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Growth check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Context discovery, lifecycle and current disclosure | Source-owned prefix/raw-key index; native Context/owner-grant batches per candidate home, released owner Account batches, current Access and final native revalidation; native retained preparation and exact erasure keys. Context PK/active point at native T; ordinary Access, command, receipt, basis and outbox; one Context update per real transition. Community reads also probe the exact direct current resource-owner grant and its Access account before cached extension/overlay use. Transferred Contexts follow the surviving owner; Global adds no owner-account statement. | At most 100 raw request candidates including rejects/lookahead, limit 1–100; indexed seeks and bounded native anchors under the original deadline and 64 KiB response bound. Each owner-grant query keeps its 101-row sentinel; aggregate overflow recursively splits same-home candidate IDs until each slice has at most 100 grants, while a single Context above that bound remains preparing. Final grant revalidation uses the same slicing. Released owner Account reads use batches of at most 100 IDs per home. One Source Context per preparation step, fixed sixteen routes per home; no request home/history sweep. Existing stricter Access, lifecycle, Source and erasure evidence limits remain binding. For n ≤ 100 candidate IDs, each metadata pass performs at most 2n−1 owner-grant probes; owner-account rows are bounded by 100 grants per candidate and read in bounded batches. Indexed blocks remain logarithmic in Context population and Subject history, with Access/command work separately charged under native evidence ceilings. Delete and restore share this shape. No dependent-Subject enumeration, history scan, cross-home SQL or cached permission. | Focused `context-directory.test.ts` current/private/deleted/revoked/empty/progress/restore outcomes are retained for later Goal acceptance; local typechecking is not native growth or runtime proof. `test/semantic/growth-context-lifecycle.test.ts` retains history/population scales 64/512/4096 and native pool work across delete, restore, Context, definition and overlay reads. Raw all-scale evidence was not independently recovered; this row does not certify physical all-Cost, retention/account cleanup or main closure. `context-lifecycle.test.ts` preserves settings/extensions/current decisions; `context-lifecycle-command.test.ts` covers receipt/noEffect, rollback, denial, state and time. |
| Subject summaries                                   | At most 256 raw input IDs, deduplicated; independently partition-bound full-key representative (12 slots) and summary probes, bounded selected edition probes, native current resource authorization, selected Content cover references, and exact source tuples in chunks of 100 per database. One batched authoritative partition-metadata read binds all addressed homes on the same final physical-pool RR client.                                                                                                                                                                          | For K input and bounded addressed keys: O(K log N) indexed point/range work plus existing label, slot, expansion and Access budgets. Final data statements are `2g_subject + 2g_edition + g_media + B + 1`, where B is `ceil(distinct tuples / 100)` on the database; BEGIN/SET/COMMIT, active-release lookup and native authorization are additional. At most two released planning attempts add their actual original-group representative/summary/authorization/anchor work and rollback; preparation is outside checkout. No per-partition transaction, nested checkout, pool.query escape, degree/history scan or cross-partition row join. The prior tuple allowance `Q_existing + 2B` remains an upper bound on the already-prepared covered fixtures (B=1); batch metadata replaces the separate tuple anchor.                                                                                                                                                                                                                                                                                                                                                                 | Existing subject-summary page/edition growth, original-language, privacy and shared-cover native controls remain later obligations. One authored `test/semantic/summary-snapshot.test.ts` exercises the actual mounted mixed-partition batch; measure the full native operation. No new growth campaign or claim of constant statements per physical database.                                                                                                                                                                                                                                                                                                                                                       |
