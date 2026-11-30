# Contributing to REZICS

Start from the assigned outcome and its owning module. Use English for code, documentation, and commits.
Keep task and ticket IDs in commit messages and use `.temp/` for temporary files.

## Worktree lifecycle

1. **Start from published `dev`.** Give each independent assignment one owner, one named branch, and one
   linked worktree from current `origin/dev`. Share a worktree within an assignment only when writers
   have distinct file ownership and one integration writer. Integrate in the task's worktree.
   Give checks that require source isolation their own checkout.
2. **Review and integrate the changes.** The assigned owner reads the changes on both sides, including
   relevant uncommitted work and the handoff. Reconcile the intended behavior with live `origin/dev` in
   the task branch and review the combined result, including clean Git merges. Coordinate with the
   affected owners on shared conflicts or contracts.
3. **Reuse evidence.** Commit the intended changes and release the worktree from its writers and checks.
   Use existing evidence and review to justify the combined result. Scope any additional check to a changed
   interaction or conflict resolution that needs it. Follow-up acceptance can run on published `dev`.
4. **Own publication and closeout.** The task owner publishes directly. Use the landing train when the
   task is registered there. For other tasks, run `bun run worktree:finish <task-branch>` from the clean
   primary `dev` checkout. The command publishes the exact reviewed tip by fast-forward, confirms Origin
   coverage, and removes the task worktree and its covered local and published branch refs. Run the same
   command to retry an interrupted closeout. Update and review the task branch if Origin advances first.
   Goal control-plane releases use the [existing publication procedure](docs/development/delivery.md#checkout-and-landing-discipline).
5. **Record completion.** Record the published commit, covered outcome, and any focused check. Retire any
   remaining task-owned stashes, tags, snapshots, and recovery refs after verifying coverage and their
   expected old values. Keep unfinished work with its original owner and source until it is ready to land.

Use [development commands](docs/development/README.md#commands) for local setup and
[check selection](docs/development/verification.md#check-selection-and-failures) for the affected boundary.
Keep maintained release pointers and the read-only legacy references.

## Historical check references

Native checks use direct transfer by default. Use the [check custody protocol](scripts/README.md#trusted-check-run-settlement)
for frozen workspaces and existing publisher journals. Keep original check results in their own records.

For source maintenance of a retired publisher, start with the live Origin ref advertisement.
Confirm the maximum run lifetime has elapsed and exclude exact publication holds and refs with a live
source consumer. Verify the candidate's full tree and parent histories are covered by published `dev`.
For redundant transport aliases of still-open work, confirm an existing original ref retains the complete
tree and parent histories and keep that source with its owner. Recover any unique outstanding change
before removing its final source ref.

Delete a local ref with its expected old object using `git update-ref -d`. For Origin, use an explicit
`--force-with-lease=<ref>:<old-id>` and the deletion refspec `:<ref>`. Verify the live result and record
the evidence without making an archive or changing a check verdict.
