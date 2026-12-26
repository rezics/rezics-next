# Importer

Use Importer to submit a cited edit or process a provider dump. It owns acquisition,
the local journal and replay. [Conversion](../../packages/conversion/README.md) maps source values.
[Kernel](../kernel/src/semantic/README.md) controls Subject identity, disclosure, authorization and selection.
A successful proposal supplies a candidate. Publication requires a separate review, adoption and current read.

## Choose an entry point

- **One record.** [Choose a Subject and submit a statement, image or place](docs/contribution.md)
  with [`@rezics/importer/on-demand`](src/on-demand/index.ts). No provider registration is required.
- **A provider feed.** [Preview a dump, choose its scope and import](docs/providers.md) with the
  [operator CLI](src/cli.ts). For pending effects, [inspect and resume the original generation](docs/recovery.md)
  before acquiring new input. [Write limits and withdrawal](docs/writes.md) apply across batch callers.
- **A reviewed catalogue.** [Verify publication](docs/publication.md), [bind vocabulary](docs/vocabulary.md)
  and [check relations across providers](docs/graph.md). See the [Bangumi](docs/bangumi.md) and
  [VNDB](docs/vndb.md) rules for specific source fields and limits.
- **A development seed.** [Run the scoped native and browser journeys](docs/seed.md) and
  [diagnose incomplete results](docs/seed.md#trace-a-refusal). The
  [acceptance criteria](../../docs/areas/imports.capabilities.md) distinguish evidence at each boundary.

## Conversion field omissions

Use the [read-only diagnostics command](src/ops/inspection/diagnostics-cli.ts) on the exact configured alias.
Pin the generation to avoid switching captures. A live run may still change.

```sh
bun services/importer/src/cli.ts diagnostics --source "$ALIAS" --state "$STATE" \
  --generation "$GENERATION" --limit 20 --format json
```

Reuse `nextCursor` with `--cursor` or inspect one `--record`. Each diagnostic identifies the converter,
source revision, phase, field pointer and omission code. Compare the source with the
[mapping rules](../../packages/conversion/README.md#source-mappings-and-rights).

- `staging` and `application` report conversion at capture or when current bindings apply.
  A recorded empty set differs from missing, unsupported or retired evidence.
- `quarantine` identifies rejected input by diagnostic fingerprint. The capture cannot prove disappearance.
  Repair the local input before a [new run](docs/providers.md#choose-the-acquisition-mode).
  Diagnostics never change native facts or replay pending effects.

## Cost

These are limits on Importer work. [Write limits](docs/writes.md) cover pressure, media and request size.
Provider and publication guides give their own selection limits. Use Kernel owners for database
visibility, vacuum and native execution costs.

`A` counts argument bytes, `R` retained source and run records, `B` binding and journal rows, `M` bytes per record, request
or response, `r` page rows, `q` commands per record, `C/U` compressed and decoded bytes, `S` supplied
records, `D` dependencies and `K` active records. PK denotes an indexed primary or owner key.
Point reads cost O(log R) or O(log B). Keyset pages add bounded output to navigation. Each transaction
adds BEGIN and COMMIT or ROLLBACK. Bounds exclude connection setup, schema checks and PRAGMAs.

### Operation bounds and growth evidence

Evidence paths starting with `tests/` are relative to this service. Other paths start at the repository root.
The [table reader](tests/operator-recovery-readme.test.ts) checks distinct operations and evidence paths.

| Operation                     | Touches and bound                                                                                                | Growth evidence                                                                                                             |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| CLI/preflight                 | O(A + K) with argv and owner key each ≤16 KiB. One owned stream.                                                 | `tests/cli-outcomes.test.ts`, `specs/imports-cli.test.ts`, `tests/diagnostics-cli.test.ts`, `tests/cli-application.test.ts` |
| gzip transform                | Check CRC, ISIZE and EOF across concatenated members. O(C+U), 256 KiB windows, one-window overshoot.             | `tests/compressed-dump-growth.test.ts`, `tests/compressed-dump.test.ts`, `tests/compressed-dump-cli.test.ts`                |
| zstd transform                | One trusted child, O(C+U), parent windows ≤256 KiB, stderr ≤8 KiB, decoder window ≤128 MiB.                      | `tests/zstd-input.test.ts`, `tests/cli-zstd.test.ts`                                                                        |
| Dump parse                    | One line at a time. O(M) work, O(window + record) live input.                                                    | `tests/dumps-growth.test.ts`                                                                                                |
| Pure conversion               | One record, O(M), no I/O. Projection caps in [provider admission](docs/providers.md#source-formats).             | `packages/conversion/tests/{bangumi,vndb,open-library,wikidata}-growth.test.ts`                                             |
| VNDB COPY chunks/archive      | Validate backing first. Rows ≤65,536 bytes, chunks ≤1 MiB, spool ≤32 rows.                                       | `tests/vndb-chunk-growth.test.ts`, `tests/vndb-tables-growth.test.ts`, `tests/vndb-archive-limits.test.ts`                  |
| VNDB validate/project/cleanup | PK keyset pages ≤32 and bounded terminal ranges. Follow selected keys only.                                      | `tests/vndb-tables-growth.test.ts`                                                                                          |
| Conversion diagnostics        | Exact generation/record/phase keys. ≤4 statements per record plus 2 transaction controls.                        | `tests/conversion-diagnostics-growth.test.ts`                                                                               |
| Retire complete generations   | Indexed source/run prefix, pages ≤100, ≤100 explicitly selected generations.                                     | `tests/retention-growth.test.ts`                                                                                            |
| Retire unpublished staging    | One exact generation, indexed cleanup pages ≤100, O(D) cleanup for selected rows.                                | `tests/staging-retirement-growth.test.ts`                                                                                   |
| Diagnostic/binding inspection | Exact source, generation and owner. Pages r≤100, diagnostic lookahead r+1.                                       | `tests/diagnostics-cli-growth.test.ts`, `tests/binding-inspection-growth.test.ts`                                           |
| Fetch request                 | O(aM) over a attempts. Default 3, maximum 5 plus one [401 refresh](docs/writes.md#retry-a-page).                 | `tests/import-fetch-growth.test.ts`, `specs/imports-cli.test.ts`                                                            |
| Run controls/disappearance    | Indexed generation and lease, ≤3 statements per control. Disappearance header and ≤101 rows.                     | `tests/run-store-growth.test.ts`, `tests/disappearance-review-growth.test.ts`                                               |
| Stage one record              | Exact generation, entry and member. ≤5 point statements plus 2 controls (duplicate ≤3).                          | `tests/run-store-growth.test.ts`, `tests/record-caps-growth.test.ts`                                                        |
| Run pages/projections         | Keyset r≤100. ≤2 statements/page and bounded lookahead. VNDB public pages ≤16, internal ranges ≤32.              | `tests/run-store-growth.test.ts`                                                                                            |
| Classify/prepare/omit         | Exact generation/entry/command keys. ≤14+7q statements and ≤15+7q point touches plus controls.                   | `tests/run-store-growth.test.ts`                                                                                            |
| Recover classified kinds      | One indexed generation header. Each classification increments its own stored counter once. No recount.           | `tests/inspect-cli.test.ts`                                                                                                 |
| Acknowledge/finalize          | Ack ≤1+8r point touches. Finalize ≤r+4. No COUNT. Response envelope ≤65,536 bytes.                               | `tests/run-store-growth.test.ts`                                                                                            |
| Record store                  | Exact source and record. Get or count one row, page r rows, put 2–3 point operations.                            | `tests/sqlite-growth.test.ts`                                                                                               |
| Bindings/candidate pages      | Exact source, external ID, journal and group keys. Candidate pages ≤100. Projection bounded by M.                | `tests/bindings-growth.test.ts`                                                                                             |
| Binding writes/takedown       | Exact owner, media and group. Prepare ≤4 points, accept or observe ≤3 plus controls.                             | `tests/bindings-growth.test.ts`                                                                                             |
| Media journals/resolver       | Up to 64 assets. Each snapshot ≤65,536 bytes, depth ≤32 and ≤65,536 nodes.                                       | `tests/bindings-growth.test.ts`, `tests/media-resolver-outcomes.test.ts`                                                    |
| Staging checkpoint resume     | Hash the original bytes. Checkpoint each accepted record and verify keys and bytes on replay.                    | `tests/staging-checkpoint.test.ts`, `tests/staging-checkpoint-compressed.test.ts`                                           |
| VNDB table resume             | Hash the original file. Resume COPY, spool and header work in pages of 32. Growth evidence covers tables.        | `tests/vndb-acquisition.test.ts`, `tests/vndb-tables-growth.test.ts`                                                        |
| Coordinator                   | Stage to EOF before writes. Seal in prefix pages of 100, then reconcile by key. O(input bytes + S log R).        | `tests/importer-reconciliation-growth.test.ts`, `tests/importer-growth.test.ts`                                             |
| Session ownership             | Exact source lease. Acquire ≤2 point statements, busy ≤1 plus transaction controls.                              | `tests/importer-reconciliation-growth.test.ts`, `tests/import-session.test.ts`                                              |
| Kernel writes/fences          | Check exact tuple fences. q≤1,680. [Envelopes](docs/writes.md#freeze-a-record-plan) ≤100 commands, 65,536 bytes. | `tests/import-fetch-growth.test.ts`, `tests/importer-growth.test.ts`                                                        |
