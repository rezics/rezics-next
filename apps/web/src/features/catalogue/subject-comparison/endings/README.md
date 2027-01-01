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

Save explicitly in this browser, including offline. Each signed-in account has a separate device
copy. Guests share a browser slot. Anyone with access to the browser profile may read device
storage. Compare checks the previous value and reads back each write. Inaccessible storage leaves
the draft in memory.

### Continue on another device

On either page open **Ending guides** to check status, pause or resume on this device.
Sync starts automatically for the signed-in account’s existing saved shortlist, private guides,
cited sources, checklists and preferences. Guest and other account copies stay separate. Saving
updates the device first. While enabled, the [account control](../../../../account-sync/index.tsx)
syncs saved changes and deletions automatically, including on return or reconnect. Check its status
before switching devices. **Clear** on the shortlist removes saved entries and preferences and
syncs those deletions when enabled. **Stop on this device** leaves its local copy in place.

Each [title](sync.ts) has its own document keyed by Subject ID. Keep release choices, routes and
their exact checklist positions together. Preferences travel separately, with no document for
defaults. Adding a title from Compare, the picker or a guide file assigns it the next position.
Updating a title preserves its position. Concurrent additions at the same position sort by Subject ID.
The public address, previews, unsaved edits and spoiler disclosures never enter these documents.
A clean shelf reopens concealed after incoming changes and checks public identity again.

An open edit stays in place. Save combines changes to different titles. If the same title or
preferences changed, confirm **Use my changes** to replace the overlapping edits, or **Discard and
reload** to return to the saved shelf. Another change invalidates the replacement decision.
If two already saved copies disagree, open **Review changes** in the account control. Compare the
device and account versions before keeping one. Compare the active release and route numbers and each changed checklist separately.
Matching totals can hide progress on different routes. Rule conflicts name the affected preferences.
Summaries flag different guide content without displaying guide text or verdicts.

[HTML Web Storage](https://html.spec.whatwg.org/multipage/webstorage.html#webstorage) warns that
separate windows cannot assume a storage lock. Following the [Web Locks editor example](https://www.w3.org/TR/web-locks/),
account saves and incoming updates take the same exclusive lock for that device key. Recheck the
current reader and expected data inside the lock. Browsers without Web Locks retain local saving
only. Validate every document against the shelf model and the 1 MiB UTF-8 limit before syncing.
A large shelf can span several documents. An oversized title stays intact on the device and blocks
sync until the reader reduces it. Save a copy of a release before removing it.

### Follow and exchange a guide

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
