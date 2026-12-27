# Inspect retained check snapshots

A frozen worktree can be the only remaining source for a declared return.
Inspect the [registered invocation](handoff.md#reconcile-a-lost-producer) and
resolve the original host and transport first. Releasing the worktree cannot
turn its original command into a success or resolve a missing native outcome.
For detached worker receipts, use [worker recovery](workers.md#durable-worker-check-custody).

The frozen index retains tracked files that the [transfer policy](../check-source.ts) omits.
For example, Git can show the Storybook guides under `coverage` as deleted. Source review
recognizes an omission only when the transfer excludes that path, the registered input list
omits it and the file is still absent. The index and source fingerprint must match the capture.
Leave the frozen checkout untouched.

## Bounded snapshot maintenance

Run [check-run-settlement.ts](../check-run-settlement.ts) from the trusted
checkout. Use the original owner-private state directory. Omit `--state-dir`
only when the default selects it. Start with a read-only inventory.

```sh
bun scripts/check-run-settlement.ts maintain [--cursor <invocation-id>] [--limit 1-64] [--state-dir <absolute-dir>]
```

The command makes one shallow listing of the invocation directory, pages by
UUID and checks only the requested records. It reports the record count,
cursor, ready IDs and paths, retained reasons and smallest next observation.
The default page size is 32. A new sweep starts without a cursor.

1. Review the page’s exact paths and evidence. A pre-allocation cancellation
   or successful artifact-free final delivery can release a snapshot only
   with the required source identity, remote cleanup and transport proof.
2. An allocated cancellation without artifacts additionally needs the
   original executor’s return before entering the command runner, separately
   verified remote cleanup, a clean bound fingerprint and a revision in
   `origin/dev` history. A missing PID or native result cannot establish
   what an earlier executor observed. Keep the unknown result and failure.
3. To remove eligible snapshots, repeat the same page with `cursor.input`
   and `--apply [--max-removals 0-2]`. Default and maximum removals are two.
   Above 20% I/O PSI (`avg10`), pause removal. A pause before inspection
   leaves the cursor unchanged.
4. Resume with `cursor.output`. If pressure rose or the removal limit was
   reached, this cursor stays before the first pending candidate.

Before each removal the operation verifies the real repository
`.temp/check-run-*` directory, its exact `workspace` child, shared Git
repository identity, frozen revision and absence of publication journals.
The recorded candidate must match when present or when the run declared
returns. Hold a successful run with returns even after delivery in case
repair is necessary. Retain the invocation record, digest, final and failure
details after any removal. [Implementation and bounds](../check-run.ts).

## Select a recovery path

| State of the original run | Next evidence |
| --- | --- |
| Retired caller with undelivered files, cleaned run without a result or interrupted unregistered copy | [Retire a local copy](#retire-a-local-copy-and-keep-its-evidence) |
| Failed final, explicitly giving up output recovery | [Discard a failed snapshot](#discard-a-failed-snapshot) |
| The original caller checkout is gone | [Review a retired caller](#review-a-retired-caller) |
| Verified cancellation with a replayed source | [Match the published replay](#match-the-published-replay) |
| Old cancellation with verified remote cleanup but no recorded local PID | [Review the executor](#review-the-executor) |
| Upload, base lookup, Git packing or slot acquisition failed before command launch | [Review the upload transcript](#review-the-upload-transcript) |
| A command started and cancellation left the native outcome unknown | [Review an interrupted run](#review-an-interrupted-run) |

These exceptions require the exact original evidence. Keep a held snapshot
when the evidence is unavailable. None permits starting a second command,
overwriting a final or deleting a different checkout.

## Retire a local copy and keep its evidence

Use this after the owner has stopped and given up automatic delivery. First recover a live caller or
[an interrupted preparation](handoff.md#reconcile-a-lost-producer). Keep active checks and unresolved
remote resources with their owners. A local retirement never cancels a process or reports a pass.

```sh
bun scripts/check-run-settlement.ts retire-local-copy <uuid> --repository <absolute-driver-root> [--state-dir <absolute-dir>]
```

Supply the original private state directory. The UUID identifies exactly
`<driver-root>/.temp/check-run-<uuid>/workspace`. Review the path, source revision, reason, files,
sizes and digest. The command accepts the following cases.

- **Undelivered files.** The caller has retired. The original final proves command completion,
  verified inputs and a failed publication of temporary outputs. Verify remote cleanup and transport
  termination in the final or a separate cleanup receipt. Each declared output must be present in
  the original inventory and match the local file. All staged replicas must agree.
- **Unknown command result.** The caller has retired. The exact remote cleanup and reconciliation
  transport are verified, the original transport identity is unknown, and there are no results,
  declared returns or working changes. Check the original launcher exit independently.
- **Interrupted local copy.** For an older preparation with no registration, journal or completed
  caller receipt, check the original interruption. Only a clean published checkout with no extra
  files qualifies. The last two cases also require the maximum run lifetime to have elapsed.
  Time alone cannot establish that an owner stopped.

Complete the source review before applying. The detached revision must be in `origin/dev` history.
The index must match that revision. A registered working input must match the frozen fingerprint.
Account for each change and integrate any outstanding product work first. Unknown files, changed
copies, an active preparation or a publication journal hold the checkout.

Repeat the same command with `--apply <digest> --owner-ended` to attest that no local writer or
delivery consumer remains. Under both locks the driver rechecks the evidence and saves a
private `<uuid>.local/manifest-<digest>.json` in the state directory. Each manifest entry names
a sibling file by SHA-256. Equal files share one copy. The limit is 256 files and 256 MiB total.
Keep the original return status when using these files as observations.

The driver verifies the saved bytes before removing the checkout. If interrupted, retry the
same approved command. It can finish removing verified replicas after Git has already closed
the checkout. It erases the separate prepared execution payload using its original digest and
retains the invocation, descriptor reference, native and final records. Registered checks record
`localRetirementSha256` and removed snapshot custody. Their unknown outcome stays unknown.
An interrupted copy without a registration gets no invented invocation.

## Discard a failed snapshot

Use only after abandoning return recovery and proving the failure, remote
cleanup and original transport termination.

```sh
bun scripts/check-run-settlement.ts discard-failed-snapshot <invocation-id> --nonce <original-nonce> --abandon-returns [--published-source <full-commit-id>] [--state-dir <absolute-dir>]
```

The driver revalidates the frozen worktree against its original binding
even when the mutable candidate advanced. Preserve the original final and its
returns. This can cover native exit zero with rejected changed source, verified
prepared inputs and no return artifacts.

If that exit-zero case declared workdir outputs and **every** output is missing,
supply `--published-source`. The original final must verify physical cleanup
and prepared inputs, declare no returned entries and name every missing output.
Check the registered fingerprint and caller’s original return state. Refuse
retained or transient output and any publication journal. The covering commit
must be in `origin/dev` history and contain the original commit or replay its
exact single-commit change, including every path, mode and blob transition.
Only the frozen copy is removed.

## Review a retired caller

For a retired caller whose checkout is gone, review one retained run with
`bun scripts/check-run-settlement.ts retire-reviewed-snapshot <invocation-id>`. Supply the original
`--state-dir <absolute-dir>` when applicable. This manual path requires verified remote cleanup. It accepts
a cancelled run or preparation abort with both transports reaped, an interrupted upload with the original
private `--upload-log <absolute-path>` proving rsync exited before command launch, or a verified final with
changed source and all outputs missing. A legacy cancellation may lack a custody marker. Existing output
fingerprints in the retired caller's receipt describe prior files. Any returned entry, staged output, source
output, publication journal or surviving caller blocks removal.

The detached revision must be in `origin/dev` history and its index unchanged. Supply up to 16
`--published-at <full-commit-id>` arguments to cover up to 128 working paths with exact published modes
and bytes at the same paths. Review the reported workspace and retain any needed run evidence outside the
scratch directory. Repeat the command with `--apply <digest> --abandon-returns` to recheck the inputs under
the invocation lock, remove that scratch checkout and mark its custody removed. The digest binds the record,
coverage commits and upload transcript. The original result and remote cleanup observations remain unchanged.

## Match the published replay

For one verified `cancelled-before-command` snapshot, select its page with `--limit 1` and supply
`--published-replay-base <full-commit-id>`. This must be the last published replay of the frozen commit sequence,
before publication of any overlay. Maintenance matches at most 16 single-parent commits by their complete raw path,
mode and object records. For the eight Web message catalogues, modified regular files may carry independent JSON keys
when every added, removed or changed key has the same old and new value. The original common base must be an ancestor
of the replay base. Up to 128 literal overlay paths must match the current `origin/dev` tree. Staged paths use exact
Git tree entries. Working paths support deletions and regular files with exact Git modes and unfiltered bytes. With no
overlay, uncached index stat entries must match their original Git objects and modes. The index and whole-source
fingerprint must match the registered snapshot, and the proof refuses untracked source or hidden index entries.

## Review the executor

For an older allocated cancellation with verified remote cleanup and no
recorded local PID, the maintainer can retire local source after independently
reviewing the original executor’s terminal command and transcript. The
transcript must bind the frozen path and digest to cancellation before command
launch. The executor exit must match the original cancellation signal.

```sh
bun scripts/check-run-settlement.ts retire-cancelled-snapshot --decision <absolute-private-json> [--state-dir <absolute-dir>]
```

This operation accepts no native result or FD 3 message. The owner-private
decision requires the following fields.

| Field | Evidence |
| --- | --- |
| `schema` | Version 1. |
| `invocationId`, `nonce`, `physical`, `bindingSha256`, `sourceSha256` | The exact original invocation and source. |
| `executor` | `threadId`, `turnId`, `itemId` and `exitCode` for the reviewed terminal execution. |
| `sourceCoverage` | `kind`, full `commit` and a nonempty `evidence` description. |

Use `exact-history` for a clean committed snapshot. Use `reviewed-staged`
only after accounting for the full staged change against the pinned commit
in `origin/dev` history. The operator verifies executor evidence and source
disposition. The command checks the original fence, physical cleanup, empty
returns, exact local Git registration, bound bytes and absence of publication
journals. It records `historicalSnapshotRetirement` and removal separately
from failure, native and final fields.

## Review the upload transcript

For a workspace upload, base lookup or pre-command slot timeout, inspect the
original executor item with exit 75. Add `uploadTranscriptSha256` to the
private decision.

```sh
bun scripts/check-run-settlement.ts retire-upload-failed-snapshot --decision <absolute-private-json> --transcript <absolute-private-file> [--state-dir <absolute-dir>]
```

Bind the transcript to the invocation’s exact frozen path, digest and recorded
failure. Require verified remote cleanup, matching local source, a clean
committed snapshot and no publication journal, subject to the specific
reviewed coverage cases below.

- For a watchdog stop, confirm rsync was reaped.
- For a base lookup or slot take, the final two lines must be the frozen-source
  notice and failure, with no command launch. A slot take needs the 120-second
  watchdog diagnostic, terminal SSH exit 255, a null physical run field and
  matching invocation, host and run.
- For a completed upload transport failure, require the rsync error and
  launcher’s post-exit duration for the same host immediately before the
  frozen-source notice and failure, without a command launch.

Use `exact-history` for a published revision. Use `exact-cherry-pick` for a
published single-parent replay with byte-identical raw Git changes. Both
replay and original parent must be ancestors of the pinned `origin/dev`
commit. Preserve the unknown result and original local SSH identity.

### Other source coverage

For an artifact-free upload stopped by the rsync watchdog, the owner may retain the exact private source on
their existing checked-out branch. Use `sourceCoverage.kind: "retained-owner-history"`, the full local branch
`ref`, its expected tip as `commit`, and the owner's review evidence. Use the original exit-75 command evidence
and upload transcript. The command checks the branch's ancestry, frozen fingerprint, original empty caller
receipt, reaped rsync, and verified remote cleanup. For an oversized transcript, preserve the full log digest
and omit only rsync progress frames from the supplied copy. Retirement releases the duplicate worktree.
The owner branch, original native outcome and original local SSH identity retain their recorded state.

The same command can release a cancelled Git packing timeout with reviewed working-source coverage. An executor exit
of 124 must come with the exact frozen-source notice, recorded packing error and wrapper exit 143, in order, before
command launch. The original record must already confirm cancellation before command launch and verify remote cleanup.
Use `reviewed-working` with the published source revision and a published change for every frozen overlay path,
including captured untracked inputs. Retirement records the executor outcome and preserves the unknown native result.

An artifact-free legacy slot take can use the same command with `sourceCoverage.kind: "reviewed-equivalent"`.
The original null invocation field must accompany the exact slot watchdog diagnostic and verified physical cleanup.
The prior caller receipt must match the exact frozen identity with empty declarations and outputs. The worktree must
match its registered index, and every authored path must have reviewed published coverage. If rsync progress exceeds
the transcript bound, retain the full original log digest in the evidence and supply a bounded excerpt that removes
only progress frames and keeps every control line in order.

### Declared Kernel outputs that were never produced

The same upload retirement operation can verify unproduced Kernel contract returns. Use `sourceCoverage.kind`
`reviewed-return-source` with the published authored revision and describe the review in `evidence`. Add
`unproducedReturns` containing the exact `caller-return-state.json` text as `callerState`, its `callerStateSha256`,
and the published `generatedCommit` covering the Client and OpenAPI outputs. Any declared Kernel schema must also
exist at that generated revision. Use `sourceSuccessor` only when an exact replay of the original authored commit
has a one-commit follow-up confined to its existing non-locale paths. The published authored tree must match those
final bytes, and Web locale changes must match their published blobs or complete keyed transitions.

The frozen worktree must contain only the original inputs, with declared outputs absent and the prior Client inputs
matching the caller receipt. A legacy slot diagnostic without an invocation ID needs the exact executor transcript
and frozen source binding. The pinned retirement retains the original declarations, outcome and caller receipt.

For a declared Kernel schema, the caller receipt must match the original Git blob and the generated revision must
retain the published schema bytes. An inherited base difference is accepted only when the full contextual patch
matches at both ends of the stack and every authored schema transition matches its published counterpart. An original
recorded cancellation can use this operation when its durable `cancelledBeforeCommand` observation and exit-75
executor transcript agree. The transcript must end at the exact frozen-source notice with no command start.

## Review an interrupted run

For a cancelled check that entered the command and returned no native result,
use the original executor transcript.

```sh
bun scripts/check-run-settlement.ts retire-interrupted-run-snapshot --decision <absolute-private-json> --transcript <absolute-private-file> [--state-dir <absolute-dir>]
```

The original executor must have exit 75 or exit 130 with a recorded SIGINT and a verified absent original
transport identity. The transcript must show command start on the recorded host before the exact frozen
source notice. Provide its digest as `cancelledRunTranscriptSha256`.
Both the original transport and the reconciliation transport must be verified reaped. The exact frozen
commit must be in published history, with empty returns and no pending publication journal.
The operation removes only frozen source and preserves the unknown original result.

An exit 143 after command start can also retire declared Kernel outputs that were never returned. Use
`sourceCoverage.kind: "reviewed-return-source"`, with `commit` equal to the original published revision,
and the same `unproducedReturns` proof described above. The original SIGTERM must match the exit. Both
transports must be reaped and the caller receipt must show no output publication. The original native outcome
and declarations stay in the record.

For an original executor that exited 143 after command start with a durable SIGTERM and both transports verified reaped,
the same operation can accept an independently reviewed working overlay. Use `sourceCoverage.kind: "reviewed-working"`.
Set `commit` to the published counterpart of the one authored commit and supply `working` groups of `{ commit, paths }`
for the published stages covering the tracked and untracked working paths. Supply an empty array if there is no overlay.
The original parent must be an ancestor of the published counterpart's parent, and the authored patch ID and paths must
match. Every covering stage must be in `origin/dev` history and touch each assigned path. Every working path must appear
exactly once, including untracked files captured by the original snapshot. The index must equal the registered authored
tree and the full frozen fingerprint must verify. The reviewer records the semantic coverage in `evidence` before applying the decision.

### Rejected Git publication

If the original executor also proves the publisher exited after rejected pushes,
identify its one retained local journal as `unpublishedGit` with full `ref` and
`commit`. Under the publication lease the command checks the exact frozen
source and journal, matching push and fetch Origin bindings and a fresh exact
Origin observation of absence. Only then may it dispose of the local journal.
An advertised ref, changed journal or unavailable observation keeps the worktree
held. Follow [historical check references](../../CONTRIBUTING.md#historical-check-references)
for ref ownership.
