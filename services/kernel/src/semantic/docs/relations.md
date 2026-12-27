# Relations

[Kernel Semantic](../README.md)

[Current visits](relation-visits.md) applies the read budget. For list filtering see [relation facets](../relation-facets-design.md) and [rebuilds](../relation-facet-rebuilds-design.md).

The mounted `subject.propose` operation advertises its existing fixed Global Context parent through the ordinary
viewer-action catalogue. It still creates a revision through parent creation authorization; no resource/action
formula changes. The generic `semantic.subject` viewer-action resolver uses the same exact native visible-Subject
points as released Type resolvers, including custom released Types. Hidden or missing participants return native
unreadability. The private relationship editor batches that disclosure with Context operations and independently
reads candidate decisions and slot selection; proposal availability never grants decision or adoption authority.

A relation is a statement whose property is an item property and whose value is another subject. Subject-to-subject relations, credits and character appearances all use this one shape; none has a table, endpoint or read path of its own.

Generic relation, reference and history exhaustion uses authored native fixtures and the actual returned candidate, acceptance and adoption heads. Incoming-link freshness is the links worker catch-up flag. Referenced labels are the per-partition summary batches. Independent public readback follows Global adoption. The existing franchise journey owns imported cross-media navigation.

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

Every item property in a definition release declares how it reads in both directions:

- `inverse`: the property that states the same fact from the value's side, or `symmetric: true` when the fact reads the same from both sides (`same setting`, `alternative version`). A property with neither is shown only on the subject that holds the statement, and the release says so with `inverse: none`.
- `labels` and `inverseLabels`: localized names for each direction ("Sequel" and "Prequel", "Adapted from" and "Adaptations"). A label never has to be inferred by reversing a sentence.
- `group`: the display group a relation belongs to: `order` (prequel, sequel, parent story, side story), `derivation` (adaptation, based on, spin-off, translation, edition), `world` (same setting, alternative setting, alternative version), `membership` (series, part of, collection) or `association` (other Relations view entries); `credit` for staff and cast in Credits and Works, `appearance` for characters in Characters and Appearances, and `classification` for concept-valued facts such as genre, tags, platform, gender and form.
- `targets`: the admitted value types, as for every item property.
- `order`: `position` (the statement's `schema:position`), `date` (the holder's earliest `schema:datePublished`) or `name` (its default label). Missing values sort last; ties use holder id and statement id. Properties without an order retain holder-id order.
- `filter`: one admitted item qualifier whose values select inverse pages, for example a credit role.
- `acyclic: true` declares that the relation's effective selected graph must be acyclic.

[Position keys](../link-keys.ts) use C collation. A nonzero decimal takes 13 bytes
plus its significant digits. Zero takes two bytes and missing sorts last in one.
The exponent precedes the digits. The terminator keeps a shorter prefix first
for positive values and last for negative values, even when four month and day
digits follow a year. Count both keys on a positioned mirror change.

For the released `follows` relation, normalize inverse `wdt:P156` reads into the canonical `wdt:P155` direction.
Evaluate the graph for one release and Context after applying local replacements and suppressions to inherited
Global selections. Its vertices are canonical Subject identities. Preserve original endpoints, candidates,
references and history when checking for self-loops and cycles.

`checkRelationClosingEdge` and `checkRelationIdentityQuotient` compute bounded witnesses from supplied effective
selections. Native enforcement still requires one atomic boundary for the affected selection, overlay and identity
owners. Native acceptance must cover sequential and concurrent closing edges, inherited edges with local overrides,
and cycles or self-loops introduced by identity merges.

The [explicit native witness](../../../test/semantic/selected-follows-native.witness.ts) captures those cases through
mounted selection and identity operations. It retains the operation outcomes, original candidate references, and
independent forward and inverse reads over the three Subjects. In a provisioned Kernel test environment, run
`bun test ./test/semantic/selected-follows-native.witness.ts` from `services/kernel`. Run it explicitly while the
atomic boundary is pending so its unresolved outcomes stay visible without failing unrelated routine checks.

The witness discovers original Follows slots before resolving their selected statements and the current canonical
map. It checks the native graph and compares known statements against both projected directions. This snapshot
observation requires all 4,096 active owners on one node and exhausts the indexed native slot keys with a
sixteen-slot cap. Missing or moved owners, overflow and unsettled identities remain indeterminate. The addressed
slot reader by itself has partial graph and owner coverage. An observed graph describes the specified Context and
current release in that snapshot. A later mutation still needs an atomic reservation.

The explicit reservation witness enables the staged guard on its isolated pool. Authorized adoption,
Context reaccept at the current rejected head, creation with compact Follows, and candidate restoration lock
native topology and read the slot and Context predicates before writing. The same transaction checks the
resulting graph before committing. A Global write includes Contexts registered on other Follows slots, up to
eight distinct Contexts. Authored creation pins the Global layer. Imported creation pins its installed base
release and checks selection under the current Global layer. Moderation and contribution restoration check
scopes where the exact restored statement becomes effective. The staged identity admission check uses the
native mapping transform and the affected components of the current selected graph in each Context. It
checks a Subject receipt before claiming binding custody and again before reserving the identity home.
The synchronous Subject store uses the same check for a released binding or a fresh same-home admission.
Successful admission retains the current and proposed weak graph components, their selected original endpoints,
and the exact input identities on that immutable native job. An original split off during a required reversal
remains held until the overlapping job settles, even after it becomes its own terminal.
Staged Account verification checks the current graph release while retaining the original Accounts receipt
and its historical release. A proven new cycle before the binding claim is a typed verification refusal.
An overlapping hold, incomplete graph, or cycle found after the binding claim remains retryable.
Mechanical Account reversal retains its existing privacy-completion path.
Staged selection writes check the original and canonical endpoints of the slot they can add against
intersecting holds. A hold applies through preparing, pending and cancelling, and leaves the active index
only at native publication or terminal cancellation. A live hold pins the Global base definition digest.
Global and Context extensions preserve the base Follows property and add only new term keys. The witness
refuses an endpoint merge that closes a two-edge path, checks for absent custody, and retries the same request after removing one edge. After
admission it checks that restoring the edge waits on the hold, then conflicts with the published quotient.

A fact is stored once, on the side the release names as canonical. The other side is a read of the inverse, never a second statement, so the two directions cannot disagree. The inverse is served from inbound-edge rows in the target's partition, maintained from the forward statement and rebuildable from it.

The released Concept-valued `schema:genre`, `schema:keywords` and Person `wdt:P106` properties use target slots. Each Concept has its own bounded candidate selection, so a Work can have hundreds of independently reviewed labels. Classifications such as platform and Concept-to-Scheme membership retain their descriptive property slots.

The per-subject cap of 512 applies to descriptive facts, including labels, descriptions, aliases, classifications and every other non-relation statement. A statement is a relation when its property in the release used to write it declares a group of `order`, `derivation`, `world`, `membership`, `association`, `credit` or `appearance`, or is one of the Concept-targeted classifications above. Relation statements do not count toward that cap. The per-command limit remains 512 facts, so large casts are written across commands.

Relations retain ordinary candidates, Context acceptance/adoption, revisions, disputes, references and history.
Slots use `(subject, property, target)` plus an optional `relation.slotKey` item qualifier
(`wdt:P161` and `wdt:P725` use `wdt:P453` for actor–character pairs). An absent key is empty. Unresolved `somevalue`
uses its `schema:sameAs` IRI slot, otherwise the property slot, as does `novalue`. Resolution
proposes a new target-slot candidate without moving the unresolved one.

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

Rows and `inbound_link_count` counters change in one partition-fenced transaction, including replay, removal and merge moves. Property and qualifier counts are exact. A type-filtered count samples the first 1,000 rows in the selected property/filter range; it is exact when that range has at most 1,000 rows and otherwise is an "at least" count. This bounded count sample is separate from the page scan. The page scan examines at most `4 × limit + 1` rows under a type filter and can return an empty or short page with a continuation. A continuation advances past examined rows, never past an unexamined match. Freshness waits, authorization and deadline failures follow the existing subject-link read.

The released Character lookup uses `GET /v1/subjects/:id/links` with property `wdt:P161` for cast
or `wdt:P725` for voice actors, the Character filter and the `wdt:P453` qualifier. Admission requires
the active release to declare that property as a credit relation with `wdt:P453` as both slot key
and qualifier targeting Character. The performer remains the main value. The reader accepts at most 20 output rows and examines at most 20 ordered keys, including suppressed and otherwise ineligible candidates; a partial continuation begins after the last examined key. Ordinary inverse behavior is unchanged, and same-Character degree/history growth stays within the existing index bounds.

Character visits may compose two windows of at most 20 assertions and 256 related-reference summaries, subject to tighter installed limits. Direct native Subject reads opt into includeDocuments=true; aggregate pages keep their dependent document plan. Content owns the shared public document schema, types, mapper and HTTP disclosure and erasure. A preview body must match its exact document, Subject, candidate, digest and language, be available and validated, or remain unreadable. Semantic adds no second document hydration or mapper.

`GET /v1/subjects/:id/relations?property=P` reads the holder's forward projection. It accepts the same `filter`, `type`, `limit` (1–100, default 25) and opaque `cursor` parameters. The page is ordered by the property's declared key, includes each selected slot's Context view and the target's shared subject summary, and returns an exact or at-least count. Its type-filtered scan examines at most `4 × limit + 1` rows; the separate type-count sample is capped at 1,000 rows. Unresolved values follow resolved targets and sort by their declared key, then external IRI and statement id. Targets without a visible summary are omitted without changing counts; external values carry a null summary. Freshness, authorization and deadline handling match `/links`.

Both projections are maintained by the links relay and can be rebuilt from forward statements. Holder type, default label or date changes page through that holder's outbound links and re-emit their inbound rows. A target type, default label or date change pages through its inbound rows and re-emits the holders' outbound rows. Each relay step handles a bounded page; no request performs the full re-emission. Merges page both projections. A merge redirects reads from the source to the survivor without rewriting the source's statements; a later statement on the survivor creates another slot until an editor folds the statements. Revision history already pages revisions, bulk candidate reads probe candidates by slot, moderation reads one slot at a time and pages visibility projection work, and search source reads exclude relation facts from descriptive enumeration.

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
