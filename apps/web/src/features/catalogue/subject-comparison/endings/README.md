# A shortlist and a walkthrough

Open **Find a story for me** at `/catalogue/compare?story=find` to check selected finished stories.
Open **Routes and endings** at `/catalogue/compare?story=routes` to work through a guide. Both start in
[Compare](../../README.md#comparing-two-entries). The public address may carry its ordinary first or
second Subject ID. A global game overview can start with one work. Add titles via the same name,
ISBN, site link or ID lookup. Compare reopens each selection through its anonymous Global overview.
A failed or redirected read withholds that entry’s guide and result until a successful retry.
The shortlist covers only the selected titles.

## Decide without borrowing facts from another ending

Open a guide deliberately. Write the exact release and continuity, its completion status and whether
the account covers every ending. Add one feasible route and ending at a time with its author and
source. Record disagreements with both sources and mark the disputed answer. These are reader
claims. The catalogue supplies identity only. When a release has its own catalogue record, pick it
directly. A typed edition description alone cannot prove a catalogue relationship.

The [rule](model.ts) first requires a finished story. Ongoing stories miss that requirement. An
unknown or disputed completion stays unresolved. Requiring a fact needs an explicit yes. Excluding
one needs an explicit no. The optional rule for open endings accepts continued cohabitation in place
of an explicit relationship. It leaves the two observations separate.

1. Check every hard condition on **one path**. A proven failure rules that path out. A remaining
   dispute asks for review. Any other missing hard answer keeps it unknown.
2. For at least one ending, one qualifying path suffices. For every ending, a single failure suffices
   to rule it out. The reverse conclusions require complete coverage. Never merge two partial paths.
3. Rank qualifying titles by the number of preferred facts on the best qualifying path for “at least
   one”, or the lowest such number for “every”. Ties retain selection order. In ranked mode a positive
   delta shows how many other titles would qualify without that one condition. Undo restores the last
   edit before saving.

Hidden mode derives no verdict, rank or condition delta. Verdicts require a separate choice and leave
selection order intact. Opening a specific guide discloses its claims, paths, sources and choices.
Reopening the workspace or returning from a hidden tab starts concealed. Public identity reads start
again after suspension.

## Show only the next choice

In **Routes and endings**, choose [Step by step](next-choice.tsx) beside a title with a guide.
Check the release and route numbers against the guide author’s instructions. Import selects the
first route of that release. To switch routes or read prerequisites, open the full guide with
**View or write guide · spoilers**. It reveals the endings. Switching between the two tasks
closes the guide. An unfinished edit waits behind the same spoiler warning.

**Show next choice** displays one unchecked line. That line can still spoil the story.
**Mark as done** advances the same checklist as the full guide and hides the text again.
An empty route and a finished checklist each explain why there is no next line. Close the view
to use **Undo** for the last change or save in this browser.

The dialog renders the public title, ordinals and progress without inserting release names,
route names, endings, sources, prerequisites or the other choices into the page. Closing it,
switching tasks or suspending the public title read clears the reveal. The guide remains in
memory and, once saved, in browser storage. The view adds no requests or saved fields.

## Save, return and share

Save explicitly in this browser. The key separates the current account from the shared guest slot.
Anyone with access to the browser profile may read device storage. Compare saves only the private
rule, selected IDs, guide data and per-path checklist positions. It checks the former saved value
before replacing it and reads back the written value. A changed or inaccessible store leaves the
draft in memory. Reopen to load another tab’s changes. Clear removes the local copy.

Switch releases and paths in the guide. Check choices in order, or undo the last check. The position
belongs to the selected path. A changed path, prerequisite or sequence resets its position. Removing
a path revokes complete coverage. No action reads or writes a game save, Library session or hosted
chapter position.

Preview one release before downloading its JSON file. It includes the Subject ID, release scope and
all cited paths, including spoilers. Check free text before sharing. Preferences, other titles and
checkmarks stay out. Import verifies the format and public identity before offering Apply. Replacing
the same release requires a fresh decision and resets its checklists. Saving remains separate.

Choose titles for [Rank](../../../../threads/subject-boards/README.md#independent-boards) separately.
The selection starts empty and lists readable titles in alphabetical order, regardless of the verdict.
Download the checked IDs in an editable board and choose **Open board file** in Rank. Each starts
unplaced. Rank owns the new board and resolves its own current previews.

A local agent can use `readGuide(text)` and `compareEndings(guide, rule, disclosure)` from the same
[model](model.ts) with an approved guide and rule. Use the existing Compare reader for public
identity. The model checks the supplied evidence only and has no access to browser storage or private
catalogue data. See the [mounted examples](../../../../stories/catalogue/work-relationships/story-endings.stories.tsx)
for two exclusive paths and an unfinished checklist.

## Cost

A seventh title needs removal or a new selection. Check at most six exact public previews, each using
the [existing Compare read](../query.ts), and one additional preview for a deliberate import. No
catalogue scan, expansion of related releases or progress queries. Per title, hold four scoped guides
with at most twelve cited paths each and sixty choices per path. A fifth release or thirteenth path needs an explicit edit. Keep
one undo snapshot. Bound a file to 512,000 bytes and the saved JSON to 2,500,000 code units. Each
ranking pass visits six questions per path in the selected guide of each title, with at most six more
passes to explain relaxed requirements. Unrelated titles and releases do not affect that cost.
