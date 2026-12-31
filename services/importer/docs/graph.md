# Publish cross-media relations and reviewed identities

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
| VNDB Work                    | Its own `wdt:P3180=vN` on `schema:VideoGame`                                                                  |
| VNDB Release                 | Original Subject with `wdt:P3180=rN` on `wd:Q20631656`                                                  |

[Typed VNDB relations](../src/dev-fixtures/showcase/vndb/showcase-vndb-relations.ts) map `side`
from `id` to `vid` and `par` from `vid` to `id` using `wdt:P144`. Coalesce reciprocal rows into a
single directed assertion retaining both citations. Visit both directions when needed to gather the
evidence. Never infer missing reverse links or adaptation from similarity. Unsupported codes,
overflow and unselected endpoints remain explicit gaps.

[Reviewed work links](../src/dev-fixtures/showcase/showcase-work-links.ts) can propose
`rezics:crossMediaCounterpart` for a cited VNDB website link to a separately bound Bangumi record.
Both identities must be independently adopted and current. Keep the URL. A website link cannot
assert another provider's identifier. Suppress self-links when the claims already share a work.
Bangumi relation code 1 is a neutral counterpart. Preserve the mapped direction for sequel and
side-story rows.

## Bind two reviewed game identifiers

Use one `schema:VideoGame` for records that identify the same creative work. Keep releases,
expansions, adaptations, tools and remakes with independent identities separate. A shared title,
developer, URL, genre, franchise or source record number cannot select the target. Review the
specific records before the second source imports that work.

1. Import one record normally. Record its native Subject UUID and its direct source claim.
   Pair `bangumi` with `vndb`, or `bangumi_cross_media` with `vndb_cross_media`.
   Review the same editions and distinguish remakes and adaptations before proceeding.
2. Both work identifiers must be public and current on that game in Global context
   `00000000-0000-0000-0000-000000000000`. Submit missing statements through
   `POST /v1/subjects/{id}/candidates` or the source converter's exact bound
   `propose` command. Use `wdt:P5732` for the Bangumi number and `wdt:P3180` for the
   VNDB `vN` key, with a `schema:url` reference to the matching provider record on each.
   Read `GET /v1/subjects/{id}/candidates` by property and context. Inspect current heads,
   provenance and competing values. Use `POST /v1/subjects/{id}/candidates/{candidate}:accept`
   and `POST /v1/subjects/{id}:adopt` with the observed heads and fresh idempotency keys.
   Verify both exact cited values on the public Subject. A pending proposal cannot bind a work.
3. Save an operator-owned JSON array in a private file. Replace the sample UUID with the
   actual existing game's UUID. A file can hold 1–1,024 unambiguous triples up to 256 KiB.
   Never populate this file from a dump or name matching.

```json
[{"subjectId":"00000000-0000-4000-8000-000000000001","bangumiId":"3154","vndbId":"v2002"}]
```

4. Submit the other provider's [ordinary capture](providers.md#authorize-and-submit).
   For example, with a verified plain VNDB COPY archive and a Bangumi primary claim, use

```sh
bun services/importer/src/cli.ts --source vndb --source-alias vndb --acquisition-mode selected \
  --dump "$DUMP" --compression none --state "$STATE" --api "$API" --auth "$AUTH" \
  --account "$ACCOUNT" --client "$CLIENT" --account-key "$ACCOUNT_KEY" \
  --reviewed-game-bindings-file "$REVIEWED_BINDINGS"
```

The file supplies a `reviewedGame` object on the corresponding `create` command at
`POST /v1/subjects:batchWrite`. Explicit review requires the identity gate and
`subject:merge` in addition to batch authority. Other records still require ordinary grants.
Kernel checks the primary claim, the public game, the two independent identifiers, citations,
current identity, source fences and native partition coverage. The first approved request
persists the other source key and returns 200 with the original UUID. It creates no second
Subject, capacity owner or play target. A conflicting, missing or withdrawn match fails closed.
Existing separate claims require identity review and cannot be overwritten by a binding file.
Subsequent imports can resolve the recorded key without supplying the file. New operations
still recheck the evidence. Exact command replays only recover their original receipt.

The [native cases](../../kernel/test/imports/reviewed-game-identity.test.ts) exercise both
source orders, a concurrent claim and withdrawal. [Bangumi 3154](https://bgm.tv/subject/3154)
links the original STEINS;GATE to [VNDB v2002](https://vndb.org/v2002).
[Bangumi 13](https://bgm.tv/subject/13) links the original CLANNAD to
[VNDB v4](https://vndb.org/v4). The latter pair exercises the reverse order in the fixture
without adding a Bangumi record to the development selection.

## Check a finite franchise

[Franchise composition](../src/dev-fixtures/showcase/showcase-franchise.ts) consumes the current
`workRelations` result. The development sample expands roots 10380, 84148 and v2002 by four observed
keys (3154, 129807, 247445 and v17102). The persona's five collection roots stay unchanged.
There is no transitive work selection. Bangumi 84148 has series grain.
The [showcase reviewer](../src/dev-fixtures/showcase/showcase-games.ts) selects the two
cited identifiers for 3154 and v2002 before VNDB capture, reusing the exact converter candidates.
No other pair is automatically reviewed. The public-scope demo lacks identity authority and skips
only the optional expansion to 3154. It retains the anime, sequel and book relations. Explicitly
requesting both keys without review authority is an error.

The separately reviewed [STEINS;GATE](https://store.steampowered.com/app/412830/STEINSGATE/)
and [CLANNAD](https://store.steampowered.com/app/324160/CLANNAD/) publisher listings support
the showcase's selected `schema:genre` references to the current `visual-novel` Concept from
`GET /v1/subjects/game-genres`. VNDB membership, raw tags and free text never select that genre.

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
