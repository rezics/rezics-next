# Publish cross-media relations and Person identities

Selected edges connect existing native Subjects. Use [the endpoint classifier](../src/dev-fixtures/seed/cross-media-current-identity.ts)
for non-Person identities and [the Person observer](../src/dev-fixtures/showcase/showcase-person-identity.ts)
for creators. Preserve the original bindings and proposal endpoints through redirects.
Names can help select examples. They cannot establish that two records identify the same Subject.

## Cross-media work graph

[Selection and delivery](../src/dev-fixtures/seed/cross-media-seed.ts) retain exact row direction,
qualifiers, revision and citation. Require the expected native type and a `normal` or `preferred`
identifier value on each endpoint. A canonical Work redirect is usable only while those values
remain current. Use the canonical Subject for navigation. Check the current facts fences at both
ends before review and again before the final public read. A missing grant and an actual fence
are distinct failures.

| Endpoint                     | Current evidence                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------- |
| Bangumi Work                 | Exact `wdt:P5732`. BookSeries and Organization instead require the original tuple and bound Subject ID. |
| Bangumi Character or Episode | Original Subject with `wdt:P6296` or the exact episode `schema:url` respectively                        |
| VNDB Work                    | Its own `wdt:P3180=vN` on `wd:Q689445`                                                                  |
| VNDB Release                 | Original Subject with `wdt:P3180=rN` on `wd:Q20631656`                                                  |

[Typed VNDB relations](../src/dev-fixtures/showcase/vndb/showcase-vndb-relations.ts) map `side`
from `id` to `vid` and `par` from `vid` to `id` using `wdt:P144`. Coalesce reciprocal rows into a
single directed assertion retaining both citations. Visit both directions when needed to gather the
evidence. Never infer missing reverse links or adaptation from similarity. Unsupported codes,
overflow and unselected endpoints remain explicit gaps.

[Reviewed work links](../src/dev-fixtures/showcase/showcase-work-links.ts) can propose
`rezics:crossMediaCounterpart` for a cited VNDB website link to a separately bound Bangumi record.
Both identities must be independently adopted and current. Keep the URL. Never assert a Bangumi
identifier on the VNDB Work. Bangumi relation code 1 is a neutral counterpart. Preserve the mapped
direction for sequel and side-story rows.

## Check a finite franchise

[Franchise composition](../src/dev-fixtures/showcase/showcase-franchise.ts) consumes the current
`workRelations` result. The development sample expands roots 10380, 84148 and v2002 by four observed
keys (3154, 129807, 247445 and v17102). The persona's five collection roots stay unchanged.
There is no transitive work selection. Bangumi 84148 has series grain.
The v2002–3154 journey needs an independently reviewed handoff between the two identities.
A Bangumi infobox link alone cannot supply it.

Retain at most three families of 256 works, 32 links per owner and a 64 KiB website projection.
With W selected works and L links per owner, selected joins and candidates cost O(W × L).
Dictionary work follows selected keys. Each relation checks up to two fences per publication
phase. The selected graph caps edges at 8,192, 8 MiB overall and 1 MiB per edge.
[Franchise cases](../tests/showcase-franchise.test.ts) cover reordered and reciprocal rows,
unrelated growth, changed source and withheld endpoints. Check the [visitor journey](../../../docs/areas/imports.capabilities.md#vndb-facts-tags-and-relations)
separately.

## Reconcile an edge

- Send ordered pages of at most 32 under the [native request limits](writes.md#retry-a-page).
  For a previously owned candidate, a 200 receipt with the same semantic statement identity
  seals the new request and releases the extra reservation. The existing attachment and citation
  remain. Mismatches and duplicate 201 receipts fail.
- When receipts share a candidate, prefer the exact current native source and statement from the
  bounded validation page. Retain all request receipts. A changed source row, identity or endpoint read
  withholds the edge until supported by the current graph. A newly resolved endpoint alone cannot
  reconstruct an absent command.
- Reconcile complete selected snapshots separately for each provider. A VNDB relation snapshot
  carries up to 32 rows per owner and one ordered digest. Retire only managed counterpart candidates.
  Incomplete snapshots retire nothing additional. Replay sealed proposal and retraction operands
  through current endpoint and facts fences. [Record disappearance](writes.md#deletion) remains
  independent of graph refresh.

## Verify a reviewed Person merge

A Bangumi `person:N` requires `wdt:P6298=N`. VNDB `sN` requires `wdt:P3180=sN`.
Check `schema:Person` and require all non-deprecated identifier rows to agree on one exact value.
Withhold dependent credits on a missing, conflicting, unreadable or wrong-type binding.
Independent facts remain eligible.

The selected pair is Bangumi `person:1916` and VNDB `s224`. Use the
[fixed archives](../../../docs/development/local-stack.md#cross-media-dump-cache) and compare the
[CDJournal profile](https://artist.cdjournal.com/a/maeda-jun/842760) for birth date 1975-01-03,
Mie birthplace, legal name and Key affiliation. Keep the original records and UUIDs. Bangumi lists
`麻枝准` at `subject-persons (1851,1916)` positions 32/31/10/6/3/1. VNDB preferred alias 28069
is `前田 純` and credited alias 386 is `麻枝 准`. CLANNAD `vn_staff (v4,386)` carries scenario,
music and staff roles. Preserve the scenario note on the exact relationship.

1. After independent adoption of both identifiers, seal the `expectedIdentity` body and key for
   the original `bangumi_cross_media` and `vndb_cross_media` claims. Require `subject:merge`.
   Reopen resumes that exact intent even if an original now redirects.
2. A 202 admits the merge. Observe the same native operation, up to 120 polls by default with
   one-second gaps. If still pending, the development seed allows another 120 seconds including
   delays and in-flight reads. Require the returned survivor, redirect and revision to match the pair.
3. Read both original IDs anonymously up to ten times each. Each read must resolve to the same
   survivor with both identifiers. Retry visibility lag or the exact `semantic_not_ready` 503.
   Other read errors stop the attempt. Pending, unconfirmed and withheld results remain
   `imported-with-gaps`.
4. Reread the original bindings into `canonicalPersons` and check adopted Character fields and
   combined Angel Beats and CLANNAD credits separately. Preserve each statement's own Character,
   role, credited name, note and citations together. A completed merge never substitutes for
   [credit readback](../../../docs/areas/imports.capabilities.md#composed-person-and-character-acceptance).

[Merge replay](../tests/showcase-person-merge.test.ts) · [Original identifiers](../tests/showcase-person-identity.test.ts)
