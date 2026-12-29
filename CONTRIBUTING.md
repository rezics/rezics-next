# Contributing to REZICS

Start from the [agent instructions](AGENTS.md), assigned outcome and owning module.

## Worktree lifecycle

1. **Branch from current local `dev`.** Confirm it includes the advertised Origin `dev` before starting.
   Give each assignment one owner, named branch and linked worktree.
   Shared writers need disjoint files and one integration writer. Track [temporary checkouts](#temporary-checkouts) with their parent task.
2. **Review in the task worktree.** Preserve [deliverables](#deliverables) before releasing the checkout.
   Review the handoff, relevant uncommitted work, local `dev` and live Origin.
   Review the combined behavior even after a clean merge. Coordinate shared conflicts with affected owners.
3. **Commit and hand off.** Follow [maximum efficiency mode](docs/development/delivery.md#maximum-efficiency-mode).
   Give the manager the revision and any unresolved conflicts. Release the worktree from writers and checks.
4. **Land on local `dev` and publish that commit.** Run `bun run worktree:finish <task-branch>` from the primary checkout or the nominated task worktree.
   The command waits for the dev lane within the configured directory lease deadline, then checks current local
   and Origin `dev`. Each `git ls-remote` lookup has a 15-second timeout and retries once on timeout.
   If the lease wait or both lookups time out, the task remains available to retry. When Origin has advanced
   beyond the reviewed tip, integrate and review the new base before publishing.
   The command advances local `dev` to the exact reviewed tip before pushing that commit to Origin. Disjoint
   edits in the primary checkout can stay in place. If incoming changes overlap local edits, finish or move
   those edits first. If the push fails, retain the local integration and task branch for retry.
   After Origin confirms coverage, the command removes the task worktree, covered branch refs and local
   tracking settings. `--no-update-primary` is only for local cleanup when Origin already contains the task
   and has no task branch. If the task worktree has already closed, retry from the primary checkout.
   For manual publication, push `dev` from the same repository after the local merge. Install the optional
   [local pre-push guard](scripts/check-local-dev-push.sh) in the Git hooks directory to reject other dev tips.
   If the repository already has a pre-push hook, have it run both checks on the same ref updates.
   After a push, review [changed cases and broken references](docs/development/delivery.md#reuse-a-decision),
   stale registrations, owner gaps, [imports and old exceptions](docs/architecture/README.md#changing-a-boundary),
   [migrations and installers](docs/development/checks/evidence.md#evidence-and-repair) and
   [size changes against budgets](docs/development/documentation.md#budgets) for edited guides and their directories.
   These notices use the published revision outside both leases. Follow any hits with the owner.
5. **Record completion.** Record the published commit, outcome and whether any checks ran. Retire task-owned stashes,
   tags, snapshots and recovery refs after verifying coverage and expected old values. Preserve unfinished work
   with its owner and source.

Use [development commands](docs/development/README.md#commands) for local setup and
[check selection](docs/development/verification.md#check-selection-and-failures) for the affected boundary.
Keep maintained release pointers and the read-only legacy references.

## Deliverables

When someone will reopen, import or update a result, give them a durable copy.
Keep product decisions, [research evidence](docs/development/documentation.md#research)
and public examples with their owners here. For a private report, demo, workbook or
dataset, use the `deliverables` repository beside the **primary** checkout. From a linked
worktree, locate the primary checkout with `git worktree list --porcelain`. Public builds,
documentation and development must work without access to the private repository.

1. Find the existing topic in the private catalogue. Follow its repository instructions.
   Review the selected files for rights and disclosure, including embedded data and file
   metadata. Exclude credentials, private infrastructure, recovery inputs and raw runs.
2. Save the usable result, required editable inputs and reproduction steps together.
   Identify the source revision and any missing dependencies. Update the catalogue and
   verify the result outside the task workspace. Give the recipient the stable path.
3. Before removing an original, confirm the saved copy is recoverable and check existing
   links. If publication is blocked, keep a durable local copy and report what remains.

Clean only released scratch. Preserve active work, local state, [check evidence](docs/development/checks/evidence.md#evidence-and-repair)
and managed snapshots. Never bulk-upload or purge `.temp/`.

## Temporary checkouts

Use a named task branch for ongoing experiments, including performance research. Reserve detached
HEAD for disposable runs against a fixed revision. If a trial needs edits that will outlive the run or
a commit, pause writers and create a branch at the current HEAD before continuing. Verify the revision,
index and working changes stayed intact. Keep managed frozen snapshots under the runner’s control.

The person or command creating an isolated check, benchmark or replay owns its cleanup. Record the
parent task, purpose, exact path and starting commit when creating it. Keep results outside the checkout
and reuse an idle checkout for repeated runs when the required source and isolation match.

- For ad hoc runs, arrange cleanup before starting the run. Use a `finally` block or shell exit trap
  for success, failure and cancellation. On restart, revisit interrupted runs before creating replacements.
  Stop writers, inspect staged, unstaged, untracked and ignored files, and review detached commits.
  Integrate outstanding product work and retain required evidence with its owner. Follow the
  [historical checkout removal procedure](#historical-check-references) for a released checkout.
- For managed checks, record the invocation ID, any custom state directory and the preparation descriptor path.
  Use [snapshot maintenance](scripts/docs/snapshots.md#bounded-snapshot-maintenance)
  and the original run's settlement commands. Resolve abandoned preparations through cancellation
  and reconciliation. Preserve frozen inputs while the runner requires them for cleanup or returns.
- At task closeout, compare the recorded paths with `git worktree list --porcelain`. Include detached
  checkouts outside the branch directory. For each retained path, record its owner, reason and next
  release action in the handoff. Recheck those paths when the hold clears. Before removing the parent
  checkout, reconcile interrupted preparations while the original candidate path still exists.

## Codex worktree list closeout

Record the owning chat when attaching a worktree. When releasing it, remove its exact attachment in
that chat and refresh the list. Resume interrupted Git closeout using the recorded branch and path.
Confirm that the checkout is absent from disk and the Git worktree list. For directories already
deleted outside Git, review `git worktree prune --dry-run --expire now --verbose` and prune only
when every proposed removal is confirmed obsolete. Existing directories require separate closeout.

## Historical check references

Native checks use direct transfer by default. Use the [check custody protocol](scripts/docs/handoff.md#trusted-check-run-settlement)
for frozen workspaces and existing publisher journals. Keep original check results in their own records.

For source maintenance of a retired publisher, start with the live Origin ref advertisement.
Confirm the maximum run lifetime has elapsed and exclude exact publication holds and refs with a live
source consumer. Verify the candidate's full tree and parent histories are covered by published `dev`.
For redundant transport aliases of still-open work, confirm an existing original ref retains the complete
tree and parent histories and keep that source with its owner. Recover any unique outstanding change
before removing its final source ref.

A stale controller may still record ownership of a checkout that is already gone. Retire its fully covered
Origin source ref when the linked checkouts and Git registrations are absent and no publisher journal,
prepared execution, declared return or live consumer still needs the ref. Retain original controller records,
including unknown native outcomes and unresolved cleanup. When remote resources or a frozen checkout still
need closeout, follow the separate check custody protocol using the original host and run.

Before using `git worktree remove` on a reviewed historical checkout, call
[`prepareCheckGitCacheForWorktreeRemoval`](scripts/check-git.ts) with its absolute path. The helper makes
owned generated snapshot-cache directories removable. `worktree:finish` already calls it.

Delete a local ref with its expected old object using `git update-ref -d`. For Origin, use an explicit
`--force-with-lease=<ref>:<old-id>` and the deletion refspec `:<ref>`. Verify the live result and record
the evidence without making an archive or changing a check verdict.
