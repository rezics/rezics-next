# Contributing to REZICS

Start from the [agent instructions](AGENTS.md), assigned outcome and owning module.

## Worktree lifecycle

1. **Branch from current `origin/dev`.** Give each assignment one owner, named branch and linked worktree.
   Shared writers need disjoint files and one integration writer. Give source-isolated checks their own checkout.
2. **Integrate in the task worktree.** Review the handoff, relevant uncommitted work and live `origin/dev`.
   Review the combined behavior even after a clean merge. Coordinate shared conflicts with affected owners.
3. **Verify and commit.** Reuse evidence and check only newly affected interactions or conflict resolutions.
   Release the worktree from writers and checks. Follow-up acceptance can run on published `dev`.
4. **Own publication and closeout.** The task owner publishes directly. Use the landing train when the
   task is registered there. For other tasks, run `bun run worktree:finish <task-branch>` from the clean
   primary `dev` checkout. The command publishes the exact reviewed tip by fast-forward, confirms Origin
   coverage, and removes the task worktree, covered local and published branch refs, and local tracking settings. If the primary
   checkout is in use, run `bun run worktree:finish --no-update-primary <task-branch>` from either checkout.
   This publishes and retires the reviewed task without changing the primary checkout. When Origin `dev` already
   contains the exact tip and Origin has no task branch, local retirement uses only the task's lease. If the task worktree
   is already gone, retry the same command from the primary checkout. Update and review the task branch if
   Origin advances first.
   Goal control-plane releases use the [existing publication procedure](docs/development/delivery.md#checkout-and-landing-discipline).
5. **Record completion.** Record the published commit, outcome and focused checks. Retire task-owned stashes,
   tags, snapshots and recovery refs after verifying coverage and expected old values. Preserve unfinished work
   with its owner and source.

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

A stale controller may still record ownership of a checkout that is already gone. Confirm the original record
verifies remote cleanup and a reaped transport, has no declared returns, and either verifies source or records
source rejection against verified prepared inputs. Confirm the checkout and Git registration are absent. Retire
the fully covered Origin source ref through the same procedure and keep the original controller record unchanged.

For an older slot-take failure, the original controller may have recorded the host and run before recording a local
transport PID. Review the exact producer bound to that invocation. The recorded failure must occur before native
command admission, after the producer awaited the failed slot-take transport. Verify cleanup separately for the
original host and run using its bound host configuration. Retire the Origin source ref once the published source
covers its entire tree and parent histories, all linked checkouts and Git registrations are absent, and no linked
invocation has declared returns, a publisher journal, a prepared execution or a live source consumer. Keep the
original controller record and its unknown native outcome.

Before using `git worktree remove` on a reviewed historical checkout, call
[`prepareCheckGitCacheForWorktreeRemoval`](scripts/check-git.ts) with its absolute path. The helper makes
owned generated snapshot-cache directories removable. `worktree:finish` already calls it.

Delete a local ref with its expected old object using `git update-ref -d`. For Origin, use an explicit
`--force-with-lease=<ref>:<old-id>` and the deletion refspec `:<ref>`. Verify the live result and record
the evidence without making an archive or changing a check verdict.
