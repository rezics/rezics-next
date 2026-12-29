# Can an owner recover one instruction from a shared note?

[Current contract](../../capabilities/knowledge/objects.md#native-first-loop-contract)

**Use Notes when an owner wants one earlier paragraph back in a private draft.**
Keep a file recovery tool for a deleted local file. Keep an editorial record
when the question is who wrote a particular sentence. The account that saved
the page may have kept somebody else’s words.

## The second bell

A ferry manual once said “Wait for the second bell” at both piers. A collaborator
switches the north pier to a flag, inserts ramp instructions, and changes the
south pier to the first bell. The owner starts a Sunday draft, changes the title
and adds a reminder to bring a torch. Only the south signal needs correction.

A search for the old sentence finds two candidates. The old fourth block is now
the fifth. Taking block four from both versions would replace the south pier
label. Restoring the entire earlier document would lose the ramp and flag.

## What the other products recover

I read the public help pages and tagged source below. The editor actions are
documented or implemented there. I did not sign in to a competitor workspace.

| Entry and choice | Result and return | Decision for Notes |
| --- | --- | --- |
| In [Notion version history](https://www.notion.com/help/duplicate-delete-and-restore-content), an editor picks a page version, reviews highlights and can change how edits are grouped. | Copy particular blocks into the current page or restore the page and revisit history to reverse that choice. The guide limits detailed comparison on mobile and describes highlights as incomplete. | Keep the distinction between a selection and a page. On a phone stack the two saved passages and identify the destination before applying. Avoid putting private text on the clipboard. |
| In [Obsidian File recovery](https://obsidian.md/help/plugins/file-recovery), look up a file in settings, choose a snapshot and toggle the changes view. | Copy into a different note or restore the file. Recovery snapshots are local to the device and depend on the path, even when a vault syncs. | Keep a way to review without changing the document. A local path cannot establish the notebook, the version another writer saved or current access. |
| In BookStack v25.07, the [revision controller](https://github.com/BookStackApp/BookStack/blob/v25.07/app/Entities/Controllers/PageRevisionController.php) pages 50 summaries including the creator. Changes compares the chosen revision’s HTML with its predecessor. | Restore checks update permission. The [page repository](https://github.com/BookStackApp/BookStack/blob/v25.07/app/Entities/Repos/PageRepo.php) saves restored content, refreshes search and references, and records a new revision. The controller redirects to the page. [MIT licence](https://github.com/BookStackApp/BookStack/blob/v25.07/LICENSE). | Preserve the intervening saves and return to the document. Comparing a predecessor misses the ramp if that edit happened later. Compare the chosen save directly with the editor’s base, then let the owner decide whether to save. |

## Complete the visit

1. In the private document open **Saved revisions → Open revision history**.
   Look for the owner’s save on the next page. Check the date and saver.
   **Compare with current** selects the working base even across a page boundary.
   The two selectors remain useful for inspecting any other pair.
2. Follow the differences past the flag. Check both copies of the south
   instruction. **Review paragraph 5** identifies the source and the place in
   the draft. Cancel to leave both alone. **Use in draft** rechecks the saved
   version and returns to the changed passage in Preview.
3. Check the Sunday title, torch reminder, north flag, ramp and tide reference.
   **Save revision** creates a private save. Wait for readback, reopen history
   and compare the collaborator’s version with the new save. The public
   selection still points to the same revision.

This is a local [Web fixture](../../../apps/web/src/stories/content/knowledge/history-paragraph-fixture.ts)
with simulated saves and failures. The [recovery guide](../../../apps/web/src/knowledge/history-recovery.md#recover-one-paragraph)
describes its limits. It supplies no evidence of native concurrency or a released collaboration grant.

## When to change the recommendation

Delete the south paragraph and paste its exact words into a new block under
the north pier. A person can still recognize the sentence and deliberately
copy it, as in Notion. A missing stable identity makes automatic replacement
unsafe. Choose manual editing in that case. The same caution applies to
a footnote whose definition changed elsewhere. A future operation that
recovers the dependency would need to show what happens to its other uses.

The comparison already indexes both bodies. Reuse those identities and index
the draft once. Rechecking one current head on application costs an extra
private read. That cost avoids silently reviewing an obsolete pair and leaves
the final conditional save responsible for a later race. No revision scan,
author directory, clipboard operation or second history store is required.
