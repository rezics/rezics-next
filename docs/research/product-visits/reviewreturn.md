# Was the ferry due at seven?

[Current contract](../../products/applications/local-editor.md#when-another-program-changed-the-file)

A writer accepts a correction to the arrival time. Before deciding the
departure time, she needs to reread the previous paragraph. Looking up the
keeper’s signal should cost her one trip to Source. She should also be
able to cancel the comparison and throw away both decisions.

## Where other editors keep a decision

[Meld’s file comparison](https://meldmerge.org/help/file-mode.html) keeps
editable files side by side, updates differences during editing and saves
the focused file. A reader can check the context without closing the
comparison. That is a good reason to use Meld when the task involves
editing several files independently. Local Editor has one writable draft.
At 560 × 400 the two panes show only a few lines on either side of a
change. Keep the panes for comparing the wording and use Source to read
farther in the draft.

[VS Code’s merge guide](https://code.visualstudio.com/docs/sourcecontrol/merge-conflicts)
distinguishes inspecting the result after each choice from completing the
merge. Its unresolved count helps the reader decide whether the work is
done. In the MIT-licensed Code OSS implementation, the
[merge model counts unhandled ranges](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/contrib/mergeEditor/browser/model/mergeEditorModel.ts#L137-L147).
When [recording a decision](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/contrib/mergeEditor/browser/model/mergeEditorModel.ts#L445-L476),
it requires a current model and a range belonging to that instance. Borrow
that restriction. A position such as “change 2” alone cannot identify a
passage after an edit. Here the count describes choices still awaiting a
separate review and application.

These observations come from public manuals and source. They do not
establish what an installed competitor remembers across restarts.

## One decision, two trips

Start with the same synthetic Markdown file in two editors.

| Passage | Last saved | Draft | File on disk |
| --- | --- | --- | --- |
| Arrival, line 5 | six | eight | seven |
| Departure, line 13 | noon | midnight | dusk |

1. Save the competing text first. In Local Editor try **Save**, choose
   **Compare**, then **Use disk** for the arrival. Press **Right**.
2. Choose **Go to Source** to read about the signal on the previous lines.
   In the original visit, opening Compare again put the writer on line 5
   with zero choices. The jump had unmounted the only copy of the decisions.
3. With the paused review, **Resume comparison** returns to line 13.
   **Left** still shows **Use disk** selected for line 5. Choose **Keep
   mine** for the departure, then inspect the result. **Apply to Draft**
   gives seven and midnight. One Undo restores eight and midnight.
   The competing file still says seven and dusk.

Now change the disk wording from *seven* to *nine* during the trip. All
line numbers and the number of changes remain the same. Replaying “Use
disk” would accept nine without the writer ever seeing it. The new
comparison starts with zero choices. Even if the file changes only
**after** return, Apply checks again and can refuse the result.

## What survives

Only **Go to Source** from a comparison with choices can leave a
[paused review](../../../apps/local-editor/src/comparison-return.tsx).
One open visit retains the existing bounded ranges, choice map and current
index with their original inputs. Ordinary reading costs no file reads.
An explicit return uses the existing read-only check for the active handle.
The same draft, saved text, file contents and conflict must still agree.
Cancel during that check prevents a late response from reopening the
comparison. Closing the app drops the review.

The local visit used the desktop renderer in Chromium and synthetic files
through a temporary adapter at the Tauri command boundary. It exercised
the wide and minimum windows and a narrower stress layout. Native file
locking and the installed WebView were outside the visit.
