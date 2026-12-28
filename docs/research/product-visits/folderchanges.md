# Which Index page should receive the new directions?

[Current contract](../../products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook)

**Compare one changed Markdown file with its confirmed original. Copy only
the local passage the writer chooses.** A separate page is useful for a
fork. It leaves readers of the old page following the old directions.

## What other tools know

These observations come from public manuals and source. I did not sign in
or run a third-party sync.

- [Obsidian Sync version history](https://help.obsidian.md/sync/version-history)
  starts at a specific file, then lets the writer inspect a version before
  restoring it. Its device history and Sync history have different owners.
  Start at the exact path in the returned folder and keep the saved page
  and local file labels visible. A Markdown file has no Sync history here.
- [Joplin conflict handling](https://joplinapp.org/help/apps/conflict/)
  preserves a local conflict copy, installs the remote note and suggests
  comparing the two to retrieve missing changes. That makes sense for two
  replicas of one note. Our import gives the writer a copy, with no
  agreement about which side should win.
- [Notion version history](https://www.notion.com/help/duplicate-delete-and-restore-content)
  separates restoring a page from copying individual blocks into today's
  page. Its guide also identifies a mobile limit on detailed comparison.
  Keep passage reuse separate from replacement and make the two passages
  readable on a phone.
- [Obsidian Importer 3.2.0](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/manifest.json)
  ([MIT](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/LICENSE))
  [distinguishes preserving, skipping, copying, comparing and updating](https://github.com/obsidianmd/obsidian-importer/blob/fa9444a188459f227b07ec121ad03d26bd6b301a/src/format-importer.ts#L153-L178).
  Its timestamp comparison can preserve a newer vault file. An archive
  can acquire a fresh timestamp during extraction without changing any
  words. Use a current head and canonical source comparison instead.

## Return to the actual destination

A writer saves `Start.md`, `North/Index.md` and `South/Index.md`, then
keeps the [completed transfer record](vaultreturn.md). Start links to both
Index pages. Only North changes outside the notebook. Its rendezvous moves
from a wall to a signal house and the buoy check moves from noon to dawn.

The original folder review classified North as changed, excluded it from
reuse and let the writer inspect the local file. The saved side disappeared.
Selecting North again would create a second Index underneath North.
The [comparison](../../../apps/web/src/knowledge/folder-comparison.tsx)
lets the writer read both versions and advance straight to the second
difference. Copying the local line about dawn leaves the meeting place
alone. Open the saved page, check the destination and paste the reviewed
line in the editor. Saving remains a separate editor decision. Existing
live links keep their target. To keep two independent accounts of the
journey, select a separate copy and confirm it in the ordinary import review.

The [reader](../../../apps/web/src/knowledge/folder-recovery.ts) treats
the record as a list of claims. It requires the same account, unshared
notebook and Subject, verified ancestors, current parent membership,
placement, title, revision and a matching fingerprint of the saved
literal paragraphs. The comparison excludes managed references appended
by the importer. It never interprets a Markdown address as an editor link.
A changed file needs a receipt. The earlier recovery rule for identical
text and a missing reply remains available. The record is unsigned. A
match identifies a real page that agrees with the claims, but cannot
prove which file the writer intended. Check the path, notebook details
and actual words. If you create a separate copy, the next transfer record
tracks that copy for this path. Keep the first record to return to the
earlier page.

**Counterexample.** The editor already changed North to forbid landing
after dusk. The new local file still recommends returning in the evening.
Even a matching path and an apparently newer local timestamp would lose
that restriction in an automatic replacement. With a second edited side
the old record can no longer establish the original. Look up the current
note and its revision history independently. A renamed file, a moved or
trashed page, an unverifiable read or a shared notebook likewise cannot
supply this comparison.

## Cost and custody

The initial check keeps the [folder recovery bounds](vaultreturn.md#cost-and-limits).
Entering comparison and opening the editor each repeat the check for
one path, including its ancestors. Each checks metadata and the root
before and after traversing the branch. The traversal costs
at most 512 paged outline reads and at most one acknowledged head per
level for a completed record. No local file body goes to the service
during comparison. Reads cannot freeze subsequent edits or sharing.
The editor reads again under its own access rules.

The [line comparison](../../../apps/web/src/knowledge/folder-differences.ts)
indexes at most 10,000 lines per file. It scans in source order, aligns
unique matching lines and trims equal edges. Repetitions and reordering
can produce one larger passage. Inspect the entire passage before copying.
Only the displayed pair uses the [bounded word comparison](../../../apps/web/src/studio/manuscript-text-diff.tsx).
Large passages remain readable when word highlighting reaches its budget.
Copy uses the system clipboard on request. A failed copy leaves selectable
local text. Closing the review releases the comparison without writing a
browser draft, updating a page or merging two versions.
