# Relations

[Kernel Semantic](../README.md)

A book’s genre, its author and an appearance by a character can all use item-valued
statements on the Book. Find the [candidate slot](#candidate-slots) before comparing
assertions. For a displayed value check the [selected Context](../../../../../docs/capabilities/catalogue/context.md#realm-context)
and [current disclosure](subject-reading.md#context-slot-reads).

[Collection profiles](../../../../../docs/capabilities/library/collection-subjects.md) select an ordered property and
direction for a Subject. Share the original statement, position, qualifiers and disclosure decision
when listing tracks, chapters or works in a series.

The [relationship editor](../../../../../docs/capabilities/catalogue/relationships.md#current-relationship-authority)
batches Context operations with disclosure for each participant. The `semantic.subject`
resolver uses the same visibility checks as released Type resolvers, including custom Types.
Hidden or missing participants remain unreadable. `subject.propose` creates a revision under
its fixed Global Context parent. [Verdict and adoption](editing.md) require separate authority.

To verify a disclosed credit outside the Subject preview, request `subject.relations` with
`property`, `target`, the declared qualifier `key` when present, the reading Context and
`limit=32`. This reads one credit slot through the current statement and summary disclosure
path. The limit must cover the maximum selected set. Position, cursor, direction, type and
filter are incompatible with this lookup. It returns no continuation. A lagging result or
missing public statement cannot confirm a private review rank.

For a complete visit follow the [read budget](relation-visits.md) through the final cursor.
Use the returned candidate and both decision heads, the Links worker’s catch-up flag and
per-partition summary batches for labels. Read the public result independently after Global
adoption. For list filtering see [relation facets](../relation-facets-design.md) and
[rebuilds](../relation-facet-rebuilds-design.md).

## Withdrawing a candidate selected by a Context

For deletion, moderation or restoration of one credit, [inspect the raw Global
display](../slots.ts) before omitting hidden candidates. An undisclosed selection can
reappear on restore. There are two different upper bounds for the Context work.

- A normal or preferred Global credit can affect every registered suppression, even
  with no local pin. Seek the [last registered Context and the first nine
  registrations](../relation-visibility-contexts.sql) of this exact holder and slot.
- Outside the raw Global display, including its deprecated suffix, only an explicit
  replacement can select a candidate on an expanded slot. Seek the [last edited key
  and first nine edited Contexts](../relation-context-replacements.sql), skipping
  older adoption heads and Global. Check one registration and a latest selection
  of at most 32 per edit. Passive registrations require no slot reconstruction.

Through eight entries the command keeps defaults and both slot reads for each
possible match. The ninth moves delivery into [relation publication](../relation-publication.ts).
Non-credit visibility, deprecated history and local resolution requiring expansion or
full provenance retain their prior selectors. The writer changes disclosure and
security immediately and commits Page effects, receipt, and [exact candidate
addresses](../candidate-visibility-publication.ts) with the origin. Only an actual
visibility transition emits repair. Address events omit copied payload and sort keys.

[Delivery](../links.ts) arms the holder and inverse ranges. A Global visibility cut
first reconciles the exact Global memberships and counts. A local-only cut skips
that step. Both freeze one bounded page at a time through the captured key. Withdrawal
removes the candidate's sparse memberships, including suppressions and pins changed
while hidden. A deleted source can authorize only scoped absences. A matching pin
requires no extra copy of a restored Global edge. Restore rechecks the latest retained
selection, defaults and rejections, obtains current public evidence, and reauthorizes
each positive delivery. Later edits own later versions. A restart probes both directions
and sends only missing deliveries. Settlement releases the holds and clears the input.

A first bulk retraction with adoption history uses the Global absence path even for a
local-only selection. A [newer native decision](../read-relation-repair-candidates.sql)
can supersede an interrupted restore. Earlier adoptions can omit a retracted candidate
only with the first retraction's exact revision, transaction, source position and
pending withdrawal. Other candidates continue independently. Temporary deletion
retains ordinary adoption's parked-page rules. Only irreversible minimization proves
physical purge. Missing proof cannot authorize a positive delivery.

See [costs](../../../../../docs/development/performance/launch-costs.md#withdrawing-a-global-credit),
[defaults and retirement](../../../test/semantic/context-default-current-reading.test.ts)
and [interrupted local and Global delivery](../../../test/semantic/local-credit-withdrawal.test.ts).

### Credit delivery cost

For D keys including filters and E edits (local) or registrations (Global), each
plan takes B = max(1, min(64, floor(64/D))) Contexts. P = ceil(E/B) pages require
P+1 seeks. With H pages each for arming and settlement, allow 2P + 2H + 6 steps
before sparse scans, redirects and retries. [Qualifier limits](../../../../../packages/definitions/src/validate.ts)
allow a base key, up to 16 filter values and at most one extra character key.

Probe both directions before and after each application. Local pages touch at
most 2BD memberships per pass. Global reconciliation also touches 2D at the start
and on each page. For two keys, a full frozen plan takes 2,271 JSON bytes and
an interrupted page can repeat 132 probes per pass. Charge renewed source checks,
physical tombstones, custody and terminal minimization. Expansion and full
provenance can still require an inline walk.

## Relation properties

Read [direction and multiplicity](../../../../../packages/definitions/docs/relations.md#choose-direction-and-multiplicity)
from the statement’s release. An item can be a reference without a `relation` descriptor.
Even with one, `inverse: "none"` supplies no inverse label. Where an inverse exists, store
the assertion once on the original holder. The target’s inbound projection can be rebuilt
from that statement. Correct the holder even when the reader started at the target.

[Link projection](../link-changes.ts) reads each declared filter qualifier on that same
assertion. A page can request one Subject value across those qualifiers. For example, a
role on one credit cannot qualify another credit to the same person.

An inverse page orders by the statement’s `schema:position`, the holder’s earliest
`schema:datePublished` or its default label, according to the released `order`.
Missing values sort last. Break ties by holder ID and statement ID. Properties without
an order keep holder-ID order.

[Position keys](../link-keys.ts) use C collation. A nonzero decimal takes 13 bytes
plus its significant digits. Zero takes two bytes and missing sorts last in one.
The exponent precedes the digits. The terminator keeps a shorter prefix first
for positive values and last for negative values, even when four month and day
digits follow a year. Count both keys on a positioned mirror change.

For `acyclic: true`, evaluate the effective selections in one release and Context. For the
released `follows` relation, normalize inverse `wdt:P156` reads into the canonical `wdt:P155`
direction. Apply local replacements, suppressions and rejections to inherited Global selections.
The vertices are canonical Subject identities. Preserve original endpoints, candidates,
references and history when checking for self-loops and cycles.

### Follows admission

[Native selection](../selected-follows-adoption-reservation.ts) checks `wdt:P155` in the same
serializable command as adoption, a community reacceptance, or a moderation or contribution
restore. Test the resulting public selection of that original slot. A withdrawn replacement
cannot displace the live selection. An unresolved target creates no routed edge. A fresh
original has no incoming edge and can link only to already validated targets.

For an edge from A to B, [walk](../selected-follows-walk.ts) forward from B to look for A.
Resolve each endpoint through the current published identity map. Seek the outgoing slots of
its original members in both native stores, skipping all history of the previous slot. The first
Context override on any path must be registered at a slot on the Global-reachable prefix,
including slots with no selected Global edge. Visit those Contexts from the start using each
Context's immutable defaults, local replacements, suppressions and inherited rejections.
Temporary withdrawal of a Context keeps its restoration subject to the same invariant.
A proven cycle returns a conflict. Missing owners, unsettled identities and lost reservations
leave the current selection unchanged.

[Identity admission](../selected-follows-identity-admission.ts) applies the publication
transform to the affected original directories and checks for a return path to each changed
destination before binding and again on job admission. The job holds the changed endpoints and
up to 40 total original and canonical ids for early overlap checks. Every edge addition checks
the endpoints and the forward path for active holds. A new path reaching a changed group must
encounter one of its held endpoints. Publication or terminal cancellation settles the hold.
Mechanical Account reversal retains its required privacy completion path.

### Follows cost and retry

One command examines up to 32 traversal steps. A step seeks one outgoing slot or skips
up to 256 aliases with no such slot. The first extra key proves continuation. Each slot resolves
at most 32 selected entries. One registration page consumes up to four Contexts plus lookahead.
The work covers reachable vertices, their original directories, slots and registered Contexts,
with indexed seeks per key. Each Context and root visits a vertex once, regardless of the
number of paths to it. Two incoming prefix seeks of up to four rows each per identity input
supply early hold hints only. No write depends on the catalogue-wide witness inventory.

Every page reads the versions of the terminals it reaches. An edge addition advances the
source original and its current terminal in the same transaction. This includes aliases that
an earlier page skipped because they had no routed slot. Two opposing selections read each
other's source before advancing their own. Serializable isolation forces one writer to retry.

On overflow the command rolls back before [saving progress](../selected-follows-checkpoint.ts)
and returns retryable `503 transaction_retry_exhausted`. The original command deadline covers
checkout, progress writes and cleanup. Repeat the same command, head and key. Every retry checks
current authority, receipt and eligibility. The checkpoint stores only native keys and cursors.
It never publishes, retains a command receipt, or grants access. Pinning checks the observed
vertex versions. A competing change invalidates the intersecting proof in its own transaction.
Final use claims the exact proof step atomically.
A changed release, physical ownership generation or expired ten-minute lease restarts discovery.
One partial proof may pin a vertex. A fixed proof order resolves contention between overlapping
large walks. Each checkpoint drains up to 256 keys from an expired proof. Completed or expired
proofs cannot authorize a future write.

The [mounted witness](../../../test/semantic/selected-follows-adoption-reservation.witness.ts)
pauses competing ordinary writers to exercise the atomic boundary. Its independent
[diagnostic reader](../selected-follows-observation.ts) compares the whole small fixture and
both projected directions. Only that diagnostic requires complete topology and at most sixteen
slots. The [Book case](../../../test/semantic/selected-follows-scale.test.ts) crosses the old
inventory bound, interrupts an affected traversal, changes its prefix and repeats the same key.

## Candidate slots

Use [`isRelationProperty`](../core/item-projection.ts) with the write release. It recognizes
the [relation groups](../../../../../packages/definitions/src/portable.ts) and the
[three classifications selected by target](../../../../../packages/definitions/docs/relations.md#ordering-filters-and-repeated-roles).
Those classifications require an item property targeting only `skos:Concept`. Occupation also
requires the Person property declaration. Use `statementRelationSlot` for the selection key and
`MAX_SLOT_SELECTION` for its limit of 32 compact or adopted entries. An editor without a
release defers slot counting until it has the property definitions.

The [candidate and adoption routes](../http/subjects.ts) must address the same slot as
the statement writer. Keep `relationSlotForApi` and `relationSlotForStatement` aligned.

| Input | Selection address on the original Subject |
| --- | --- |
| Book edition or single-work anime release (`schema:exampleOfWork`) | Property alone. Every proposed parent competes under the same Context head. |
| Application release parent (`rezics:releaseOfSoftware`) | Property alone. A correction replaces the previously selected parent on that release. |
| Other relation with a known target | Property and target, plus the declared `relation.slotKey` qualifier value. A missing declared key uses the empty value. |
| Relation with `somevalue` and an absolute `schema:sameAs` IRI | Property and external IRI. Resolving the target creates a new candidate in the target’s slot and leaves the unresolved candidate in place. |
| Other `somevalue`, `novalue` or a descriptive field | Property alone. All game platforms for a release share one selection. |

The holder Type comes from the original Subject in the native transaction. Pass it to
`statementRelationSlot` and `relationHasTargetSlot` in clients. Before retaining any earlier pre-release
data, inventory the current selections of `schema:exampleOfWork` on non-game holders by original
Subject and Context. Review competing targets against their exact candidate histories and rebuild the
pre-release data from reviewed choices. Do not choose a target by read order or carry old target heads forward.

Keep projection and selection separate. `isProjectedRelation` keeps an application release in
the graph and the application's incoming history. `relationHasTargetSlot` tells an editor whether
to include a target when reading or replacing a selection. For a game compilation, each
`schema:exampleOfWork` target keeps its own slot. See the
[release correction case](../../../test/semantic/software-release.test.ts).

On a Book, a different genre Concept gets a different slot. A new citation for the same genre
can yield a different candidate in the same slot. On an expanded slot, the [reader](../slots.ts)
looks up the [verdict by candidate](../slots-read-acceptance.sql) and the
[selection by slot](../slots-read-adoption.sql), both on the original Subject in the requested
Context. Compare the [classification cases](../../../test/semantic/classification-slots.test.ts)
and [independent Context decisions](../../../test/semantic/decisions.test.ts).

The cap of 512 descriptive facts per Subject covers labels, descriptions, aliases and statements
for which `isRelationProperty` returns false, including platforms and Concept-to-Scheme membership. A Work
can have hundreds of independently selected genre and keyword associations outside that count.
The command limit remains 512 facts, so submit a large cast across commands.

Book/Game `rezics:stylisticallyComparableTo` uses these same rules and citation policy, with
`rezics:comparedWork` inverse metadata. Comparisons and Concept classifications are independent.
Shared typed filters preserve unknown evidence under NOT/OR and disclosure reduction; neither
inverse previews nor names establish equality or complete coverage. Identity merges retain provenance.

The current 18-facet VideoGame Work profile retains series and comparison alongside distribution;
historical releases retain their original 16-facet data and exact bytes.

Relation slots project to `semantic.outbound_link` in the holder's partition and to
`semantic.inbound_link` in the target's partition. Unresolved values have an outbound row.
Global supplies the base layer. A community Context supplies additions, replacements and
suppressions. The relay projects these changes in both directions and can apply multiple Contexts
in one bounded receiver batch. Forward and inverse pages and subject previews use the ordered
merge. Subject previews select each projected statement once, even when a slot selects several
values. Resolution diagnostics retain a separate bounded 12-row Global preview for omitted slots.
Stored Global counters support internal queries. Public relation counts require complete current
proof under the [aggregate disclosure contract](../aggregate-disclosure.md).

A non-Global Subject preview with multiple relation properties checks receiver coverage for
every property before reading the holder. In the authorized holder snapshot,
`read-subject-property-sources.sql` seeks the Global and selected Context ranges plus the current
reader's private disclosure keys. A moderator's private probe covers the whole holder. An absent
property skips that preview's ordered merge and private page. Every positive property still uses
the current statements, audience, source checks and resolution diagnostics. No negative survives
this snapshot. Scalar selections and the Global visitor path are independent.
[Mounted Context and private assertion checks](../../../test/community/character-context-http.test.ts)
also hold one reader open during a local adoption.

A source relation is mapped to a release property only after its direction has been checked against the source's documentation and at least one known record. A source relation that no existing standard term expresses gets a `rezics:` term with its own inverse, labels and group; it is never dropped because no Wikidata property matches, and it is never mapped to a looser term that changes its meaning.

An importer turns a source's subject-to-subject relations into these statements on the native subjects; it never keeps them as descriptive records about the source, which no relation read would see.

## Credits and appearances

A credit is a statement on the work whose property names the job and whose value is a person or organization. Its qualifiers record the name as credited, the credit order, the detailed role concept and, for performers, the character portrayed. An appearance is a `schema:character` statement on the work, qualified by its role concept (main, supporting, cameo), the credited name and its spoiler level. Character-to-character relations (family, rivals, alter egos) are ordinary relations between character subjects and follow the rules above.

Spoiler level is a qualifier on the statement, not a property of the character: the same character can be a spoiler in one work and not in another.

Detailed roles are concepts in a role scheme, so every staff position and cast role a source uses has a place; a credit is never dropped or flattened because a closed role list lacks it. Credits are read through the same inverse and forward reads as every other relation, so a credit list and a relation list can never disagree about roles.

The relation properties a subject can take, with their labels and admitted qualifiers, are read from the active release for the subject's type. Every editor builds its choices from that read; none keeps its own list.

## Inverse reads

An indexed inverse read finds holders pointing at a Subject. Order by the declared key (credit order,
series position, date or name). Count only a complete disclosed set. Never load unrelated holder facts.

`GET /v1/subjects/:id/links` without `property` keeps its cross-property listing and shape. Property
pages accept one Subject `filter` across declared qualifiers, a `type` CURIE including released subtypes,
`limit` 1–100 (default 20) and an opaque `cursor` bound to anchor, property, filter, type and ordered
language ranges. Include each holder's shared summary with original-language fallback. Copy its
`type` and `label`. Preserve `includeLabels=false`. Labelled forward and property-filtered inverse
windows retain the exact disclosed assertion, authorized summaries and reference-only item citation
labels regardless of qualifiers.

Prepare one `subject:read` per link, relation or graph summary set under permit. Check visibility,
grants, eligibility, freshness and cursor on each selection. Batch ≤200 routed IDs when authorized,
else check singly. [Credit tests](../../../test/community/character-credit-http.test.ts)

Public [Overviews](../../presentation/README.md) probe the [first key](../global-empty-inverse-peers.sql)
of released unfiltered first-page properties at any limit. Exclude types, qualifiers and release cards.
Prove physical absence in Global and selected Context, even suppressed keys. Reject
[pending ranges](../../../test/community/character-context-http.test.ts) at either cut. Bind Subject home,
epoch, position and freshness. Drop proofs after source waits. Private or unproved ranges keep all checks.

After selection, public peer sets check scanned holders and current assertions together. Release
before waiting and renew authorization. With verified live [bases](../definitions-read-bodies.sql),
check redirects there too. [Terminal holders](../current-relations-read.sql) skip only that probe.
Cold or composed definitions and import fences run after release. Summary authorizes separately.

Every module embedding a chosen subject label uses `languageRanges` and `chooseLabel` from `language.ts`, including inverse and forward pages, previews and `readSubjectSummaries`. Reads returning all labels retain that shape. The label choice rule is:

1. Parse the whole `Accept-Language` list in descending q order, preserving header order for ties. Ignore malformed entries, q=0 and `*`; put a valid explicit `language` query tag first and keep at most 16 ranges, including that override.
2. For each range in order, match case-insensitively: exact tag, then truncate one subtag at a time (removing a trailing extension singleton too). If none matches, maximize it with `Intl.Locale` and try that likely-script form with the same truncation. Thus `zh-CN` can find `zh-Hans` and `zh-TW` can find `zh-Hant`.
3. After every reader range, try the subject's original language (`schema:inLanguage`) with the same lookup, then English, then the first label in language-tag order. Return null if there are no labels. Preserve the chosen label's actual stored language tag.

Reads of the latest label for each language use `semantic.current_label_fact`. Its active term head identifies the current slot and its support transaction. The fact lookup seeks that slot from the first current sequence before selecting the newest asserted label. Replacing a language can create another immutable slot without expanding subsequent current-label reads.

The index source, catalogue term reader, credit names and descriptive publication window use
`semantic.read_current_subject_terms` for one routed Subject. Each active head seeks its first
current sequence in the fact primary key and reads the matching slot group. The head supplies
the support transaction. A head with no remaining assertion cannot borrow a neighboring slot.
The descriptive window selects its ordered fact keys once and retrieves their metadata by the
same primary keys in that statement's snapshot.

The original language is read alongside labels in the same batched statement, with one additional indexed fact range per subject. For multivalued original languages, use the first live preferred statement, then the first live normal statement in slot order. Expanded slots use the current Global adoption. Retracted, deprecated and hidden statements are excluded.

The projection stores a base row with the nil UUID and a row per distinct value across all declared filter qualifiers. A two-role statement appears once in each role page and once unfiltered. Every row carries the holder type and its order key. Name keys use English then the first language tag (without reader or original-language preferences), NFKC case folding and a 256-character cap. Position keys use a fixed-width decimal encoding, preserving large integer ordinals; dates normalize signed years and date parts. The holder computes these keys with its write release. Global adoption of a publication date and identity writes through `updateSubjectIdentity` enqueue paged outbound-link re-emission when holder keys change. Changing a property's declared order or filter list in a release requires a projection rebuild; adding a second qualifier does not backfill existing rows.

Rows and internal `inbound_link_count` counters change in one partition-fenced transaction through
replay, removal and merge moves. Public counts require [complete current proof](../aggregate-disclosure.md).
The [bounded relation window](relation-visits.md#context-relation-page) can return a short or empty page
with an encrypted continuation after the last consumed key. Continue until `next` is null. A sort-key
change at a compacted anchor may require a fresh visit. Preserve the reader and selection across pages.
A detail preview can omit a role whose first disclosed entry lies beyond the scan. An exact role address
still opens its dedicated stream. No preview, freshness bit or sparse window establishes absence.

The released Character lookup uses `GET /v1/subjects/:id/links` with property `wdt:P161` for cast
or `wdt:P725` for voice actors, the Character filter and the `wdt:P453` qualifier. Admission requires
the active release to declare that property as a credit relation with `wdt:P453` as both slot key
and qualifier targeting Character. The performer remains the main value. The reader accepts at most 20 output rows and examines at most 20 ordered keys, including suppressed and otherwise ineligible candidates; a partial continuation begins after the last examined key. Same-Character degree and history growth stay within the existing index bounds.

Character visits may compose two windows of at most 20 assertions and 256 related-reference summaries, subject to tighter installed limits. Direct native Subject reads opt into includeDocuments=true; aggregate pages keep their dependent document plan. Content owns the shared public document schema, types, mapper and HTTP disclosure and erasure. A preview body must match its exact document, Subject, candidate, digest and language, be available and validated, or remain unreadable. Semantic adds no second document hydration or mapper.

`GET /v1/subjects/:id/relations?property=P` reads the holder's forward projection. It accepts the same `filter`, `type`, `limit` (1–100, default 25) and opaque `cursor` parameters. Use the declared property order, the current selected Context view and authorized target summaries.
Unresolved values follow resolved targets in declared key, external IRI and statement order. They carry
a null summary. Omit targets without a visible summary. The same candidate, continuation, disclosure,
freshness and deadline rules apply as for `/links`.

Both projections are maintained by the links relay and can be rebuilt from forward statements. Holder and target type changes page through all present relations in each direction. Label and [disclosed publication date changes](links.md#date-order-and-membership) select only their own order kind. Position-only rows keep their ordinals. Each relay step handles a bounded page; no request performs the full re-emission. Merges page both projections. A merge redirects reads from the source to the survivor without rewriting the source's statements; a later statement on the survivor creates another slot until an editor folds the statements. Revision history already pages revisions, bulk candidate reads probe candidates by slot, moderation reads one slot at a time and pages visibility projection work, and search source reads exclude relation facts from descriptive enumeration.

A relation ordered by position supports a direct start on both `/relations` and `/links`. Set `position` to a decimal
ordinal, or `~` for the group without a numeric position. To start at one occurrence among ties, include both
`positionSubject` (the related Subject) and `positionStatement`. This key only chooses a range. The normal current
Context, statement and summary disclosure checks still apply. Callers must match the returned assertion before
using its neighbours. A missing key can start at the next disclosed row.
On `/relations`, `direction=before` reads strictly earlier keys in descending order. It takes at most one scan
window plus a sentinel from each public layer, merges matching keys in Context priority order and spends scan slots on
suppressions. Continue with the cursor and the same direction, omitting the start key. An empty page can have a continuation.

A hub (a long-running franchise, a prolific voice actor, a genre concept) has an unbounded number of relations, so every view over them is paged and no read enumerates them all. Credits that belong to one episode or one release are stated on that episode or release subject, not on the work.

## Custom relation types

People and communities can add relation types without code. A custom relation type is a property in a definition release and carries everything a bundled relation property carries: localized labels for both directions, inverse or symmetry, acyclicity, group, admitted subject types on both sides, cardinality, admitted qualifiers (ordinal, episode or chapter range, spoiler level, free note), and optional mappings to standard terms (`owl:equivalentProperty`, `skos:exactMatch`, `skos:closeMatch`) used for export. A relation type with no stated meaning, domain and range (a bare "related to") is not admitted.

A custom relation type follows the same lifecycle as any term:

- It is proposed by a person or a Realm and becomes usable when its definition release is reviewed and activated; the editor that proposes it is a form over the release format, not a separate store.
- It has one meaning for its lifetime. A changed meaning is a new term; the old one is deprecated with a pointer.
- Statements that use it are proposed, accepted and adopted in a Context like any other statement, keep their evidence and history, and can be moderated.
- It is visible where its Context is selected. A Realm's relation type shows on that Realm's pages and on the global page only after Global adopts the term and the statements.
- It is queryable in search filters and inverse reads exactly like a bundled property.
- A graph view over it is a bounded neighbourhood read: an anchor, a depth of at most two, an explicit set of properties and a page size. Unanchored closure (all ancestors, all connected works) is not a read.
- A layout or grouping a person arranges for a graph view is view state; it never changes the facts.

The number of custom relation types is limited per Context; statements that use one are stored, paged and counted exactly like statements that use a bundled relation property.

### Term extensions

A Context's custom relation types are one term extension: an immutable body addressed by its digest (`@rezics/definitions/extension`, format `https://rezics.com/definitions/extension/1`) that holds only item properties and refers to the Global release for types and qualifiers. `POST /v1/contexts/:id/definitions/extensions` publishes a body once (`definitions:publish` on that Context), `POST /v1/contexts/:id/definitions/extensions/:digest:activate` makes it the Context's head with an expected-head check (`definitions:activate` on that Context), and `GET /v1/contexts/:id/definitions` returns the active extension, or a null extension at head 0. The routes accept Global's id as well: Global has its own extension. Publication and activation emit the `definitions.published` and `definitions.activated` events with the Context as their subject.

- A term's CURIE is `c<context id as 32 hex>:<localName>` and its IRI is `https://rezics.com/contexts/<context id>/terms/<localName>`. A term is never reused for another meaning, and an inverse name counts as a used name.
- A term carries a `description` (at least `en`), `labels`, `domain` (holder types of the Global release), `targets`, `multivalued` and a `relation` with a group from `order`, `derivation`, `world`, `membership` or `association`, exactly one of `inverse` (a CURIE in the Context's namespace, or `none`) and `symmetric`, `inverseLabels` when there is an inverse, and optional `acyclic` and `order`. Its qualifiers are Global release properties for position, the part or range, spoiler level and note. Optional `mappings` are `{ predicate, iri }` pairs with `owl:equivalentProperty`, `skos:exactMatch` or `skos:closeMatch` and an absolute IRI. A term without a meaning, domain or target is refused with the field named in the error pointer.
- A later extension of the same Context may add terms, change labels and deprecate a term with `deprecated.replacedBy`. It may not drop a term or change a term's description, domain, targets, multiplicity, group, acyclicity or direction, nor lift a deprecation; activation refuses it with the field named. At most 64 terms, deprecated ones included.
- Global's extension follows the same rules, and a term of another Context may appear in it only as a copy of that Context's active term (same CURIE and body). Until then Global does not know the property, and refuses to accept its candidates.
- The release a Context sees is the Global release plus Global's extension plus the Context's own, composed into one release by `applyExtension` and addressed by its own digest (`semantic.release_composite` maps it back to its parent and extension). Candidates and the link relay keep the composed digest; a subject's own revisions keep the published release, so reading a subject in another Context never picks up this Context's terms. Proposals, acceptance, adoption, relation and link pages, previews and counts, and the subject read resolve through it. Bulk writes, merges, search source reads and summaries use the published release or resolve a stored digest.
- The process caches at most 16 published release bodies, 64 extension bodies and 16 compositions. Eviction
  removes cache ownership. Callers retain digest verification on the frozen body and the published base in the
  selected layer. A stored composite read follows the native parent chain and current extension eligibility.
  Writers reuse a committed composite row in their store or register it in the extension home before persisting
  the digest elsewhere. Subject revisions, including creation, retain the base. Facts retain their selected release.
  Global Subject Detail uses the validated effective release from its native snapshot, including when no write has
  registered the composite.
- The graph read is the relation and link pages: there is no separate graph endpoint.
