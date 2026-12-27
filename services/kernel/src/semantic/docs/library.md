# Library title, identity and observation reads

[Kernel Semantic](../README.md)

The caller retains its own viewer and deadline. Semantic supplies evidence and work declarations.

## Shared Collection title points

The [worker read](../collection-title-points.sql) takes one fresh statement per 1–100 terminal IDs.
Each position probes the active home, erasure-aware Subject, ready selection, latest redirect and Subject
label. Preserve order and repeats. Missing evidence or a redirected terminal stops the batch. Withheld
terminals return no text. A visible terminal may lack a label. Each returned label costs at most 8192
UTF-8 bytes. Refuse an oversized value without truncation.

Native term writers maintain `canonical_name` as the first current label in language order. This matches
Search for the supported ASCII language tags, independent of display preferences and original language.
Release the connection before [normalizing](../../search/collection-title-projector.ts) on the physical
Subjects index. Return a distinct withheld marker. Only visible inputs, including explicit absence,
receive a [proof](../../search/collection-title-key.ts) binding the full tagged input, terminal, build,
format and exact binary key. Withheld inputs never reach the analyzer and never pass visible verification.

The [projector](../../search/collection-title-installation.ts) binds the prefix, definition head and digest,
worker protocol, first-label rule, installed normalization recipe, engine and image pin, length policy and
key encoding. A new release head changes the format even if the raw label stays the same. Generation and
physical UUID form a separate installation commitment with that format. A completed clean order can
serve a shared name visit without text during an isolated engine outage. Every live engine consumer
still checks its allocation. Library fences the source, changes, ownership and reader disclosure.

Opening and confirmation each observe the current release and make four engine reads under the same
turn deadline. Check alias inventory, sort allocation, the exact name mapping and analysis settings at
that UUID, and the node and plugin inventory. The last two replies each have a 64 KiB ceiling. Require
all nodes, a common build, the pinned engine and analysis-icu versions, at most 256 plugin entries and
the same node set and build at both ends. Missing inventory access stops the turn. Add the existing
[bounded analysis batches](../../search/docs/requests.md) for distinct visible names between observations.

The [image recipe](../../../db/search/opensearch/Dockerfile) pins the base and installs the upstream
plugin by name. Runtime metadata cannot attest the final image bytes or rule out transient replacements.
Before enabling publication, verify and pin one immutable image including ICU data on every node, use
homogeneous workers, and prohibit in-place replacements. Rotate the format and rebuild for changed
artifacts, data or worker semantics. Keep the order unpublished when these conditions cannot be met.

## Ordered Collection changes

[Collection validation](../collection-changes.ts) runs on one primary with complete current partition coverage.
Compare the same store, topology, restore, installation and allocator identities throughout the turn. A missing
control is unavailable. A different identity retires the old observation. Keep [scoped identity](identity-readers.md),
Collection generation, reader authority, deadlines and the selected rating population independently current.

The [mutation hooks](../../../db/semantic/schema.sql) keep one row per changed live Subject.
Track the latest stamp for base inputs and for all inputs. Keep the greatest of each
when a writer with a lower allocation arrives last. Each allocation reads the turn, takes one shared transaction
lock, then reads the reserved and issued floors before advancing the clock. This adds two sequence reads
per allocation with no additional client statement. Charge one indexed upsert per mark, a Subject point for
local keys and a foreign key check on insertion. A move still visits both endpoints in key order. Count nested
triggers, cascading loss and independent Rating marks separately. Writers never enumerate readers
or update another owner's results.

A keyed child insert first probes the marker for its exact route and Subject. An existing base mark covers
both streams while the same writer holds the shared lock. Require equal stamps, the full base writer `xid8`
and the matching tuple `xmin`. A statement-only mark clears the writer field and cannot cover a base change.
A savepoint rollback undoes its marker and releases its new locks together. A released child's different
`xmin` forces a fresh allocation. Updates, deletions, resets and Subject inserts keep their ordinary rules.

For the [tagged Book](../../../test/semantic/book-canonical-birth.test.ts), the Subject, selection state,
revision, three facts, term head and two selected statements cost nine trigger calls. On a clean birth
the Subject pays for one mark and the other eight calls each pay for one key probe. An uncovered child
pays for the probe and the ordinary mark. A failed attempt still consumes its work and can leave sequence
gaps. The nullable writer adds eight payload bytes when present and no index. Receipt replay skips creation.

Use the base seek for names and Types. Include statements for scalar, relation and text predicates. Public
text includes [statement names](../../search/document-names.ts). Check changed keys against both the original
and terminal reference indexes including excluded supports. An incoming relation or other foreign target needs
its full dependency check or conservative invalidation on external changes. A bare string code compares
holder values directly. [Prepared selection](../../search/collection-order.ts) admits published roots and
compositions registered entirely through Global, including for excluded candidates. A historical community
owner grant can expire without a mutation. Follow the registered parents even when Global copied the same
term. Read display-only values afresh.

One required Book type with one exact forward keyword, included or excluded, can keep working across unrelated
edits. Require scalar-only qualifier declarations and no other foreign dependency. Each fresh suffix embeds
the [direct identity point](../identity-subject-scope.ts) once, including when every candidate was excluded.
Require a visible self terminal, exactly one original and the same published identity basis. A redirect stamps
its origin, so also seek [all origins by target](../../../db/semantic/migrations/20261227081609_redirect_target.sql).
Every incoming chain has a final edge. Even a superseded edge keeps a new visit on conservative coverage.
An existing narrow checkpoint cannot lose or change its proof. Restart on any Semantic change to the keyword,
and keep testing every changed holder against the whole source. This proof only controls reuse. Both polarities
still need [current relation evidence](../search-relations.ts).

Charge fourteen extra points per attempted suffix, including misses, and the bounded identity packet on the
same statement. Each non-null redirect adds one index entry. This target lookup requires a complete co-located
primary. A per-shard negative cannot certify absence across homes. Before splitting the store, provide a
complete reverse lookup on the same cut or disable narrowed reuse.

A hard deletion releases the key and raises a route-local loss floor. Imported fences and changes involving
Global definitions invalidate statement-dependent results. Changes solely to another Context, its extensions
or its composite registrations skip this reset. Holder and truncation hooks remain independent.
An erasure can hide a personal agent and its uses as an item or qualifier. It raises the general floor
without recording account details. Base release changes also invalidate both seeks.
Truncation rotates installation identity. Keep all three sequences logged, noncycling and at CACHE 1.
Never reset them in place. Restore must rotate the native restore generation. Replacing a sequence changes
lineage. An allocation at or below either sampled floor fails. No sequence maximum proves a committed cut.

### Opening under overlapping writes

One [standalone statement](../collection-barrier.sql) reads installation identity, then tries an exclusive
transaction lock to elect one opener. Contenders return busy. The opener uses only try-locks, with no
writer rows or external calls under the grants. A writer can encounter an already granted exclusive until
the statement ends. Queuing an exclusive behind an old writer could strand a new writer holding a row the
old writer needs.

Only the elected opener sets `collection_change_turn`. Its sign selects the writer lane, zero for
nonnegative values and one for negative values. Its magnitude is a reserved stamp. Writers read live
sequence state even under an old SERIALIZABLE snapshot. Each lock lasts through its transaction.
A writer samples both floors under the grant so a delayed choice cannot bypass a newer reservation.

1. Try the inactive lane exclusively. If busy, leave both floors alone. Otherwise try the active lane too.
   With both exclusive, issue a fresh clock value immediately.
2. With active writers, reserve a fresh clock value and switch lanes with one signed `setval`. This first
   switch alone issues no new proof. At reservation the incoming lane is exclusively held. Every surviving
   writer with an earlier stamp therefore holds the outgoing lane.
3. The next switch requires exclusive access to that outgoing lane. Only then can the earlier reservation
   be issued, and only above the issued floor. New writers can overlap the drain. Even a writer missing
   several switches takes a lock before allocation. Holding the inactive lane blocks a switch outright.
   Holding the active lane blocks the following switch. Neither permits sealing over that allocation.

Sequence writes survive rollback. A gap before switching is harmless. Issuance precedes the switch, so an
abort between them leaves a superseded reservation that cannot be reissued. A lost reply after switching
leaves lane and cut together. The next opener still has to drain the old lane. Transaction rollback removes
its marks with their grants. A child rollback cannot release a surviving parent's grant.

The first candidate snapshot follows the statement. Busy gives no new watermark. A previous safe watermark
can still be validated. A long writer can delay its cohort indefinitely. No deadline or lost reply releases
a live grant or extends a reader's authority.

[Seek](../collection-changes.sql) strictly after the safe watermark in a fresh snapshot, including at close.
Never cap the seek at the new barrier. A later overwrite can move the only remaining change past that barrier.
Validate both streams together before advancing, at most through the barrier and only under the same episode CAS. A full window proves
no exhaustion. Keep the settled Collection frontier while draining verified disjoint prefixes. Withhold results
until the complete suffix is checked. Overlapping writers can delay the barrier and sustained distinct changes
faster than validation can delay exhaustion. Neither condition licenses an unproved page.

Each observation reserves one statement. The turn adds one sequence identity check to both paths.
An opening reserves 16 points and 20 rows even when busy. Its eight rotation operations cover election,
two sequence reads, two probes, allocation and at most two sequence writes. A seek reserves 13 points and
17 control rows plus up to 101 indexed rows including the sentinel. Reserve one possible missing control
plus two empty range probes on a seek, the statement bytes, 512 transport bytes and 80 bytes per key.
These controls charge no result candidates.
For rating order, append the [selected population suffix](../../rating/docs/collection-order.md#bound-per-cut)
in the same statement and charge its points and rows. Send the Semantic control and changes once
alongside the first Rating row, including on an empty score range. Missing evidence withholds both.

## Library whole-source title inputs

Use one 101-entry native acceptance to cover Content/current-Access binding and multi-chunk receiving; keep Semantic v2 unchanged and gate production wiring on the confirmed Content and root composition boundaries.

Library title basis v2 hashes the active Global Definitions release and all 4,096 native owner tuples plus transactionally maintained per-home title-source revisions; Semantic source and identity writes advance those revisions, while Core commit positions and Library-only derivatives do not.

`adapters/title-inputs.ts` exposes `createSemanticTitleInputsAdapter(pool)`, whose `observe({subjects, deadline})`
returns a whole-source `basis` and at most 100 exact original-key entries. Empty `subjects` returns the same kind of
basis with no entries. Content composes this observer with its current Access disclosure and Content-owned source
evidence; Semantic makes no viewer allow decision. A visible original with no labels returns an empty label map. A
missing, hidden, pending or unsettled subject, identity mapping, home or release returns `unavailable`.

The v2 basis is SHA-256 over the active Global Definitions release digest/head and the ordered complete vector of all
4,096 homes: partition number, owner node, epoch, write state, moved owner and the home’s Semantic title-input
revision. It excludes `core.partition.position`, which advances for consumer-only Library commands as well as source
commands. The Semantic baseline seeds `title_input_home_revision` for every home.
Row triggers advance it in the same transaction as changes to Subject
visibility, current term heads and facts, Subject revisions, redirects, original-language facts/adoption/candidates,
candidate disclosure, retractions, lifecycle, and identity mappings, dirty state, control groups, original directory
rows and only the native commit currently referenced by an original's closure registration. Row triggers read the
typed route or partition directly without serializing the payload. A self mapping with one home touches it once.
Moving a mapping advances all distinct old and new source and control homes in order. This covers empty homes
without scanning subjects or history. The clock identifies changes between committed read snapshots.
A writer can reuse its own home invalidation when both its full transaction ID and native tuple writer match.
The first change from each independent writer advances the revision under the home row lock. Savepoint and transaction
rollbacks restore the prior clock with the source data. A tuple written in a subtransaction can advance again.
Truncation is covered by a bounded update of the fixed 4,096 revision rows. The basis is independent of requested
IDs and uses no sampled maximum, process cache or relayed projection. Any missing or inactive owner or title clock
prevents a current observation.

The [public Book input check](../search-public-book-inputs.ts) can also use
the revision immediately before an uninterrupted sequence of new originals.
It does so only for positively rechecked, visible, singleton self identities,
including the direct keyword. It rechecks each identity, group, original,
dirty head, selection and covered link range in the same observation.
The population basis, missing keys and callers that can observe a new
relationship keep the complete revision.

The [clock triggers](../../../db/semantic/migrations/20261225185304_semantic_baseline.sql)
retain one predecessor and one current writer key in each fixed home.
Only an actual Subject insertion can start this exception. Compatible
first-state rows may extend it for that key in the same transaction.
Another member in that transaction, a move, an ordinary mutation or
truncation clears it. The full revision still advances for a fresh key.
A rollback restores both observations and a missing seeded home fails
the write. The work per key is independent of the number of originals
that have entered its home.

Each observer takes two complete basis snapshots around its batch. The batch itself reads current identity mappings,
visible Subject state, labels and `schema:inLanguage` facts in one shared repeatable-read snapshot. It preserves the
exact original ID while resolving one current terminal; a missing or redirected terminal stays unavailable. The label
query matches `read-label-choices.sql` for current terms; original-language selection matches the public summary's
Global Context, adoption, candidate disclosure and lifecycle rules. Entries carry the terminal as `sourceId` and
`identityEpoch:terminalRevision` as `sourceBasis`; definitions changes and all
home revisions still retire the outer complete basis. Each per-terminal label map is limited to 8,192 returned bytes,
and the complete batch to 1 MiB; an oversized map is unavailable rather than a partial label set.

Cost is fixed at two read snapshots per observation, each with one 4,096-home owner/revision statement and one resolution
of the active release through the existing native reader (which verifies availability and reads an uncached body).
Empty observations pay only this fixed cost. A nonempty batch adds one exact partition-metadata statement for at most
200 original/terminal homes, one title
statement per such home, and the existing identity reader's two evidence passes over at most 100 source and 100
control homes. Returned semantic rows are at most 200 Subject states and 100 label maps, bounded to 1 MiB. All
Semantic snapshots finish before the observer returns and before Library can open its transaction.

Title provenance rides the same exact title batch and whole-source basis, retaining each label's current
term support and the selected Global original-language candidate/revision; verified native and agent origins remain
explicit, incomplete bindings are unavailable, and imported tuples use Semantic's native tuple routing.

`adapters/title-inputs-provenance.ts` exposes
`createSemanticTitleProvenanceAdapter(pool, routeKey)`. It returns each exact original, one-hop terminal, identity
epoch and terminal revision, plus a value-matched binding for every current label and the selected Global
`schema:inLanguage` statement. Label support is the current term head's exact support revision, slot and sequence;
original-language support is the selected compact fact or adopted candidate and its exact revision. Selection keeps
the existing Global adoption, rank, visibility, hidden-candidate, retraction and lifecycle rules. A present source
revision with null `source` is native; the closed `{kind: 'agent', subject}` source remains agent provenance. Missing
revision/source evidence, malformed origins, value mismatch, redirect drift or incomplete binding bytes return
`unavailable`. Imported Source metadata is carried only when read from that exact support revision; its tuple route
comes from `importedTupleRouteOf(pool)` and the supplied route key. Semantic does not read Content fences or make an
Access decision; Content still reads the returned tuples through `readFences` before title installation.

The provenance adapter reuses the existing title observer and its basis, with no second title value reader or clock.
For a nonempty observation, the title observer takes its ordinary two complete basis snapshots around the bounded
title batch. The keyed provenance snapshot follows, then an empty observation checks the same basis after that read;
all four basis snapshots must agree before the adapter returns. Empty input takes only the ordinary two basis
snapshots and no batch statement. The source snapshot touches at most 100 terminal Subject keys, returns at most 100
Subject rows, and uses one exact partition-admission statement plus one provenance statement per touched terminal
home. Its support map is capped at 16,384 bytes per terminal; oversized support is marked incomplete instead of
truncated. It joins one exact support revision for each current label and at most one for the selected
original-language candidate; these keyed joins do not read revision history. The final provenance result is capped
at 1 MiB. There is no per-Subject HTTP. Content and Library transactions begin only after the adapter has returned.

The [title batch](../title-inputs-read.sql) checks the union of original and terminal IDs. The
[provenance batch](../title-inputs-provenance-read.sql) checks each distinct terminal again.
Each visible Subject with a [committed editorial head](subject-reading.md#current-editorial-revision)
saves one latest-history point per observation. Keep that point in the budget for null heads and
readers with an assigned transaction ID. With full coverage, 100 originals save 200 points when all
map to themselves, 102 with one shared external terminal or 300 with distinct external terminals.
Revision values remain text. The exact label and language support reads, basis checks, statement
counts and byte limits stay unchanged.

Import boundary: the adapter and native reader use title contracts through `contract/index.ts` and partition reads
through `database/pool.ts`; Content's integrated receiver remains the acceptance owner for source-fence composition.

`adapters/progress-identity-statements.ts` owns definition-release and identity-mapping SQL descriptors for Library progress planning, using `contract/progress-identity.ts` statement names. Library composes those producer maxima; it does not import the SQL. Mapping, definition activation and type/reference bounds stay Semantic-owned.

## Library observation provider

Semantic supplies Library one typed observation capability and owns canonical identity, Follow reference,
release and summary reads, plus shelf identity/type reads. Its native adapter owns SQL and parameter order, array and
JSON decoding, result projections, language fallback, currentness and each finite work declaration; the application
returns declarations with the work reached. Library keeps its actor, deadline, transaction/pool and reservation and
composes the declarations without treating them as funding or authorization. Production composition supplies one
instance to all nested consumers.
