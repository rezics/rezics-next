# Import Bangumi records and media

Start with [the registered source](providers.md#source-formats) and the
[Bangumi conversion rules](../../../packages/conversion/README.md#bangumi-people-works-and-games).
Importer acquires the exact evidence and verifies dependencies on every run. The released profile
of the actual native type gates [bound proposals](../src/providers/source-registry.ts).

Use platform category 4001 for a game work, 4002 for an application and 4003 for a game add-on.
Review any correction that crosses these boundaries before updating the claim. See
[reviewed game identifiers](graph.md#bind-two-reviewed-game-identifiers) before importing the same work from VNDB.

## Verify people and roles

The ordinary CLI admits five-column PersonDetail TSV for any Bangumi alias. Supply `/type/person`,
`person:N`, `unversioned`, the cache ETag and JSON. Check identity, type and a 64 KiB body before
Auth. ETags are cache metadata. Keep the Person identity if careers disappear. The selected name
pass accepts up to 64 Persons and responses, two name proposals per Person and 16 diagnostics.
Keep `und` names and `zh` names from `name_cn` or `简体中文名` separate from biography and credits.

For `--bangumi-person-career-bindings-file` use a finite JSON object with `schemeId`,
`schemeUri` set to `https://rezics.com/schemes/bangumi/careers` and `concepts` containing up to seven
distinct `{code,id}` pairs. [Career admission](../src/dev-fixtures/showcase/bangumi/bangumi-person-careers.ts)
treats IDs as hints. Require current Scheme and Concept facts, the original Person key and a released
`wdt:P106`. Allow up to eight current reads per Person even for unchanged records. A missing binding
omits that career. An unavailable read keeps the previous complete baseline for retry.

[Staff preparation](../src/dev-fixtures/showcase/bangumi/showcase-bangumi-credits.ts) covers Book,
anime and Game codes together, including 2001, 2004 and 2007. A scoped subset can reuse independently
current publication. Send one identity create at a time and up to four cited proposals per request.
Recover by exact journal key, read each newly acknowledged UUID and type, then verify
[the role vocabulary](vocabulary.md#verify-a-dependency). Preserve the exact role and citation
on each credit. Check each role independently, including a second role on the same Person.

## Publish a book family

[Plan the books](../src/dev-fixtures/showcase/showcase-books.ts) once, before the first shared
Bangumi generation. Finish the base career and cover enrichment, then include complete book-family
records and members before sealing. Keep the enriched selection, options and Character bindings
through the book run. Graph and credit publication remain scoped to those books. Missing families
produce gaps. A books-only replacement of a shared generation can cause mass disappearance.
Restore the complete selection without changing the threshold or journal keys.

[The two development families](../src/dev-fixtures/showcase/showcase-book-series.ts) are explicit
seed inputs. Other selected callers opt in. Each family admits up to 32 volumes. Retain up to 16
creators and 64 selected credits. The source passes have independent row and byte ceilings.

| Table               |      Rows |   MiB |
| ------------------- | --------: | ----: |
| `subject-relations` | 1,000,000 |   512 |
| `subject`           | 1,000,000 | 1,024 |
| `subject-persons`   | 3,000,000 |   256 |
| `person`            |   150,000 |   128 |

The October 20 Bangumi capture contains 697,963 Subjects in 990,267,761 bytes, 2,232,175
Subject–Person rows and 104,055 Persons. Recheck the byte margin before adopting a larger dump.

- Keep publisher rows on a Book work, including generic Book mappings for Manga, as edition
  metadata. Independently review the publisher role Concept. Publish BookSeries publishers
  through exact Organization bindings. Series author and illustrator rows remain
  `property_not_admitted` gaps. Never transfer them to volumes.
- Keep each BookSeries bound to its original source tuple and native Subject ID. It can also
  carry `wdt:P5732`, source-precision `schema:datePublished` and `schema:abstract`. Use only
  individually admitted role and endpoint pairs. Titles cannot supply missing publishers.
- Include the effective ordinal in each membership refresh key. A sibling conflict removes
  the old position even if this volume's own rows are unchanged. Sort unknown ordinals by
  stable source ID without inventing a position.
- Combine planning and publication gaps with a final independent creator read. A lost role
  Concept produces `missing_concept` and `imported-with-gaps`. Keep other current roles and identities.

[Book and role cases](../tests/showcase-books.test.ts) · [Series order](../tests/showcase-book-series.test.ts)

## Check Characters, Episodes and Games

[Character fidelity](../src/dev-fixtures/showcase/bangumi/bangumi-character-fidelity.ts) reads
Character, Work and Concept identities in ordered groups of four before the generation starts.
A non-404 error stops later groups. Each appearance belongs to the Work and cites its exact
`subject-characters` row and digest. Preserve source units. Name acquisition admits up to 16 preferred
names, 64 aliases, 85 commands, a 32 KiB infobox, 64 fields at depth two and 16 diagnostics.

[Episode fidelity](../src/dev-fixtures/showcase/bangumi/bangumi-episode-fidelity.ts) admits up to
64 Episodes per parent. Preserve exact `subject_id`, source sort and kind. Apply dense one-based
`schema:position` only to valid ordered memberships. Infer neither Season nor cover.
Keep official TVAnime sites separate from descriptive links and copyright notices.

For Game genres, use `--bangumi-game-genre-bindings-file` on the ordinary CLI. The selected seed
takes `--bangumi-game-genre-bindings` and `--bangumi-game-environment-bindings`. The development
wrapper reads `REZICS_DEV_BANGUMI_GAME_GENRE_BINDINGS` and `REZICS_DEV_BANGUMI_GAME_ENVIRONMENT_BINDINGS`.
Keep the profiles, source date and credit readers across every vocabulary pass.

- The [environment file](../src/dev-fixtures/showcase/bangumi/showcase-bangumi-game-environment.ts)
  is a JSON array of up to 24 `{kind,item,conceptId,sourceUri}` entries in 64 KiB.
  Use `platform` or `engine`, a unique item per property and an admitted Bangumi HTTPS URI.
  Verify each Concept's exact `schema:url`. Cache only within the run, up to 24 reads.
- [Genre checks](../src/dev-fixtures/showcase/bangumi/showcase-bangumi-game-genres.ts)
  require the exact Scheme, Concept and membership. Verify only current ranks. Unreadable
  evidence protects the affected property while readable siblings still refresh. Withdrawn
  evidence removes its dependent proposal. A later run rereads unchanged input and can restore it.
- Accept and adopt the Game identifier through a separate reviewer before checking public
  Game reads. Verify dates and fences separately. For a keyword, distinguish an absent source
  tuple (`source-claim-unavailable`) from a failed current candidate read on a bound claim
  (`reviewed-binding-unavailable`). Require a [stable complete list](publication.md#recover-the-candidate-listing).

[Game dependency reads at 1, 8 and 64 records](../tests/bangumi-game-current-dependencies.test.ts)
· [Keyword reopen](../tests/showcase-bangumi-genres.test.ts)

## Publish a synopsis

Require the exact Bangumi record and document snapshot for the same Work to establish
CC-BY-SA-3.0, attribution and ShareAlike obligations. Use `und`. Keep the document private until
acceptance and Global selection. [Verify the current abstract](publication.md#verify-the-public-reading)
alongside an unadopted private control. A sibling Bangumi record cannot supply a missing VNDB synopsis.

## Cover acquisition and media

[Media acquisition](../src/dev-fixtures/showcase/showcase-media.ts) checks the original archive
and matching API identity and type. For missing Person and Character images use the respective
`/v0/persons/N` and `/v0/characters/N` detail responses. Accept only `images.large`.
Omit blank and placeholder images. Each response and the combined sealed evidence separately fit
1 MiB. Process the [selected slots](publication.md#build-the-manifest) sequentially.

A proven absence needs no reservation. For an available image, require independent rights-holder
and via-source credit. [Content](../../kernel/src/content/media-contract.md#covers) owns processing,
identity, takedown and serving. A pending admission blocks completion. [Resume](../src/dev-fixtures/seed/cross-media-covers.ts)
a prepared request using its exact bytes and key. Poll only the acknowledged Media ID.
Finish a pending cover-only generation under its baseline registration before the bound fidelity pass.

After adoption verify `summary.cover` names that exact media. Normalize variants by width then format.
Check the [serving decision](../src/dev-fixtures/showcase/showcase-current-reads.ts) at the smallest
width of each admitted format, at most two requests. Require the matching image type and a positive
byte count. Otherwise withhold as `cover-variant-unavailable` and preserve recovery.
[Importer checks](../tests/showcase-media.test.ts) examine the decision.
[Native media cases](../../kernel/test/imports/showcase-media.test.ts) check the decoded bytes.
