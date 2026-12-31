# Import a provider dump

Use the [provider CLI](../src/cli.ts) for a controlled capture of Bangumi, VNDB, Open Library or
Wikidata records. For one authored statement use [on-demand contribution](contribution.md).
Check [recovery](recovery.md) before starting a replacement if this alias already has pending work.

For a second source identifying an existing game, prepare
[reviewed bindings](graph.md#bind-two-reviewed-game-identifiers) before capture.
Only that mode requests the additional identity scope.

## Preview the input

Run from the repository root. `preview` converts locally. An optional `--baseline` takes a retained
SQLite state file. Use a private directory for any saved plan.

```sh
tool=services/importer/src/cli.ts
bun "$tool" --help
bun "$tool" preview --source openlibrary --dump "$DUMP" --output-dir "$PREVIEW" --json
```

Use `--page new|changed|unchanged|vanished`, `--record` or the returned cursor to inspect the
[preview](../src/ops/planning/preview-cli.ts). [Compare](../src/ops/planning/compare-cli.ts)
two saved plans with `compare --left DIR --right DIR`. For two Editions in one completed Open Library
preview, use `compare --preview-dir DIR --record KEY --with-edition OTHER_KEY`. Compare the Work link,
printing and provider keys before proposing a correction. Optional public readback requires `--state` and
`--api`. A local difference alone establishes neither identity nor the current public value.

## Choose the acquisition mode

An alias names one durable source, independently of its provider format. A record is identified by
that alias and its exact external ID. [Destination admission](../src/runtime/source-destination.ts)
binds the alias to one normalized API origin on first use. A mismatch stops before authentication.
A server replacement at the same origin requires independent verification.

[RunStore](../src/runtime/run-store.ts) seals a generation before native writes and retains its mode.

- **Complete** is the default. Use it for the declared whole membership of the alias. Compare
  omissions with the last complete generation. If all prior members disappear or the missing fraction
  exceeds `--disappearance-threshold` (default 0.2, range 0–1), the generation stops.
  [Review missing identities](recovery.md#review-a-stopped-generation) before another capture.
- **Selected** updates only the named records. An existing member can receive its latest row.
  No missing member is inferred, no member is added to the comparison set and the complete pointer
  and count stay in place.

Malformed or truncated input and duplicate staged keys prevent sealing for writes. A completed capture
with quarantined rows can refresh usable records only in selected mode. With no usable records it fails.
[Check diagnostics](../README.md#conversion-field-omissions) before drawing conclusions about omissions.
After all effects resolve, complete finalization advances the comparison base on first or changed input,
once the durable cursor has exhausted the members. Reopen preserves the old base during partial finalization.

## Authorize and submit

Set `STATE` to a private SQLite file, `DUMP` to the reviewed input and `ALIAS` to the configured
source name. Use a provisioned account, owner-only account key, registered client and HTTPS origins.
For a subset of Open Library records, keep the selected mode explicit.

```sh
bun "$tool" --source openlibrary --source-alias "$ALIAS" --acquisition-mode selected \
  --dump "$DUMP" --state "$STATE" --api "$API" --auth "$AUTH" \
  --account "$ACCOUNT" --client "$CLIENT" --account-key "$ACCOUNT_KEY" --progress jsonl
```

[Credentials](../src/api/credentials.ts) request `subject:create`, `subject:batch_write`,
`statement:propose`, `source_fence:read`, `media:import_from_url` and `media:read_reservation`.
[Ordinary Bangumi import](../src/cli/cli-application.ts) adds `subject:read`. VNDB adds
`source_statistic:write`. [Conflict resolution](recovery.md#resolve-an-observation-or-classification)
requires both additions. Native Access checks grants independently of the client allowlist. In particular the
Global `statement:propose` grant is independent of `subject:batch_write`.

The [application](../src/cli/cli-application.ts) binds the [host](../src/cli/cli-host.ts) to one
[plan](../src/cli/cli-contract.ts). It shares transport, cancellation, identity, clock and factories
across nested jobs. [Batch mode](../src/ops/batch/batch-cli.ts) previews a version 1
[manifest](../src/ops/batch/batch-manifest.ts) of up to 16 independent local jobs in 64 KiB.
Use `batch --manifest PATH` first. To execute, add `--run` and the connection and account options.
Keep credentials outside the manifest. Jobs run in order and stop on first failure. Completed jobs
stand. Resume the affected source through its own journal.

## Refresh one Wikidata word count

For a Book already imported from Wikidata, supply one approved local Q-item with its numeric
`lastrevid`. Use the same state file, API origin, source alias and exact QID. For example,
to process a capture of Q571, set `DUMP` to the file containing that one item and run

```sh
bun "$tool" --source wikidata --source-alias "$ALIAS" --refresh-word-count Q571 \
  --dump "$DUMP" --state "$STATE" --api "$API" --auth "$AUTH" \
  --account "$ACCOUNT" --client "$CLIENT" --account-key "$ACCOUNT_KEY"
```

[Word refresh](../src/cli/wikidata-word-refresh.ts) compares the released P6570 conversion
with the latest acknowledged row or later field observation. An unchanged count needs no API calls.
Missing or ambiguous counts yield `omitted` and preserve the last known amount. Zero is a value.
Older revisions and conflicting projections at one revision fail. Keep one state file for ordering.

By default a change requires a readable Book and an open facts group. The client requests only
`subject:batch_write`, `statement:propose` and `source_fence:read`. It submits one cited
`schema:wordCount` proposal for review. Save the JSON output of `proposed` for the
[on-demand status command](contribution.md#prepare-and-submit). For `already-proposed` the service
reused a candidate. Keep the original receipt for its exact revision.
Neither changes the public selection, including manual corrections and clears. The command never
creates Subjects, retracts candidates or advances the whole-record baseline. A separate ordinary
import still reconciles the whole row, including previously proposed facts.

### Maintain the selected count

For explicit maintenance, add one of these actions to the command above. Use the automated
account and client that first established the binding, with the original operator, authorization
origin and source alias. Resolving an existing QID does not transfer control. This mode also
requests `subject:read` under existing permissions. An operator transfer ends eligibility.
The service checks current authority, the facts fence and the exact selection before writing.

- `--maintenance start` submits the first unambiguous word count for an untouched field.
  An earlier decision, manual clear or prior selection prevents activation.
  You can use the original imported revision. Maintenance begins only on a confirmed receipt.
- `--maintenance update` submits a changed count against the last confirmed candidate and
  selection head. A separate proposal for the same revision does not count as an update.
  Missing, ambiguous or unchanged counts need no API call and leave the selection in place.
  A human correction, clear or reselection prevents further automatic replacement.
- `--maintenance stop` requires you to omit `--dump`. It uses the last confirmed source and
  ends maintenance without removing the selected count. After stopping, use ordinary proposals
  for further changes.

Keep the JSON receipt for each confirmed action. The [maintenance journal](../src/cli/wikidata-word-maintenance.ts)
records the latest observation separately from the last selected count. Both refresh modes reject
input older than the latest whole-row or field observation. Neither advances the whole-row baseline.

Resolve outstanding ordinary imports first. After an interrupted write, repeat the same action
and capture with the original service identity before processing another revision, changing
modes or running a whole-row import. A pending stop still needs no dump. The saved request
and key allow the service to return its original receipt. If a replay is refused, reconcile
the original request before proceeding. A later refusal cannot establish whether the first
write committed.

## Source formats

[Registration](../src/providers/registration-contract.ts) owns the source identity, converter,
projection bound, record URL and metadata attribution. [Binding](../src/providers/source-registry.ts)
uses the [released converters](../../../packages/conversion/README.md#package-api).
Aliases, dump values and caller descriptors cannot change rights. Follow the
[mapping and reuse rules](../../../packages/conversion/README.md#source-mappings-and-rights).
Image permissions are separate.

| Provider     | Input                                             | Projection cap | Acquisition rules                                                                                                |
| ------------ | ------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| Bangumi      | Plain JSONL subjects or admitted PersonDetail TSV | 64 KiB         | Unsupported types stay skipped. [People, careers and games](bangumi.md)                                          |
| VNDB         | Plain tar or zstd public COPY archive             | 64 KiB         | Require genuine headers, grouped native keys and a [valid snapshot](vndb.md#pin-the-capture).                    |
| Open Library | Plain or gzip five-column TSV                     | 2 MiB          | Keep Work and Edition keys distinct. Use the dump set below for related author, work and edition files.          |
| Wikidata     | Plain, gzip or zstd JSONL Q-items                 | 128 KiB        | Preserve exact revisions and claims. See [Geo proposals](contribution.md#geographic-place-proposals) for places. |

Declare `--compression none|gzip|zstd` regardless of filename. `--dump -` reads stdin without
a resumable checkpoint. [zstd](../src/providers/dumps/zstd-input.ts) needs a regular local file
and one trusted executable, optionally `--zstd-executable` with an absolute path. The decoder uses
a 128 MiB window, parent windows up to 256 KiB and up to 8 KiB of stderr. For compressed files and
dump sets, `--decode-budget` bounds the full decoded input (default 256 GiB, at most one window
of overshoot). Interrupted acquisition stops work and releases the input.

## Open Library dump sets

Use `--dump-set PATH` alone. Omit `--dump` and `--compression`. Import and preview share
[admission](../src/providers/open-library/open-library-dump-set.ts). The local manifest must include
all three families and at most 64 explicit regular files.

```json
{
  "version": 1,
  "source": "openlibrary",
  "members": [
    { "family": "author", "path": "authors.txt.gz", "compression": "gzip" },
    { "family": "work", "path": "works.txt", "compression": "none" },
    { "family": "edition", "path": "editions.txt.gz", "compression": "gzip" }
  ]
}
```

Resolve member paths beside the manifest. Reject duplicate or reserved paths, URLs, expansions,
symlinks and special files before capture. Limit the manifest to 64 KiB and each path to 4,096
UTF-8 bytes. Read members in order under one decode budget, retaining original byte digests
and checking for file changes. See [staging checkpoints](recovery.md#resume-before-sealing).

The Work's first publication date uses one optional scalar of at most 1,500 characters and one
proposal without an Edition lookup. Edition counts use a single TSV row with 256 KiB input.
Author and Work point reads are bounded at 64 per record. [Conversion costs](../../../packages/conversion/README.md#cost-derivation)
cover the remaining field and claim limits.
