# Contributing to REZICS

Start from the assigned outcome and its owning module. Use English for code, documentation, and commits.
Keep task and ticket IDs in commit messages and use `.temp/` for temporary files.

## Worktree lifecycle

1. **Start from published `dev`.** Give each independent assignment one owner, one named branch, and one
   linked worktree from current `origin/dev`. Share a worktree within an assignment only when writers
   have distinct file ownership and one integration writer. Use the primary checkout for integration.
   Give checks that require source isolation their own checkout.
2. **Integrate the actual work.** Read the commits, staged and unstaged changes, relevant untracked files,
   and handoff. Resolve overlaps in the owning modules. Bring each intended outcome into `dev` or identify
   the published commit and entry point that already deliver it. The original worktree and branch hold
   unfinished work until their named owner can complete it.
3. **Verify and publish.** Check the combined candidate at the smallest relevant boundary and reuse
   matching evidence. Publish `dev` and confirm the live Origin head. If the primary checkout is occupied,
   integrate in an isolated checkout and fast-forward the primary after the overlapping edits land.
   Goal control-plane releases follow their [main-branch landing procedure](docs/development/delivery.md#checkout-and-landing-discipline).
4. **Close the assignment.** Record the published commit, covered outcomes, and focused check. Once the
   worktree is clean and released by its writers and checks, remove it, its local and published task
   branches, and its temporary stashes, tags, snapshots, and recovery refs. Check the expected old value of
   every ref another actor could advance, then verify removal. The published history retains completed
   work. Keep an open item's next action with its original source, without creating a backup or archive.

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
