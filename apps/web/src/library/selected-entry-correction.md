# Selected Entry correction receiver

The [owner](../../../../docs/capabilities/library/entry-selected-correction.md) defines the native protocol and bounds.
The selection review opens the editor on the shelf. `useSelectedEntryCorrection` keeps the visit alive
when the dialog closes and returns focus to the review action on exit. Opening captures
canonical Subject IDs, incarnations and Entry revisions from current loaded rows, capped at 16. Both field selectors
start at preserve; set requires an explicit nonempty value, clear is explicit null semantics. The existing annotation
UTF-8 byte counter, priority validation and native value readers are reused.

`SelectedCorrection` holds one four-item native page and reads current personal facts for those readable identities.
The original native epoch/position is the confirmation operand. Current readback cannot acknowledge a command.
`server.ts` validates incoming HTTP operands and reuses encrypted private annotation credential custody, bound to
this receiver, the viewer, origin and session. `native.ts` quotes each logical request key exactly once. The native
review, rather than Web, owns per-item annotation request IDs and immutable operands. No annotation writer is copied.

An uncertain confirmation or cancellation retains its exact command and captured sender, including when the browser
loses the Web response. The controller reconciles outstanding commands before cancellation. The review disables
**Cancel remaining corrections** until the reader explicitly retries the original command. **Retry confirmation**
appears beside the affected edition and can perform the edit if the first attempt never arrived. After reconciliation,
cancellation uses the same epoch and retains accepted items. A failed follow-up read keeps the cancellation receipt.
A lost create response has no confirmed edits. Returning can abandon that unused review to native expiry.

Reopen pages to inspect every selected item's outcomes and current native facts. Stale/unavailable items keep native
privacy: a recreated incarnation has no replacement values in its old review. Return and explicitly open another
review from current loaded identities to obtain a fresh epoch. In the shared-field editor, acknowledged confirmations refetch the existing bounded
Entries page without changing URL/filter/order/cursor, and never optimistically reorder or mutate other rows.
The shared departure registry protects drafts and unresolved commands. Source/viewer/admission retirement removes
private values, drafts and callbacks; encrypted sender custody permits same-account token rotation during retry.

Costs: one review page plus up to four addressed personal reads, one native confirmation plus the existing bounded
Entries refresh, or one native cancellation fence plus one page reopen. Memory is bounded to 16 captured identities,
one four-item page/current fact set and one uncertain command. All native admission, note, retention and response
limits remain authoritative. Browser and broader native gates remain controller-owned.

## Ask for priorities

On the tracked shelf, check entries and choose **Suggest priorities** from the selection bar.
On a phone open **More selection actions** first. The [dialog](selected-entry-correction/assistant.tsx)
uses the retained [inventory selection](shelf/README.md#download-a-shelf-inventory) across pages.
Pick up to 16 of those entries. Above 16 the request starts empty. Changing the subset leaves the
shelf checkboxes alone. The separate **Review this page** status command still covers only that page.

**Check selected entries** reopens the original source pages before preparing the request.
The personal assistant can see numbered titles and available edition descriptions, shortened to
256 and 128 characters respectively, entry revisions and the reader's instructions. The original
entry IDs, incarnations, viewer, source filters, cursors and stored annotations stay in Library.
The [projection](selected-entry-correction/priorities.ts) maps each number back into the exact
checked subset in selection order. A new selection needs a new request.

Preview the reply, adjust priorities and skip unwanted values. Replacing a private note needs a
separate checkmark. **Ask again** includes the same entries and checked draft priorities. Edited
notes stay in the browser. The next reply can change proposed priorities but leaves omitted edits,
unchecked fields and chosen notes alone. Closing the request invalidates its ticket here. A copy
already shared remains with its recipient.

**Review changes** checks the included entries again and asks for the ordinary native comparison.
Compare current and intended values before confirming each item. Cancel remaining corrections to
retain accepted work and stop the rest. Cancelling before confirming any item allows **Back to edits**
and a fresh review with the original selection. A lost confirmation uses the same retry and cancellation
rules as the shared editor. The dialog keeps the original read alive while comparing items. Each
confirmation reads back the current personal facts. Returning refreshes the original bounded shelf
once, since replacing that read earlier would retire the dialog while more items await review.

Use the [illustrative story](../stories/library/private-data/shelf-assistant.stories.tsx) for
two same-title editions across the review boundary and a changed source. Its sender is in memory.
In **Interrupted confirmation**, the first confirmation never arrives. Retry the affected edition,
then cancel the other edit and return to the preserved shelf.
The [mapping case](../../tests/shelf-priorities.test.ts) follows a reordered partial reply with
manual edits into a second round and verifies the final native operands.
