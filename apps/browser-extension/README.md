# REZICS Connect

Start with [installation and use](../../docs/browser.md). The side panel and workspace share a build.
Only the panel can request capture. The extension background records a short-lived menu intent for
the invoking window. It never reads the page or stores a transcript. See [Scripts](../browser-scripts/README.md)
for the independently installed user script manager.

## Storybook

Run `task storybook:browser` from the repository root and open the
[REZICS Browser guide](http://127.0.0.1:6011/?path=/docs/overview--docs). The [Web manager](../web/.storybook/README.md)
also lists this catalogue under **REZICS Browser**. Standalone links use local story IDs. Web adds
`browser_` to the same IDs. The published catalogue lives at `/browser/`.

- **Workspace → New tab** starts at the [Research desk](http://127.0.0.1:6011/?path=/story/workspace-new-tab--research-desk)
  in the [Browser shell](../browser/src/workspace/Workspace.tsx). Switch between Coastal archive and Personal.
  Try a [split view](http://127.0.0.1:6011/?path=/story/workspace-layouts--coastal-survey),
  [relink a moved file](http://127.0.0.1:6011/?path=/story/workspace-local-links--moved-file) or
  [reconnect to a server](http://127.0.0.1:6011/?path=/story/workspace-remote-servers--saved-destination).
  Review [agent requests](http://127.0.0.1:6011/?path=/story/workspace-agents--concurrent-requests)
  or collect sources in a [research note](http://127.0.0.1:6011/?path=/story/workspace-knowledge--research-notes).
  The [personal window](http://127.0.0.1:6011/?path=/story/workspace-new-tab--personal-window) shows Vault handoffs.
  The Vault catalogue covers unlocking and editing credentials.
- **Connect** starts with [saved conversations](http://127.0.0.1:6011/?path=/story/connect-side-panel--saved-conversations).
  Try a selection request, open the workspace, import a sample archive, inspect a branch or preview a handoff.
  Choose 320, 390 or 480 pixels for the side panel and 1280 or 1440 pixels for the workspace.
  In the [clip library](http://127.0.0.1:6011/?path=/story/connect-web-clipper--library-tab),
  open Harbor clocks and compare its two sources. In
  [Read later](http://127.0.0.1:6011/?path=/story/connect-web-clipper--read-later),
  switch to Read later, resume the sound walk and open a passage file from another device.
  In [Interrupted reading](http://127.0.0.1:6011/?path=/story/connect-web-clipper--interrupted-reading),
  finish the draft at character 375, return to 446 and try Find passage on the changed Wikipedia example.
  In [Highlights](http://127.0.0.1:6011/?path=/story/connect-web-clipper--highlights),
  find the evening recording, mark the other take in part two and choose which words to copy. In
  [Corrected page](http://127.0.0.1:6011/?path=/story/connect-web-clipper--corrected-page),
  open the June Harbor survey and compare it with the marked May survey.
  Choose the evening occurrence of the repeated sentence. In
  [Interrupted review](http://127.0.0.1:6011/?path=/story/connect-web-clipper--interrupted-review),
  choose Sets and open Pier survey. Retry, remove the missing clip and copy without clipboard access.
- **Scripts** opens the [manager](http://127.0.0.1:6011/?path=/story/scripts-manager--catalogue).
  Compare releases, limit access to selected hosts, inspect a failed registration or edit a draft.
- **Website integration** pairs a local article or store page with the clipper. Select text, change the site
  template, find a quotation or compare editions. The user script examples mount the SDK controls with fixed
  callbacks on the same sample article.

Use fictional inputs. Reload to reset each in-memory device. Tabs, files, connections and agent requests
are simulated. External actions send nothing, request no Chrome permissions and run no user scripts.
The toolbar sets theme and width. Connect uses English. Reading inbox actions, filters and Fic link review also follow
the browser language for Chinese (Simplified and Traditional), Japanese, Korean, German, French and Spanish.

Use the installed [Workspace](../browser/src/workspace/Workspace.tsx), [Connect shell](src/connect.tsx)
and [Scripts manager](../browser-scripts/src/scripts-manager.tsx). Inject host operations through their
service interfaces. Keep sample devices in [Workspace and Connect stories](src/stories/)
and [Scripts stories](../browser-scripts/src/stories/).
Use the [catalogue config](.storybook/main.ts) for review and the extension manifests for packaging.
Check actual browser grants, workers, isolated worlds and external handoffs with the installed clients.

## Panel and library design

Use the shared [Neutral theme and control sizes](../../packages/ui/README.md#control-sizes).
Show the active view and focus separately. Leave room for source and words to distinguish
same-title clips. The library tab adds a sets rail and keeps the queue and reading position.
Scope preview styles to Connect to preserve page typography and highlights.

[Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper) offers
[capture choices](https://obsidian.md/help/web-clipper/capture) and
[highlights alone](https://obsidian.md/help/web-clipper/highlight). In Connect, request a page
read explicitly. Separate the passage from context before saving. Following the
[Zotero batch study](../../docs/research/product-visits/markorder.md#two-ways-to-gather-evidence),
keep reviewed order and distinguish repeated words by their source positions.

In [Account clips](http://127.0.0.1:6011/?path=/story/connect-account-clips--reading-across-devices)
find the evening recording. [Account editions](src/capture/account-clip.ts) use the shared
`connect-library` companion. [Review](src/capture/account-transfer.tsx) rechecks selected
device copies before projecting text. [Edits](src/capture/account-library.tsx) require the
same owner and exact previous value. See [what travels](../../docs/products/applications/connect.md#read-a-clip-on-another-device).

## Working with a selection

In [Conversations](src/library.tsx), **Select all** spans pages. **Manage** reviews saves,
exports and removals. **Compare** takes two records. In the [device library](src/capture/list.tsx),
**Select page** adds that page to an ordered set of up to 32 clips. **Review** opens the set.
Filters keep both selections. Keep the selection bar above its rows and the set directory usable.
**Clear** focuses the conversations heading or clip search.

## Finding saved work

In **Web clipper → Subjects**, enter a term and choose **Search this device**. This action reads saved
conversation titles and sources, clips and private notes on this device. Temporary imports stay in the
view where you opened them. The separate **Look up** action sends the term to REZICS.

When both lists have several matches, switch between **Conversations** and **Clips and notes**.
Each list keeps its own page. Try [Related survey](http://127.0.0.1:6011/?path=/story/connect-web-clipper--related-survey)
with “Coast survey”. Open the Old ferry steps conversation from page two after inspecting the June 1 clip.
The saved link opens one record in a workspace. Returning to Conversations loads the selection inventory.

[Related](src/capture/related.tsx) follows the clip library cursor. Its conversation search walks the
[summary index](src/library-store.ts) by descending save time and ID. A search reads at most 64 summaries
per transaction, yields between reads and stops after finding the next match beyond the 20 shown.
Changing the term cancels the search. Run it again to include newly saved records.

For a long conversation, use [message search](src/message-choice.tsx) when choosing a branch, comparing
replies or preparing context. Browse eight at a time or enter a message number such as `#10`, a speaker
or words from the full message. Search in a preview uses only the reviewed copy and its displayed numbers.
[Late branch](http://127.0.0.1:6011/?path=/story/connect-conversations--late-branch) follows the last of nine alternative
answers back to the original question.

## Ownership

| Change | Entry |
| --- | --- |
| Build and optional capabilities | [Manifest](vite.config.ts) and [packaging](scripts/package.ts) |
| Conversation sources, limits, reading copies | [Archive reader and writers](../../packages/conversation-export/README.md) |
| Selection, current branch and redactions | [Review](src/review.tsx) and [projection](src/projection.ts) |
| Temporary and saved records | [Library](src/library.tsx) and [local store](src/library-store.ts) |
| Context and assessment | [Research](src/research.tsx) and [comparison](src/compare.ts) |
| Private authoring | [Studio delivery](src/studio.ts) and [Web import](../web/src/conversations/editor.tsx) |
| Site adapters and anchoring | [Web clipper](../../packages/web-clipper/README.md) and [tab access](src/capture/browser.ts) |
| Saved clips and sets | [Device store](src/capture/saved.ts), [library](src/capture/list.tsx), [review](src/capture/sets.tsx) and [export](src/capture/export.tsx) |
| One Fic link | [Active tab](src/capture/browser.ts), [review](src/capture/fic-transfer.tsx) and [accepted addresses](../../packages/operations/src/fic-source.ts) |
| Work discovery | [Subject lookup](src/capture/subjects.tsx), [local results](src/capture/related.tsx) and [public discussions](src/discussions.tsx) |

Keep reusable data work independent of Chrome. A new provider format belongs in the archive reader or
[Document importer](../../packages/document/src/conversation-import.ts). To recognize a work on a new
site, add a SiteAdapter to [sources](../../packages/web-clipper/src/sources.ts). Constrain the host and
path, return a stable identifier and cover a lookalike host. A candidate is always a reader decision.

## Take a story link to Fic

Follow the [reader steps](../../docs/products/applications/connect.md#take-a-story-link-to-fic)
in the [side panel](http://127.0.0.1:6011/?path=/story/connect-fic-link--review).
Choose **Link for Fic** and compare the download receipt with the Web address.
In [Changed address](http://127.0.0.1:6011/?path=/story/connect-fic-link--changed-address)
the source moves from chapter eight to nine. In **Same Link In Another Tab**
only the tab changes. Both require a new review.

The side panel asks the existing `activeTab` grant for one tab on the
reader’s command. [`ficTab`](src/capture/browser.ts) admits the raw address
through `ficSourceLink` and Connect’s source exclusions. Keep the normalized
address, window and tab together in memory. Never invoke the page reader,
strip parameters, inspect a title, contact a site or keep a clip for this action.

On **Download link file** read the active tab again. Reject a change of window,
tab or address, a pending navigation or loss of access. Leaving the review
retires pending work. Serialize only [`ficLinkFile`](../../packages/operations/src/fic-source.ts)
to the existing local JSON download host. Its `rezics-fic-link-v1` record
has just a format and source. Each check examines one address of at most
2,048 characters. Work and memory scale with that bounded address.
Requesting a download gives no receipt for a completed browser write.

**Open Fic import** uses the configured Web origin, a supported locale and
`/collections?view=fic&task=transfer`. Opening that address cannot select a file.
The reader chooses the download in Fic for a separate review and save.
There is no extension store write, new host grant or background listener.
The file survives closing Connect and must be removed independently.

## Local clip library

The side panel and `index.html?clips` read the same IndexedDB stores. The tab opens
only saved material. A new capture compares the exact source address, mode and saved
Markdown through one index lookup inside the write transaction. Title edits preserve
the captured title for search. No lookup fetches the source page.

A second page previously scanned the first 20 matches again. Walk the descending
`[captured, id]` index from the last displayed key. Each cancellable read examines
at most 64 clips, retaining 20 summaries and one lookahead per page. A sparse text
search can still read the library once. A set page reads ten names and one lookahead
in normalized name order. Each set holds up to 32 distinct IDs and its own revision.
Compare revisions on replacement or deletion. Removing a clip never scans sets.

Review reads only those IDs in one transaction and keeps their order. Show missing
positions until the reader resolves them. Reopening reads current copies and resets
export choices.

### Read a set in order

Try [Read set](http://127.0.0.1:6011/?path=/story/connect-web-clipper--read-set).
In **Research sets → Sound seminar**, start at clip 2 and save part 2.
Compare the next capture, return with Escape and resume April. Spring
seminar opens a missing member on resume. See the
[reader guide](../../docs/products/applications/connect.md#read-a-set-in-order)
and [comparison with Reader and epub.js](../../docs/research/product-visits/setreader.md).

The [set reader](src/capture/set-reader.tsx) follows the saved order even
when the Read later queue sorts the same copies differently. Each crossing
checks the set revision and reads one member by ID in one transaction.
Keep the last part per visited ID in memory until the reader leaves.
Return focus to the current row after reloading review. A missing member
keeps its slot. A changed set requires a fresh choice from the list.

Only **Save place** records a member ID and zero-based part in the existing
set record. Validate the part against that copy under the set write lock.
Saving or clearing a place advances the set revision. Keep the place when
reordering, drop it when removing that member and omit it from set and library
backups. No set navigation writes a clip or its Read later state.

### Prepare a clip export

A trusted host passes 1–32 distinct [captured clips](src/capture/saved.ts) in review order
to [prepareClipExport](src/capture/clip-export.ts). Supply all three booleans for each clip.
For example, given a selected passage in `clip`, prepare its text without the source address
or private annotation.

```ts
import { prepareClipExport } from './src/capture/clip-export';

const { markdown, citation, subjectId } = prepareClipExport([
  { clip, include: { url: false, body: true, note: false } },
]);
```

The [shared writer](../../packages/web-clipper/src/markdown.ts) produces the exact preview.
`url` controls the whole citation address. An included article body keeps its embedded links.
`citation` is null for multiple clips. The [Notes](../../docs/products/applications/connect.md#use-clips-in-notes)
destination gets a `subjectId` only when every clip explicitly links to the same Subject.
Otherwise the ID is empty. Invalid selections and missing or non-boolean options throw
before delivery. The function grants no page, library, file, clipboard or share access.
The host decides whether to deliver the reviewed result.

[Set review](src/capture/sets.tsx) checks the selected IDs in one
`readSelection` transaction before copying Markdown or a citation, saving
or sharing. Include the saved revision when following a saved order.
Compare the exact capture, clip revision, annotation and citation fields.
On interruption hide the old preview. **Review current clips** reads the
same IDs afresh and preserves choices for unchanged material. A new note
requires a new opt-in. Leave gaps for missing IDs. Never replay delivery.

The [preview](src/capture/export.tsx) rechecks after clipboard refusal
and before forwarding a manual selection. The checked range must still
have focus. Changing choices or hiding the view cancels pending approval.
The single clip editor continues to use its open draft. See the
[withdrawn annotation study](../../docs/research/product-visits/currentset.md).

## Find text

Open **Web clipper → Saved → Find text**. The current library phrase carries
over. Search runs across all local copies regardless of the library's filters
or checked clips. Choose **Saved text** for the retained quotation or Markdown
and **My notes** for saved clip annotations and highlight notes. **All** covers
both. Drafts stay private to the reader. Use the library for metadata.

The [search functions](src/capture/find.ts) take the host's existing local
reads. Call `findCopies(port, search, after, signal)` with a literal phrase,
scope (`all`, `text` or `notes`) and optional research set. Start with
`undefined` and pass the returned `next` cursor while present. Each page uses
the [library scan](#local-clip-library) and retains one excerpt per matching
copy. A set reads up to 32 IDs in saved order and reports missing positions.
A rare phrase can require reading every clip. Changing the phrase cancels the
previous scan. There is no persistent text index.

Call `openMatch(port, search, row)` with the same search to verify the copy
and set revisions. Refresh changed results or choose the set again. Only the
open copy retains offsets for each occurrence. Its `at(index)` returns the
field and zero-based UTF-16 range with an exclusive end. Matching trims the
query, preserves internal whitespace and uses Unicode case-insensitive,
non-overlapping matches up to 4,096 UTF-16 units per query. Text and notes
remain separate fields. Opening a match and reading nearby parts leave the
queue, highlights, drafts, picker and backups unchanged.

See [Finding one sentence across offline copies](../../docs/research/product-visits/clipfind.md)
for the comparison and limits.

### Highlight a match

In **Saved → Find text**, open the copy and step to the exact occurrence.
For a saved-text match that fits one reading part, choose **Highlight match**.
Check the date, part, character and marked words in context. Choose **Save
highlight** or **Cancel**. Both return to the same body occurrence and
preserve the **Read later** position. An exact existing mark opens for editing.
Search results from annotations and private notes have no highlight action,
even when **Read in context** shows the original words.

The [match editor](src/capture/match-highlight.tsx) uses the reader's
[highlight editor](src/capture/highlight-editor.tsx), including the
single draft, overlap and size limits. Recheck the saved ID, capture,
text, revision, notes and marks before editing or writing. A search
scoped to a set reads just the member against that set's revision.
The write transaction still checks the clip revision. A failed read or
changed source clears the old results. Refresh or choose the set again.

After a local edit, rebuild offsets for just that copy. Body matches
precede note matches so a new note can change the total without moving
the chosen occurrence. Only the exact range is marked. To include it in
a [reading note](#reading-note), return to **Highlights** and check it
explicitly. See [the repeated bell](../../docs/research/product-visits/clipmark.md).

## Compare saved copies

Save the corrected page on this device. A change to the stored wording makes a
separate copy. Saving identical content still offers to open the existing clip or
save another copy. Both versions need saved text. A bare citation has none.

1. Open the destination in **Saved**. From the reader use **Clip details**.
   Save any edits. Choose **Compare copies** and optionally **With highlights
   or an annotation**. The address filters candidates. Check the capture
   time, title, sample and marks before selecting one.
2. Verify **From** and **To** by capture time and clip ID. Step through the
   differences. A vertical bar shows where the other side has added words.
   **Other copies** returns to the list. **Keep both** leaves without writing.
3. Choose one source highlight. Compare its surroundings with those of each
   exact match. Even one match needs a choice. If the author changed the
   wording, enter it or select it under **Browse destination text** and
   choose **Use selected words**. Pick the intended match by context, part
   and character. Changing the choice clears consent to copy the private note.
4. **Copy highlight only** opens the reader at the new mark. To retain the
   note too, check **Include the private highlight note** before copying.
   A separate **Review private annotation** copies a whole clip note only
   after confirmation and only into an empty note. Neither operation changes
   the saved words, the source, the queue position or the export defaults.
   The two copies are independent. Removing either copy or mark later leaves
   the other intact. Private library backups include saved annotations.

Connect compares the exact stored address including any retained query and
fragment. The capture filter may already have removed tracking parameters or
ordinary page anchors. Review the words and provenance even at one address.
No live page, network request, new permission or persistent link is involved.

The cancellable timeline walk reads up to 64 records per transaction and
keeps six summaries per page plus a lookahead. A sparse match may reach
the end of the library. Compare one pair at a time. Trim equal edges,
then align at most 384 word and whitespace runs on each side. For larger
changes, review the entire changed region in sections, which can include
unchanged words. Highlight placement searches the entire saved destination
literally and presents four occurrences at a time, including overlaps.

The write transaction checks both revisions, the chosen range, the existing
marks and the reading part boundary. Finish any destination draft first.
If storage fails, retry the same choice. If the source changed, return to
**Other copies**. If the destination changed, reopen it from **Saved**.
See the [corrected page study](../../docs/research/product-visits/clipmerge.md).

## Highlights

In **Web clipper → Saved**, open a passage, article or site template and
choose **Read saved copy**. A queued copy can also open directly from
**Read later**. Both use the text on this device. A citation alone has
no words to mark.

1. Select words within a part and choose **Highlight**. With a keyboard,
   choose **Highlight** first and pick a line from that part. Review the
   words, optionally add a private note and choose **Save highlight**.
   Open the marked words to edit the note or confirm removal. To change
   the range, remove it and mark the intended words.
2. Choose an entry beside the article to jump to it. In the panel, the
   count above the text jumps to the list below. Part and character
   distinguish repeated words even on the same line. A jump leaves the
   queue position alone. Turning a page in a queued copy updates it.
3. Under **Saved → Highlights**, search across copies by marked words,
   note, source, title, author or tag. **Has annotation** here looks for
   a note on the highlight. In All clips and Read later it refers to the
   clip's own annotation. Open a result to focus that occurrence. Back
   retains the search and page. If the record changed in another window,
   copy any unsaved edits and reopen the current version.
4. Choose **Copy highlights** in the reader. Select each excerpt and
   decide separately whether to include its note and the full source
   address. Review the Markdown before copying, saving or sharing.
   The title and bibliographic details travel with the excerpt. Links
   can occur within the words themselves. Going back clears all choices.
   The ordinary clip, set and passage file exports omit highlight notes.

After 650 ms without typing, the editor saves a private note draft on the
clip. Wait for **Draft saved on this device** or choose **Keep draft**.
Closing before the write completes can lose recent input. Reopen the
reader and choose **Resume highlight draft**. Only one unfinished note
per clip is kept. Finish or discard it before starting another. Saving or
removing the highlight clears the draft in the same revision. Discarding
a draft keeps any earlier committed note. Unfinished notes stay out of
search results, copied highlights, passage files and private backups.
The library indicates their presence. Deleting a clip deletes its draft.

Highlights share the clip's lifetime and revision. Anyone using this profile
can read them. They stay available after leaving the queue. Deleting the
clip removes them from the profile. Other copies and downloads remain.
No new site access, background fetch or synchronization is involved.
[Comparison and replacement limits](../../docs/research/product-visits/clipdesk.md)

### Checking a single copy

[Copy highlights](src/capture/highlight-copy.tsx) reads one saved ID
when review opens and through the [preview](src/capture/export.tsx)
before copying Markdown or a citation, saving a file or sharing. It
compares capture identity, saved text, revision, citation, ranges and
committed notes. If the clipboard refuses a write, repeat the read
before selecting the requested text for manual copying. Changing choices
or leaving the review while a read is pending cancels that action.

**Review current highlights** reads the same copy again. Retain checks
only for identical ranges with unchanged notes. Reset the URL and every
private note choice. Adopt the current record in the reader and editor
together without writing it. A deleted or incompatible copy requires a
return to the list. A failed device read offers **Retry**. Neither action
sends text. The copy needs a new command. See the
[second-window comparison](../../docs/research/product-visits/freshhighlight.md).

### Reading note

In [Reading note](http://127.0.0.1:6011/?path=/story/connect-web-clipper--reading-note),
open **Highlights**, check all three **Channel log** passages, choose
**Next** and check **Listening to the breakwater** at Part 2, Character
446. Open the row to verify the evening observation. Cancel either line
picker to keep the current viewport. Return to **Highlights → Reading note**,
include the private note at Character 639 and move that passage up twice.
Check **Preview** on a narrow panel.
Try **Reading order**, move the source, then **Undo** on that same source.
[Reader instructions](../../docs/products/applications/connect.md#make-a-reading-note-from-several-articles)
and [comparison](../../docs/research/product-visits/markorder.md).
Try **Save selection**, return to **Highlights**, clear the current picks
and reopen the name under **Saved selections**. The story keeps names
until reload. Use the library tab in a disposable profile to check a
close and reopen.

The [selection](src/capture/reading-note.ts) for a [multi-source note](../../docs/research/product-visits/highlightset.md)
holds at most 32 highlights in memory, independent of checked clips.
Group by device clip ID in first-selection order. Within each group,
start with the order in which the reader selected the highlights.
[Review](src/capture/highlight-review.tsx) moves whole picks and keeps
the original offsets. Reading order sorts just that source by start.
Retain one previous arrangement per source until undo, another move or
removal within that source, or leaving review. Keep approval for a
private note on its exact copy, revision and range. Moving a highlight
cancels pending delivery checks, even if the old order returns.

**Save selection** keeps the displayed order across sessions. The
[device store](src/capture/kept-highlights.ts) keys each selection by
its normalized name (up to 80 characters). Write a new name each time.
Store a row revision and up to 32 ordered references containing clip ID,
clip revision and half-open offsets. Leave text, source metadata, undo
history, sharing choices and generated Markdown in memory. Read ten
names plus one for continuation. [Reopen and forget](src/capture/saved-selections.tsx)
check the listed revision to protect against name reuse in another tab.

Check all distinct copies in the same transaction as save or reopen.
Reconstruct each pick by its range directly in the immutable saved
string, including marks beyond the results page. Save still rejects any
changed or missing reference. [Why references](../../docs/research/product-visits/markkeep.md).

To exercise [recovery](src/capture/recover-selection.tsx), edit an
annotation on **Channel log** after saving the selection above. Reopen
the name. Only the recording starts checked. Inspect the three numbered
passages, include Character 639 and recover the two highlights. Save under
a different name. The original keeps its order and old clip revisions.

[Recovery review](../../docs/research/product-visits/marksalvage.md)
retains the original positions. A missing clip or removed range leaves
a gap. Only an exact surviving range on the same device copy with a
newer revision can be checked again. Recheck the saved row and every
position before replacing working picks. Stop on another edit, clearing
choices for affected positions. A reused name cannot substitute a new
selection. Recovery opens a fresh working note with sharing choices off.
It writes nothing until the reader explicitly saves a new name.

Review reads just the selected IDs in one transaction. Check revision, both offsets
and exact text on entry and again before copy, download or share.
A mismatch blocks the whole action until corrected. Retry a failed
read with the remaining IDs. No set, clip or draft is written.

Pass only the chosen ranges to the shared Markdown writer. Its numbered
source headings and access dates let [Notes](../web/src/knowledge/connect-clips.ts)
read a batch without a page title or URL. Each source citation is optional.
Offer the full saved address only with its citation and only if the address
still passes capture rules unchanged. Each private annotation needs its
own choice. Keep the Subject, clip note, other marks and drafts out of
both the export and the Notes launch. Review choices expire on return.
Anyone can still copy visible text or keep a file after the original changes.

### Storage and return

The [reader](src/capture/reader.tsx) uses half-open UTF-16 ranges in the
saved passage or Markdown. A title edit, resize or note edit cannot change
that string. The displayed character number counts Unicode code points
from one within a part. Never relocate by searching for the first equal
string. A new capture gets a different clip ID. Live Find passage keeps
its [separate matching rules](../../packages/web-clipper/README.md#capture-and-return).

Each clip holds at most 48 non-overlapping ranges, each within a single
part, and 512 UTF-16 units per note. The clip stores no extra quotation
text. A write checks the revision in the existing transaction and replaces
one bounded record. Old clips without ranges need no conversion.

A clip with 21 marks exposes a failure in paging by clip alone. Seeking
past its ID after 20 matches would lose the last one. The
[Highlights search](src/capture/saved.ts) walks the capture timeline
newest first and marks in text order. Its cursor includes the last start
offset. Revisit that single clip and skip through that offset before
continuing to older records. Keep 20 rows and a lookahead, with at most
64 records per cancellable read. A sparse search may read the entire
local library, checking up to 48 ranges per marked clip. It never loads
the library into memory or requests the page.

## Private library backups

In **Web clipper → Saved → Backups**, review a complete local snapshot or
choose a Connect backup. [Reader instructions](../../docs/products/applications/connect.md#move-saved-clips)
and [comparison](../../docs/research/product-visits/clipmove.md). Try **Choose backup**
in [Saved research](http://127.0.0.1:6011/?path=/story/connect-web-clipper--saved-research).
Inspect the occupied Harbor clocks name, restore, then find the evening
recording under Highlights. The story uses a sample file and in-memory stores.

The [private JSON format](src/capture/backup.ts) carries saved copies and
ordered sets. Set members are zero-based positions in the file. They never
address device records. Check source admission, rebuild passage Markdown,
validate the part, exact place and marks against the saved string and reject
incomplete sets. Article Markdown remains text. Nothing in the file
requests a site visit, grants permission or changes a template.

Pair complete records in a fixed field order, using sorted device keys
within each group of identical copies. For two identical copies in one
file and one on the device, allocate one new key. Assign both in key order
so repeating the import yields the same set references. Different notes or
queue positions keep copies separate. Allocate fresh revisions. Reuse a set
only for the same normalized name and ordered keys, checking numbered
alternatives for a conflict. Reserve names in the incoming file as well.

For [one research set](../../docs/research/product-visits/clipset.md), open
**Sets → Coastal sound walk → Back up set** in
[Highlights](http://127.0.0.1:6011/?path=/story/connect-web-clipper--highlights).
Save any edits to the order first. The [review](src/capture/sets.tsx)
rechecks the set revision and reads only its 1–32 members together.
Stop on a changed or missing clip. Project those copies in set order with
`createSetBackup`. A broken set elsewhere cannot block this download.
The approved file uses the exact snapshot shown, independent of Markdown
choices. After restore or an exact match, **Open set** returns to the
resolved name and keys unless it would discard an unsaved selection.

For a whole backup or restore, read clips and sets independently of the
results page. Saved highlight selections stay in the original profile.
At confirmation, the [writer](src/capture/backup-store.ts) rechecks all
keys and revisions and adds both kinds of record in one transaction.
A competing edit invalidates the preview. Only completion counts as success.
A retry after a lost receipt can find every addition already present.

Bound file bytes and the sum of UTF-8 JSON record sizes on device at
16 MiB each, up to 5,000 clips and 1,000 sets. Check before parsing a
file, while walking records and before offering a merge. A saved Markdown
body is limited to one million UTF-16 units for transfer. The complete
snapshot and matching tables cost memory proportional to the bounded data.
Identical keys require sorting within a group. Name conflicts can scan
the occupied suffixes per set. Review ten rows at a time. Browser quota
can still reject a write independently of these limits.

## Read later

[Choosing the next copy](../../docs/research/product-visits/readinginbox.md) compares two articles with the same address.

In **Web clipper → New clip**, preview a passage, article or site template.
Check **Add to Read later** before saving. Under **Saved → All clips**,
use the bookmark with a plus beside any saved text to add it directly.
A citation alone has no reading copy.

- Choose **Saved → Read later** in the panel or **Read later** in the library
  tab. Search and filters still apply. Check the address and captured words.
  The newest additions come first. Opening a row reads the saved text without
  contacting the site. Article and template text retains its Markdown, including links as text.
- Select words and choose **Save place**, or choose it first and pick a
  line by character number. On an unqueued saved copy the command is
  **Read later** and adds it to the queue. Reopening focuses the first
  selected word. Change **Text size** for this profile. **Saved place**
  returns from a highlight without moving the place. **Next** and **Previous**
  remember the new part instead. Scrolling alone changes nothing.
- **To read** shows unfinished copies. Choose **Unread** to start a new
  one or **In progress** to resume. **Single part** limits any state to
  copies that fit in one reader part, even across pages. Combine it with
  a search, type, exact tag or annotation filter. **All** includes finished
  copies. Opening a copy alone leaves its state unchanged.
- Choose **Mark read & return** in the queue reader to keep the place and
  return to your filtered page. If the copy leaves the list, focus moves
  to the next row or the last remaining row. **Mark read** on its own stays
  in the reader. **Mark unread & restart** clears your place.
- From the queue use **Mark read** (double check) or, under **Read**, use
  **Reopen** (curved arrow) to resume at the saved word. **Undo** beside the
  last change restores the prior state until you change views or act on
  another clip. If another panel changed that copy, refresh before deciding
  again. These actions keep highlights, drafts and set selections.
- **Clip details** opens the same clip for annotation, export and, in the
  panel, **Find passage**. The source link opens the live page, which can
  change or disappear. After a failed match, choose **Open offline copy**.
  Use **New clip** on a changed page to keep a separate version.
- **Remove from Read later** forgets the reading position and keeps the clip,
  annotation and set references. Add it again to start over. **Delete local
  clip** requires confirmation and removes the clip and its position. Sets
  will show a missing entry. No automatic expiry or server sync applies.
  Anyone using this profile can read the material. Clearing extension storage
  or removing Connect can erase it.

For a selected passage, choose **Read on another device** in the reader.
Review the file, approve including the full address and save it. The file
is plain JSON. Anyone holding it can read the citation, including title
edits and any query or fragment, the exact passage and the part number.
Only a private backup carries the exact place and read state.
No annotation, surrounding text, tags, Subject link or set membership is
included. Move the file privately. On the receiving device choose **Read
later → Open passage file** (the file icon in a narrow panel). Check the source
and text before **Save on device**. A file cannot prove where the words
came from. Without surrounding text, repeated matches on a page can be
ambiguous. Delete the file and any other copies separately.

### Queue storage

A clip captured months ago can be first in Read later. Filtering the capture
timeline would examine every newer unqueued record to find it. The sparse
IndexedDB index on `[reading.added, id]` only includes queued records. Seek from
the last displayed key in descending order with the same 20-row page, lookahead
and cancellable 64-record reads as the library. A sparse search visits at most
the queued records in a stable traversal. Turning a part leaves the key intact.
Reading position, membership, edits and deletion use the same clip revision
check. A stale view must reopen before writing.

Split one bounded capture into parts of at most 1,200 UTF-16 units, preferring
paragraphs, sentence endings and words. The same part survives a change of
width. A place adds an optional absolute UTF-16 offset in this same text.
Validate its part and character boundary before restore. The queue can
filter by state before splitting matching text for a position label.
A turn, draft checkpoint or place change rewrites one clip. Text size
is a separate profile preference and never enters a transfer.
[Reader comparison and limits](../../docs/research/product-visits/readlater.md)

The file reader limits input to 300,000 bytes
before parsing, checks the 32,768-unit selection bound and part range, then
rebuilds a new draft through the ordinary source checks and Markdown writer.
It trusts no supplied record ID or markup.

### Design references

- Raindrop documents [returning to highlights](https://help.raindrop.io/highlights)
  with site access and [archived copies](https://help.raindrop.io/web-archive)
  with a lifetime tied to the bookmark. Keep the source beside the saved
  words. Connect avoids automatic site checks and background archiving.
- Readwise Reader [splits views by location](https://docs.readwise.io/reader/docs/faqs/filtered-views)
  and [distinguishes reading progress from the last location](https://docs.readwise.io/reader/docs/faqs).
  Use a searchable queue with a return point. Avoid inferring completion
  from scrolling or measuring reading speed.
- [wallabag's guide](https://doc.wallabag.org/user/articles/) describes the
  move from unread to archive. Its [2.6.12 controller](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Controller/EntryController.php)
  toggles archive state separately from deleting the record. Keep queue
  removal separate from deletion here. A second archive would duplicate
  the existing All clips view.

These are documented operations and source observations. The local queue
and explicit passage transfer are Connect design choices.

## Release acceptance

Use a fresh Chromium profile and synthetic records. [Review cases](tests/review.test.ts) cover selection,
media, redaction, reimport and independent prompts. [Archive cases](../../packages/conversation-export/tests/archive.test.ts)
cover provider formats and malformed inputs. For interactive qualification record the browser version,
package revision and the outcome of each applicable journey.

1. With no network, import a numbered ChatGPT ZIP containing sibling answers. Cancel and retry. Select
   the current branch. Check the preview and extracted files for a distinct phrase and media from the
   other answer. Repeat with anonymization and text replacement. Open native JSON again.
2. Read Gemini activity HTML and JSON. Check the separate records and warnings when message links,
   replies or timestamps are missing. Try a damaged ZIP alongside a valid file.
3. Keep one item locally. Close and reopen the panel. Only the saved record should remain. Reimport
   to check duplicate handling. Compare two answers, add a review and inspect both prompts. Verify
   the context budget and the independent choices for earlier answers and references.
4. Print a copy with more than 25 messages. Check the last page. Verify the offline reading copies and
   the ZIP with original media. Check the keyboard path in both themes and a narrow side panel.
5. Follow the [capture and template cases](../../packages/web-clipper/README.md#acceptance). A local
   lookup should work without a site grant. Decline an online lookup and retry. Verify a linked
   Subject before opening its Library entry, notebook or discussion composer. Rename a clip and
   find it by its original title. Select from two pages, save a set, reopen it offline and check
   the exported order. Remove one clip from another panel and reopen the set. A missing clip
   must block partial export. Decline clipboard access and inspect the manual selection.
6. With a compatible Web deployment, dismiss the Studio handoff and verify nothing was sent. Confirm
   it once while signed out, then retry after signing in. Review the import, save privately and reopen
   the draft. Check that no publication was created. Use a dedicated test account for any authorized
   Google Docs export and verify exactly one new file.
