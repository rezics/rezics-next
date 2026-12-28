# Recover a provider import

Use the same private state file and configured alias. Run the commands from the repository root.
`--source` means the exact alias for local inspection and the provider kind for `resume`.
No inspection command publishes or restarts a generation.

## Locate the pending work

```sh
tool=services/importer/src/cli.ts
bun "$tool" inspect --source "$ALIAS" --state "$STATE" --json
bun "$tool" inspect-bindings --source "$ALIAS" --state "$STATE" --record "$RECORD" --json
bun "$tool" destination --source "$ALIAS" --state "$STATE" --api "$API" --json
```

- [Inspect](../src/ops/inspection/inspect-cli.ts) shows the generation, API origin, classification
  counts and pending work. Filter by `--generation`, `--record` or `--page pending|covers`.
  Classification commits its own counter exactly once. A restart reads the counters from the
  generation header without scanning journal entries.
- [Inspect bindings](../src/ops/inspection/binding-inspection-cli.ts) addresses the external key.
  Use `--page semantic|candidates|media|metadata` or `--request` with the original key.
  Both commands default to 20 rows, up to 100. Pass opaque cursors back unchanged.
- [Destination](../src/ops/inspection/source-destination-cli.ts) compares the selected origin with the
  origin recorded on first use. This is a local read. History without its original binding cannot be
  replayed or reassigned. Restore a verified snapshot with the binding intact. For a new destination,
  start a separate state file.

## Resume a sealed generation

[Resume](../src/ops/recovery/resume-cli.ts) sends outstanding journaled effects without opening a dump,
stdin or archive. Supply the original provider, alias, actor and origin. A missing generation or
unsealed staging leaves the state untouched.

```sh
bun "$tool" resume --source "$PROVIDER" --source-alias "$ALIAS" --state "$STATE" \
  --api "$API" --auth "$AUTH" --account "$ACCOUNT" --client "$CLIENT" --account-key "$ACCOUNT_KEY"
```

After lost delivery, replay only unresolved [sealed commands](writes.md#retry-a-page).
A denial leaves custody with the existing journal. Restore the relevant authority before trying
again. Check source and media fences even on unchanged input. For an exit code of 6,
[review the observation or classification](#resolve-an-observation-or-classification).

## Resume before sealing

An ordinary run discards interrupted unsealed staging. Request a checkpoint on the original
invocation if the acquisition must resume. Continue with the same inputs and options, replacing the
checkpoint flag with the corresponding resume flags. Both paths check the source destination and hash
the complete original files before checkpoint mutation. Stdin cannot resume.

| Input                                                                                             | Start                      | Continue                                            |
| ------------------------------------------------------------------------------------------------- | -------------------------- | --------------------------------------------------- |
| Plain Bangumi, plain or gzip Open Library, Open Library dump set, or plain, gzip or zstd Wikidata | `--checkpoint-staging`     | `--resume-staging --generation "$GENERATION"`       |
| One regular VNDB tar or zstd archive                                                              | `--checkpoint-acquisition` | `--resume-acquisition --acquisition "$ACQUISITION"` |

[Staging identity](../src/runtime/staging-checkpoint.ts) binds input kind, ordered member digests,
compression and total decoded budget. A single plain member has budget zero. Paths can change.
Resume replays decoding from the start to verify the committed prefix. The rolling digest binds
ordinal, member index, record key and converted digest. Each accepted record and cursor commit
together. The checkpoint also tracks completed members. Seal clears it atomically.

[VNDB table acquisition](../src/providers/vndb/vndb-acquisition.ts) has its own ID and pages of
32 rows. Continue with `--resume-acquisition` while materializing or publishing the ready tables.
Once the source generation is sealed, use [dump-free resume](#resume-a-sealed-generation).

## Review a stopped generation

Use `disappearance-review --state "$STATE" --source "$ALIAS" --generation "$GENERATION" --page missing` to read
[missing identities](../src/ops/planning/disappearance-review-cli.ts) for a refused complete capture.
Inspect the stored header and keyset pages of up to 100. Compare the planned membership with the actual
source. A partial file must not replace the baseline. Recover the full input or explicitly choose
[selected mode](providers.md#choose-the-acquisition-mode) for an intentional subset. The stopped
generation stays refused. A missing row alone cannot establish a native takedown.

[Capture comparison](../src/ops/planning/capture-comparison-cli.ts) takes `--before` and `--after`
generation IDs with the same `--source` and `--state`. Request `--counts` only when full totals
are necessary. Detail pages and exact records skip the count.

## Resolve an observation or classification

List `observations` or `classifications` with `--state` and `--source`. Each page holds up to 20
unresolved operations. Use `--after` for the next page, then `--operation` for one exact detail.
Check the current public observation and its digest before deciding which write to authorize.

- [VNDB source figures](../src/ops/recovery/source-observation-cli.ts) read
  `GET /v1/subjects/{id}/source-statistics`. `run_aggregate_heads` keys the head by source, Subject
  and provider. A successful clear retains its head.
- [Source classifications](../src/ops/recovery/source-classification-cli.ts) read
  `POST /v1/subjects/{id}/source-classifications:read`. `run_classification_heads` keys the head
  by source, Subject and association. Neither operation creates a native ballot.

For a reviewed correction, repeat the detail command with `--resolve --reviewed-observation "$DIGEST"`
and the original [connection and account options](providers.md#authorize-and-submit).
A changed head requires a fresh review. An older date needs corrected input, even with an exact digest.

## Back up and retire local history

[Backup](../src/ops/backup/backup-cli.ts) requires a stopped, verifiable owner. Backup and resume
require the same run tables and indexes, including destination metadata and the active retention
index. Opening a journal never repairs a missing binding or index. Keep snapshots private and
validate before restoring into a new file. A local restore cannot reverse native effects or grant
authorization.

```sh
bun "$tool" backup --state "$STATE" --output "$SNAPSHOT"
bun "$tool" validate-snapshot --snapshot "$SNAPSHOT"
bun "$tool" restore --snapshot "$SNAPSHOT" --state "$NEW_STATE"
```

[Retention](../src/ops/retention/retention-cli.ts) reviews superseded complete generations, up to
100 explicitly selected per plan. [Retire staging](../src/ops/retention/staging-retirement-cli.ts)
addresses one exact unpublished capture. Review with `--source` and `--state`, naming each
`--generation`. Save the plan with `--output`. Apply only the reviewed selection using `--state`,
`--plan`, `--confirm` with the plan ID and `--apply`. The command revalidates that plan.
Cleanup uses indexed pages of up to 100. Retired diagnostic evidence is unavailable.
