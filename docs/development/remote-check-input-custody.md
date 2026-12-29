# Remote check input custody

To diagnose an input mismatch, identify which inventory failed. A caller requesting generic source
evidence must supply both the frozen source fingerprint and the per-file manifest.

- **Frozen candidate source.** Before `bun install`, the verifier checks manifest shape and bounds,
  compares uploaded paths to the manifest and recomputes the fingerprint. It covers root-relative paths,
  modes, file contents, symlink targets, empty directories, deletions, `HEAD` and the index tree.
- **Prepared inputs.** After frozen install and all declared preparation commands, the verifier records
  every eligible file and symlink, including generated inputs, by path, mode, kind, size and digest.
  The 50,000-entry upload limit is separate from the
  [prepared limits](../../scripts/check-prepared-input-bounds.ts) of 98,304 entries and 1 GiB.
  File reads must preserve identity and size without following links.

Both inventories exclude validated run controls and skip `.git`, `.temp` and `node_modules`.
Source traversal also skips build outputs. Never skip a file solely because it is hidden or shares a control's basename.

## Exact producer namespace

Use `REMOTE_CHECK_PRODUCER_CONTROL_FILES` and `REMOTE_CHECK_PRODUCER_CONTROL_DIRECTORIES` in
[remote-check.ts](../../scripts/remote-check.ts) for the exact run-root paths shared by manifest
preflight, both verifiers, installer cache inventory and base refresh. Run scratch is separate
(`.temp/check-host` and `.temp/node-compile-cache`).

Reject upload paths equal to, above or below any reserved control or scratch path before transfer,
even without generic evidence. Check manifest entries and deletions before staging and again remotely.
Before pinned Bun and source verification, `refreshBaseScript` strips those exact paths from the staged
copy of the upload and atomically publishes the reusable base.

## Lifecycle and ownership checks

Both verifiers reject malformed, foreign or out-of-stage controls. The current UID must own the run
directory, controls and cache contents. Group and other write bits must be clear. Control files must be
regular, singly linked and within their individual byte limits.

1. **Frozen source.** Transport, admission and the wrapper maintain an empty `.alive`. Admission writes
   `.remote-check-slot-count` (1–50,000). The lifetime monitor durably writes the
   [supervisor identity](check-host-recognition.md#producer-handoff) to `.remote-check-supervisor`
   before starting the shell. Both verifiers check host, run, UID, positive PID, matching process group
   and numeric start tick. The sole reserved directory, `bun-runtime-transpiler-cache`, may appear during
   runtime verification and grow during preparation. It permits only bounded regular files and directories.
2. **Prepared inputs.** Require the same markers plus the preparation supervisor's `.preparation-started`
   (host, run, deadline and bounded timeout). Source verification also checks it if present. Require
   the installer's `preparation-install.json` cache and package receipt and empty `.bun-install-complete`.
3. **Command and cleanup.** Once prepared inputs are recorded, the wrapper writes `command-started`
   and later `.command-result`. The command can record phases in `command-phases.tsv`.
   `.resource-terminal-ready` and `.resource-terminal-sampled` coordinate final sampling. The monitor
   keeps live `physical-resources.json` in the receipt directory, writes the terminal copy in the run
   root and publishes `exit-status` after cleanup.

Both verifiers reject terminal controls, reserved temporary `.pending` siblings and failure reports
(`preparation-status.json`, `run-lifetime-status.json`, `.owned-cleanup-incomplete.json` and
`.owned-resources-incomplete.json`).

## Evidence and limits

The caller receives the [prepared-input receipt](check-host-recognition.md#prepared-input-transport)
as physical evidence and finalizes it only when settling the whole run. Calls without generic evidence
retain native outcomes, declared returns and cleanup.

The [input fixtures](../../scripts/remote-check-inputs.test.ts) run both generated Python verifiers on
private trees and check shell order. Counting the liveness, slot and supervisor markers as source
reproduces the original mismatch. Source changes and collisions fail. Updating valid controls leaves
the prepared digest intact. Editing `generated/prepared.json` changes it.

The verifier fixture uses no systemd, SSH, Docker, compiler, real preparation, process scan or signals.
It cannot establish physical host behavior or explain a historical no-check-host 75 result.
