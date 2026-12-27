# Can a writer recover two revisions of one Markdown chapter?

[Current contract](../../products/applications/local-editor.md#when-another-program-changed-the-file)

**Use Local Editor for two known readings of one open manuscript.** A writer
can keep the second of two identical lines, take a correction from disk ten
pages later and inspect the result before changing Source. Keep a version
control client for branch history and a sync tool for discovering copies
on other devices.

## The decisions other editors offer

The following observations come from public help pages and the named source
revisions. They describe different starting conditions. No account, installed
plugin or live sync service was used.

**A stale save in VS Code.** The MIT-licensed
[Code OSS save handler](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/contrib/files/browser/editors/textFileSaveErrorHandler.ts#L114-L144)
offers comparison or overwrite when the file is newer. A separate
[Git merge workflow](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
lets a reviewer choose between incoming and current passages, edit the result
and complete the merge. A rebase can change what each side means. Here the
writer arrived from Save with one open file. Label each passage by its source,
keep the result review and omit overwrite, staging and commit.

**A second device in Obsidian.** The
[Sync guide](https://obsidian.md/help/sync/troubleshoot#Conflict%20resolution)
describes a per-device choice since 1.9.7. Markdown changes normally merge
automatically, with possible duplicates or formatting errors. Another setting
keeps a separate conflict file for manual review. Local Editor has no device
inventory. Use the already selected file and let the writer decide before
combining the two readings.

**Two open-source approaches to Markdown copies.** The MIT-licensed
[File Diff commands](https://github.com/friebetill/obsidian-file-diff/blob/d566ded402f72e1508f33b640d6f96d7c32c9a00/src/main.ts#L20-L103)
distinguish viewing from merging and can step through Syncthing conflicts.
[Conflict Resolver 0.1.6](https://github.com/toropanov/obsidian-conflict-resolver/tree/66b67d0a67454281914aededbd76683bfd36417e)
(MIT) groups copies. Its [line comparison](https://github.com/toropanov/obsidian-conflict-resolver/blob/66b67d0a67454281914aededbd76683bfd36417e/src/diff.ts#L33-L70)
uses a longest common subsequence matrix. Its [group operation](https://github.com/toropanov/obsidian-conflict-resolver/blob/66b67d0a67454281914aededbd76683bfd36417e/src/main.ts#L123-L127)
writes the resolved original and trashes copies. Take the explicit passage
decisions. A folder scan, a whole-file matrix and permission to remove a
sibling file would each exceed a constraint of this visit.

## One chapter, two decisions

In a synthetic chapter, lines 4 and 5 both read `The bells rang.`. The writer
adds `二度目 🔔` to line 5. A second editor revises a letter on line 11 from
“wrote” to “whispered”. Saving the whole draft under a new name protects the
writer but loses the correction from the new copy. Searching for the first
matching sentence to apply a patch risks changing line 4.

1. From **Save → Compare**, check line 5 and choose **Keep mine**. Move to
   the letter and choose **Use disk**. In a narrow window read the stacked
   passages and check both line labels.
2. In **Review draft**, visit both choices in the result. If a reading looks
   wrong, go back to that change. Cancel leaves Source and its selection alone.
3. Let the second editor replace “whispered” with “asked” before acceptance.
   The file check stops the edit. Reopen comparison, review “asked” and apply.
   **Back** returns to the writing position. **Undo** recovers the earlier draft.
4. **Save a Copy** needs an unused name. The new file contains both the
   addition on line 5 and “asked”. The original still has two identical lines.

This example used the mounted renderer with synthetic files and a local bridge
to the Rust file operations. It covers mixed line endings, a byte order mark
and an occupied destination. Native dialogs and cross-device sync lie outside
that evidence.

## Where the recommendation changes

Suppose the writer changes the date on the first line of a two-line quotation
and a reviewer corrects the attribution on the next. With no unchanged line
between them, the two readings can occupy one replacement. **Keep both**
preserves both entire quotations in order. Publishing that result would double
the quotation. Edit it in Source before saving. If the requirement is to infer
each person's contribution and combine only independent edits across a branch,
use a three-way merge with a known common ancestor.

The [comparison worker](../../../apps/local-editor/src/manuscript-changes.ts)
bounds line indexing and edit distance. The [review](../../../apps/local-editor/src/reviewed-draft.ts)
uses its complete ordered ranges, builds one result in a linear pass, then
renders at most one 32,768-unit page of it at a time. Each decision points
into that result even when an earlier insertion moved it. Acceptance adds
one bounded read of the active file and a serialization of the proposed edit.
The host retains its original save guard. A later write can still change the
file, so the recovery path ends with a new copy.
