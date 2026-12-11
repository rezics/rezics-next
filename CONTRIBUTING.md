# Contributing to REZICS

Start from the [agent instructions](AGENTS.md), assigned outcome and owning module.

## Worktree lifecycle

1. **Branch from current local `dev`.** Confirm it includes the advertised Origin `dev` before starting.
   Give each assignment one owner, named branch and linked worktree.
   Shared writers need disjoint files and one integration writer. Give source-isolated checks their own checkout.
2. **Review in the task worktree.** Review the handoff, relevant uncommitted work, local `dev` and live Origin.
   Review the combined behavior even after a clean merge. Coordinate shared conflicts with affected owners.
3. **Verify and commit.** Reuse evidence and check only newly affected interactions or conflict resolutions.
   Release the worktree from writers and checks. Follow-up acceptance can run on published `dev`.
4. **Land on local `dev` and publish that commit.** Use the landing train for registered tasks. For other tasks,
   run `bun run worktree:finish <task-branch>` from the primary checkout or the nominated task worktree.
   The command waits for the dev lane within the configured directory lease deadline, then checks current local
   and Origin `dev`. If the wait expires, the task remains available to retry. When Origin has advanced beyond
   the reviewed tip, integrate and review the new base before publishing.
   The command advances local `dev` to the exact reviewed tip before pushing that commit to Origin. Disjoint
   edits in the primary checkout can stay in place. If incoming changes overlap local edits, finish or move
   those edits first. If the push fails, retain the local integration and task branch for retry.
   After Origin confirms coverage, the command removes the task worktree, covered branch refs and local
   tracking settings. `--no-update-primary` is only for local cleanup when Origin already contains the task
   and has no task branch. If the task worktree has already closed, retry from the primary checkout.
   For manual publication, push `dev` from the same repository after the local merge. Install the optional
   [local pre-push guard](scripts/check-local-dev-push.sh) in the Git hooks directory to reject other dev tips.
   If the repository already has a pre-push hook, have it run both checks on the same ref updates.
   Goal control-plane releases use the [existing publication procedure](docs/development/delivery.md#checkout-and-landing-discipline).
5. **Record completion.** Record the published commit, outcome and focused checks. Retire task-owned stashes,
   tags, snapshots and recovery refs after verifying coverage and expected old values. Preserve unfinished work
   with its owner and source.

Use [development commands](docs/development/README.md#commands) for local setup and
[check selection](docs/development/verification.md#check-selection-and-failures) for the affected boundary.
Keep maintained release pointers and the read-only legacy references.

## Codex worktree list closeout

Record the exact checkout path and owning Codex chat when attaching a task worktree. In the owning
chat, remove the matching worktree attachment during closeout and refresh the attachment list. This
also applies when a checkout has already been deleted. Keep the chat and unrelated attachments.
If Git closeout is interrupted, use the recorded task branch and checkout path to resume it.

Confirm that the exact checkout path is absent from disk and from `git worktree list --porcelain`.
Use Git worktree removal for linked checkouts so Git clears the registration. If a checkout was
already deleted outside Git, review `git worktree prune --dry-run --expire now --verbose` before
pruning. Apply the prune only when every reported entry is confirmed deleted. A completed check
or a covered commit still needs its own checkout closeout.

## Historical check references

Native checks use direct transfer by default. Use the [check custody protocol](scripts/README.md#trusted-check-run-settlement)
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
