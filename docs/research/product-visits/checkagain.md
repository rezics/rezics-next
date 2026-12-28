# Stop a file check without losing the review

[Current contract](../../products/applications/local-editor.md#when-another-program-changed-the-file)

A writer has chosen the arrival time in [the ferry chapter](reviewreturn.md)
and paused on the departure. The file is slow to respond. Can she press
Escape to keep writing and come back to the second change later?

## Two ways to lose a choice

In the original 560 × 400 visit, **Resume comparison** showed a file check
with a single focused **Cancel** button. Escape returned to the editor.
The next comparison opened on line 5 with zero choices. The editor had
already handed its only copy of the paused decisions to the waiting dialog.

At desktop width even **Ctrl+S** in Source lost the choice. Save reported
the same conflict, but each reply was a new object. The editor treated a
new reply as evidence of a new file revision. Avoiding Save would hide
the problem and prevent an ordinary save if the conflict had cleared.

## Which operation did the writer stop?

The [GNOME progress guidance](https://developer.gnome.org/hig/patterns/feedback/progress-bars.html)
considers when people need to stop a particular subtask. In
[Code OSS 1.105.0](https://github.com/microsoft/vscode/blob/1.105.0/src/vs/workbench/contrib/search/browser/searchView.ts#L1338-L1372)
([MIT](https://github.com/microsoft/vscode/blob/1.105.0/LICENSE.txt)),
clearing search results empties the result model and cancels work.
Canceling search separately can return focus to the search widget.
That distinction is useful here. Stop waiting and give the writer an
obvious place to try again. A partial search result can still be useful.
A partially verified file cannot support a merge decision.

[Git’s merge manual](https://git-scm.com/docs/git-merge) distinguishes
forgetting a merge with `--quit` from attempting to restore the earlier
state with `--abort`. In [Git 2.49.0](https://github.com/git/git/blob/v2.49.0/builtin/merge.c)
([GPLv2](https://github.com/git/git/blob/v2.49.0/COPYING)), the quit branch
removes the merge state. Local Editor can offer a simpler promise.
Ending a review drops pending choices and leaves both texts alone.
After **Apply to Draft**, Undo owns the edit. These comparisons come
from public documentation and source, without running either application.

## Return to the departure

1. Open the chapter, edit both times and change both on disk from another
   editor. Try **Save**, **Compare**, **Use disk** on line 5, **Right** and
   **Go to Source**. Another Save reporting the same conflict leaves
   *1 of 2 chosen* in the warning.
2. Resume, press **Esc** during the check, then press **Enter** on the
   focused **Resume comparison**. A failed read also allows a return to
   the editor. Only the current attempt can reopen the comparison.
3. With unchanged inputs, the heading takes focus on return. A second
   Enter cannot discard the review. Line 13 still compares midnight and
   dusk. **Left** shows the arrival choice. Return with **Right**, choose
   **Keep mine** and review the result.
4. Cancel the check during **Apply to Draft**. Both choices remain in
   review. A new Apply checks again. With unchanged text it puts seven
   and midnight in Source. A single Undo restores eight and midnight.
   The competing file still contains seven and dusk.

Change seven to nine while the first check is outstanding. There are
still two changes at the same lines. Reusing the first decision would
silently accept nine. A canceled read cannot update the conflict.
The next check starts over with nine visible. A repeated Save that finds
the change ends the pause immediately. Even identical text reported as
a recovery copy must stay available for inspection only.

The [session](../../../apps/local-editor/src/local-session.ts) compares
the complete external text and recovery name for the active file. The
[return check](../../../apps/local-editor/src/comparison-return.tsx) also
requires the same visit, saved text and draft. Stopping a check ignores
its eventual reply. It cannot interrupt an operating system read already
in progress. One bounded comparison stays in memory for this visit.

The local observations used the standalone renderer in Chromium, synthetic
Markdown files and a temporary adapter at the existing Tauri command
boundary. The visit included a narrow stress layout alongside the desktop
and minimum window. Native file locking and installed WebViews were outside
the visit.
