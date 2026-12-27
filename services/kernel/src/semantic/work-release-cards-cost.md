# Work release comparison card cost

`readWorkReleaseCards` receives only the disclosed rows from one inverse `schema:exampleOfWork` page. The page is
limited to 20 memberships; a request with a larger page has an unavailable comparison aggregate. The existing link
page ceiling remains `20 × 128 KiB + 64 KiB`. Cold or dirty link projections also return an unavailable comparison;
the read path does not trigger repair.

Let `M` be the supplied membership rows (`M ≤ 20`), `D` the distinct disclosed release Subjects, `H` their distinct
home partitions, `A` the admitted fields from the 13-property allowlist, `S` the scalar field slots, `Q` the admitted
relation slots, `R` the selected relation candidate keys returned for those slots, and `T` the distinct item-valued
targets in the admitted statements. From actual disclosed keys, `S ≤ D × A`, each Global relation slot reads at most 33
rows to detect overflow, and `R ≤ 32 × Q`; the relation key batch count is `ceil(R / 500)`. Summary batches and
transactions are `ceil(T / 256)`. The producer reads only those page and field keys. It does not issue a full Subject
read per release, search the catalogue, or walk statement history.

The fixed allowlist covers platform, distribution format, language, release date/status, age, publisher, producer and developer. The
producer opens one local read transaction and routes its keyed field reads to `H` release homes; transaction controls
remain constant per producer invocation, with no transaction per field or release. Each scalar
`(release, property)` slot uses the native effective-selection resolver: compact access examines at most 33 fact-log
rows, and expanded selection admits at most 32 adopted candidates without reading display-only rejected candidates.
Context inheritance filters the current Global selection by Context rejections; Context defaults, suppression and
replacement retain their existing semantics. Each relation `(release, property)` uses the existing keyed
outbound-link projection. Global reads use the 33rd row as an overflow witness. A Context field
reads at most 97 keys per layer and retains at most 97 ordered winners, including suppressions.
For Mᵣ mutable relation slots, the [Context merge](docs/relation-visits.md#context-relation-page)
adds at most 97 × Mᵣ primary-key probes within those statements, with Mᵣ ≤ Q ≤ 20 × 13.
A 97th raw key or more than 32 selected candidates makes only that field unavailable. Even zero
admitted rows in an incomplete field cannot establish missing or withheld. Membership keeps its
own continuation independently of the card fields. For every supplied relation candidate, `currentRelationFacts` is called in batches of at
most 500 keys. Its existing limits remain 33 compact facts per slot, 32 expanded candidates per slot, provenance
batches of 256 keys and source-fence batches of 100 tuples. The inverse membership page itself continues to use the
public `currentRelationFacts` path and the private `currentRelationStatements` composition.

After the local snapshot closes, related item labels use the existing public summary reader in batches of at most 256
target IDs. It keeps related-target authorization and summary witness checks; hidden targets leave the field withheld
without a raw-ID fallback. This order releases local snapshots before summary Access preparation. Relation facts retain
their source-fence checks. Viewer action advice remains the current advice for the original work Subject and does not
change edit or publication authority.

The producer admits at most 32 statements per field, 64 qualifiers per statement, 32 references and 64 parts per
reference; each statement is at most 64 KiB UTF-8. An exceeded field budget marks that field unavailable. The complete
cards payload is limited to 2 MiB UTF-8; over-budget output makes the aggregate unavailable rather than truncating a
field or card. Scalar and current relation facts for one release are projected together once through Semantic's
canonical item resolver; field count and byte limits apply to the public statements it returns. The web reader checks
the membership page and cards against their separate ceilings.

The growth acceptance runs the composed native producer at 64, 512 and 4,096 unrelated Subjects while holding the
actual page keys fixed and adding obsolete selected-Subject history. It measures examined rows and keyed statements
from captured plans; unrelated population and obsolete history do not supply a query bound.

Deadline regression choice: stall the first selected scalar query through the native fixture pool, assert the explicit
request deadline retires its client and skips later fields and summaries, and retain a sufficient-budget Book-card
assertion; defer execution under the source-only attempt policy.

### Scalar source-fence addition

For `S` selected scalar statement rows, where `S ≤ 20 × 13 × 32 = 8,320`, exact provenance is read with
`candidateSources` in batches of at most 256 per edition-home partition. The query count is
`Σ ceil(Sₕ / 256)` across addressed edition homes, with at most 20 homes; existing partition bindings are reused.
Valid imported Source tuples are deduplicated
by `fencedIds` and read from their own tuple homes in batches of at most 100; for `Tₕ` distinct tuples in a source-home
partition, that adds `ceil(Tₕ / 100)` fence statements. Agent and authored facts do not add fence tuples. These reads
stay in the selected producer snapshot; no source-history enumeration or guessed subject-home fence lookup is added.
