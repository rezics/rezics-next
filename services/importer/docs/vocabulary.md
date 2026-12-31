# Bind reviewed vocabulary

[Definitions](../../../packages/definitions/src/reviewed-vocabulary.ts) publishes the reviewed inventory.
[Conversion](../../../packages/conversion/README.md#reviewed-source-vocabulary) maps admitted source codes.
Importer verifies the actual Scheme, Concept and source binding before publishing a dependent statement.

## Seed the reviewed catalogue

Bind the released inventory through the [vocabulary port](../src/ops/review/reviewed-vocabulary-port.ts)
when constructing [the catalogue application](../src/ops/review/reviewed-catalogue-application.ts).
Keep planning and ledger checks tied to the complete inventory, source revision, digest, Scheme bindings,
owner identity and source fences. Install the port at composition time. Acquisition modules need neither
private Definitions JSON nor a native reviewer at module load.

The [explicit writer](../src/ops/review/reviewed-catalogue-cli.ts) uses the
[base scopes](providers.md#authorize-and-submit) plus `subject:read`, `context:accept` and `context:adopt`.
Use it for deliberate vocabulary publication. Ordinary dump import and resume consume current bindings.

```sh
bun services/importer/src/ops/review/reviewed-catalogue-cli.ts \
  --state "$STATE" --api "$API" --auth "$AUTH" --account-key "$ACCOUNT_KEY" \
  --account "$ACCOUNT" --client "$CLIENT"
```

Inspect each batch result. A refused command retains its exact key and journal bytes.
Kernel Core owns transaction contention retries within the original deadline, actor and capabilities.
Expose only the [safe diagnostic fields](seed.md#trace-a-refusal) with the seed key.
[Recovery cases](../tests/reviewed-catalogue-recovery.test.ts) distinguish a pending request from
a completed action.

## Confirm the game genre directory

The operator command above publishes the full released inventory. An isolated recording can
bind the complete game genre scheme to its own vocabulary port and ledger. It runs the same
claim, citation, selection and public read checks. Only a vocabulary with both distinct Concepts
can verify the separate Bangumi tag correspondence.

After seeding, request `GET /v1/subjects/game-genres` without credentials. Check that the
`visual-novel` member has a local Concept ID and public labels. The [directory contract](../../kernel/src/semantic/reviewed-catalogue-bindings-contract.md#game-genre-choices)
describes the required selection and citation evidence. An empty result keeps the Game form usable.
Inspect the scheme and member claims before attempting to publish the missing choice again.

A provider's category and the canonical genre can have different meanings. Keep the provider
record as evidence. Publish a separate, cited `schema:genre` statement on each qualifying game.
A VNDB work ID alone cannot populate the list.

## Verify a dependency

1. Read the native Subject type, exact Scheme URL, Concept URL and `skos:inScheme` membership.
   Scan every value. Only matching `normal` or `preferred` statements can certify the binding.
   A deprecated alternate cannot occupy a reviewed mapping or hide a later current match.
2. For a parent edge check the cited `skos:broader` relationship. Child and parent must share one
   admitted Scheme. If the Scheme is unavailable, withhold the dependent Concept and membership
   reads. Keep independently current siblings when a binding is missing or retired.
3. Publish a stage through `publishShowcaseVocabulary` with just its requirements and their Schemes.
   Indexed alias and external-ID lookups recover every matching sealed command.
   Check manifest owner membership without reconverting unrelated owners.
4. Require fresh candidate, review and public reads even for an acknowledged stage. Refresh only
   managed selections through the original source tuples. Unavailable evidence preserves prior
   selections. Observed retirement can remove the managed selection. A later run must recover
   when current evidence returns, even without a source change.

The final [publication pass](publication.md) checks the whole selection. For specific evidence use
[Bangumi roles and game dependencies](bangumi.md) or [VNDB tags and character vocabulary](vndb.md#reviewed-vndb-tags-and-character-vocabulary).
