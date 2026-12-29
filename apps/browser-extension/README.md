# REZICS Connect

[Install Connect](../../docs/capabilities/browser.md). Panel and workspace share a build. Only the panel
requests capture. Background keeps a brief menu intent per invoking window without page reads or
transcripts. Install [Scripts](../browser-scripts/README.md) separately.

## Storybook

Run `task storybook:browser` at the root. The [guide](http://127.0.0.1:6011/?path=/docs/overview--docs)
uses local IDs. In the [Web manager](../web/.storybook/README.md) open **REZICS Browser** with
`browser_` prefixed IDs. Published path `/browser/`. Set width and theme in the toolbar.

- **Workspace**. Switch Coastal archive to Personal at the [Research desk](http://127.0.0.1:6011/?path=/story/workspace-new-tab--research-desk).
  Try [split view](http://127.0.0.1:6011/?path=/story/workspace-layouts--coastal-survey),
  [relink](http://127.0.0.1:6011/?path=/story/workspace-local-links--moved-file),
  [reconnect](http://127.0.0.1:6011/?path=/story/workspace-remote-servers--saved-destination),
  [agent requests](http://127.0.0.1:6011/?path=/story/workspace-agents--concurrent-requests),
  [research notes](http://127.0.0.1:6011/?path=/story/workspace-knowledge--research-notes) and
  [Vault handoff](http://127.0.0.1:6011/?path=/story/workspace-new-tab--personal-window). Unlock and edit in Vault.
- **Connect**. Use a 320, 390 or 480 px panel and 1280 or 1440 px workspace. In
  [saved conversations](http://127.0.0.1:6011/?path=/story/connect-side-panel--saved-conversations)
  request a selection, import an archive, inspect a branch and preview a handoff.
  Compare both Harbor clocks sources in the [library](http://127.0.0.1:6011/?path=/story/connect-web-clipper--library-tab).
  [Read later](http://127.0.0.1:6011/?path=/story/connect-web-clipper--read-later)
  resumes the sound walk and opens a passage from another device.
  [Interrupted reading](http://127.0.0.1:6011/?path=/story/connect-web-clipper--interrupted-reading)
  covers drafting at 375, returning to 446 and locating a passage on changed Wikipedia.
  In [Highlights](http://127.0.0.1:6011/?path=/story/connect-web-clipper--highlights)
  find the evening recording, mark the other take in part two and copy selected words.
  [Corrected page](http://127.0.0.1:6011/?path=/story/connect-web-clipper--corrected-page)
  compares June Harbor with May. Pick the evening repetition.
  In [Interrupted review](http://127.0.0.1:6011/?path=/story/connect-web-clipper--interrupted-review)
  retry Sets → Pier survey, remove the missing clip and copy without clipboard access.
- **[Scripts](http://127.0.0.1:6011/?path=/story/scripts-manager--catalogue)**. Compare releases,
  restrict hosts, inspect a failed registration or edit a draft.
- **Website integration**. Select text, change templates, find quotes and compare editions on
  sample pages. Script examples use fixed SDK callbacks on the same article.
  In [Two gardens](http://127.0.0.1:6011/?path=/story/website-integration-web-clipper--two-gardens),
  choose **Find passage**. West Garden still closes at six. Open **Surrounding text** to check
  which garden the reader saved.

Reload resets fictional devices, tabs, files, connections and requests. Preview cannot grant Chrome access,
send externally or run scripts. Connect uses English. Inbox actions, filters and Fic review also support
Simplified and Traditional Chinese, Japanese, Korean, German, French and Spanish.

Inject services into [Workspace](../browser/src/workspace/Workspace.tsx), [Connect](src/connect.tsx)
and [Scripts](../browser-scripts/src/scripts-manager.tsx). Keep examples in
[Workspace and Connect](src/stories/) or [Scripts](../browser-scripts/src/stories/).
Use the [catalogue](.storybook/main.ts) for review. Package manifests and verify grants, workers,
isolated worlds and handoffs on installed clients.

## Panel and library design

Use [Neutral controls](../../packages/ui/README.md#control-sizes). Separate focus from active view.
Distinguish same-title clips by source and excerpt. The library adds a sets rail and retains queue
and reading position. Scope previews to Connect to preserve typography and highlights.

[Obsidian Web Clipper](https://github.com/obsidianmd/obsidian-clipper) supports
[capture choices](https://obsidian.md/help/web-clipper/capture) and
[highlights alone](https://obsidian.md/help/web-clipper/highlight). Request page reads explicitly.
Separate passage and context. Keep [reviewed order](../../docs/research/product-visits/markorder.md#two-ways-to-gather-evidence)
and distinguish repeated words by position.

Find the evening recording in [Account clips](http://127.0.0.1:6011/?path=/story/connect-account-clips--reading-across-devices).
[Account editions](src/capture/account-clip.ts) use `connect-library`. [Review](src/capture/account-transfer.tsx)
rechecks device copies before [transfer](../../docs/products/applications/connect.md#read-a-clip-on-another-device).
[Edits](src/capture/account-library.tsx) require the same owner and exact prior value.

## Working with a selection

[Conversations](src/library.tsx) **Select all** spans pages. **Manage** covers saves, exports and
removals. **Compare** takes two. In the [device library](src/capture/list.tsx), **Select page**
appends to an ordered set of up to 32 clips. **Review** opens it. Preserve selections through filters.
Keep the selection bar above rows and sets accessible. **Clear** focuses the heading or clip search.

## Finding saved work

**Web clipper → Subjects → Search this device** finds saved conversations by title or source,
clips and private notes. Temporary imports stay separate. **Look up** sends the query to REZICS.

In [Related survey](http://127.0.0.1:6011/?path=/story/connect-web-clipper--related-survey),
search “Coast survey”. Open **Conversations** page two, then **Clips and notes**. Open the
June 20 and 21 tide logs together and close one. Each loads on demand. Find June 1 on the next
page. Return to **Conversations** page two, open **Old ferry steps** and return to manage selections.

[Related](src/capture/related.tsx) pages clips by cursor. It scans the [conversation index](src/library-store.ts)
by descending save time and ID, yielding every 64 summaries and stopping at match 21.
Editing cancels the search. Rerun for new saves.

[Message search](src/message-choice.tsx) shows eight per page by number (`#10`), speaker or phrase.
Branch, comparison and context previews use the reviewed numbering. Trace answer nine in
[Late branch](http://127.0.0.1:6011/?path=/story/connect-conversations--late-branch) to its question.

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
in the [panel](http://127.0.0.1:6011/?path=/story/connect-fic-link--review).
Compare the **Link for Fic** receipt with the Web address.
[Changed address](http://127.0.0.1:6011/?path=/story/connect-fic-link--changed-address)
moves from chapter eight to nine. **Same Link In Another Tab** changes only the tab. Review both again.

On request [`ficTab`](src/capture/browser.ts) uses `activeTab` once. Check the raw address
(up to 2,048 characters) with `ficSourceLink` and Connect exclusions. Retain normalized address,
window and tab in memory. Never read the page or title, strip parameters, contact sites or save a clip.

**Download link file** rechecks the tab. Reject changes to window, tab or address, pending navigation
and lost access. Cancel pending work on exit. Download only [`ficLinkFile`](../../packages/operations/src/fic-source.ts)
via local JSON. The `rezics-fic-link-v1` record holds format and source. A request cannot confirm a disk write.

**Send link to Fic** reuses the [Studio transfer](src/studio.ts) with the existing optional
Web site grant. Recheck the source after permission and before dispatch. Poll at most 40 times
for the mounted Fic file input in the new tab. Require the exact destination and same document
at delivery. Supply just the validated link file in memory. A redirect, changed source or
cancelled review cannot authorize delivery. The reader still names and saves the version.
The simulated [Fic link story](src/stories/capture/fic-link.stories.tsx) never requests Chrome access.

**Open Fic import** opens `/collections?view=fic&task=transfer` at the configured Web origin and supported
locale. The reader selects, reviews and saves the file separately. No extension storage, new grant or
background listener. Closing Connect leaves the file for manual removal.

## Local clip library

Open the [device library](https://storybook.rezics.com/browser/?path=/story/connect-web-clipper--library-tab)
and search for *limpets*. An article result shows the saved passage containing those words.
A private annotation match is labelled without quoting the annotation. Return from the article,
search for *Ferry times*, add **Tides** to Read later and check **Coast survey** beside Undo.
Compare [the account copy](https://storybook.rezics.com/browser/?path=/story/connect-account-clips--reading-across-devices)
under **Saved**. Its source address stays on the original device. All clips uses capture
time. Read later uses the date added to the queue. Open the reader to compare both times.

The side panel and `index.html?clips` use one [IndexedDB schema](src/capture/saved.ts).
Create clips, sets, selections and the three clip indexes together. The tab opens only
saved material. New captures compare the exact source address, mode and saved Markdown
in one index lookup during the write. Keep the captured title for search even when the
reader renames the copy. No lookup fetches the source page.

Walk the descending `[captured, id]` index from the last displayed key. Each
cancellable read examines at most 64 clips, retaining 20 summaries and one
lookahead per page. A sparse text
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
one bounded record.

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
ordered sets. Each copy requires both its captured and displayed titles.
Set members use zero-based file positions. They never address device records.
Check source admission, rebuild passage Markdown,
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

In **Web clipper → New clip**, preview a passage, article or site template and check
**Add to Read later** before saving. For saved text, use the bookmark plus under
**Saved → All clips**. A citation alone has no reading copy.

| Task | Action and result |
| --- | --- |
| Find a copy | Open **Saved → Read later** in the panel or **Read later** in the library tab. Search and filters apply, newest additions first. Check address and excerpt. Opening reads offline without changing state. Articles and templates keep Markdown, including links as text. |
| Narrow the queue | **To read** includes **Unread** and **In progress**. **All** includes finished copies. **Single part** applies across pages with any state, search, type, exact tag or annotation filter. |
| Resume | Select words and choose **Save place**, or choose it first and pick a line by character number. **Read later** also queues an unlisted copy. Reopening focuses the first selected word. **Saved place** returns from a highlight. **Next** and **Previous** remember the new part. Scrolling preserves position. **Text size** applies to this profile. |
| Finish | **Mark read** stays in the reader. **Mark read & return** keeps the place and restores the filtered page. If the row disappears, focus the next or last remaining row. **Mark unread & restart** clears the place. |
| Change state in the list | Use **Mark read** (double check) or **Read → Reopen** (curved arrow) to resume at the saved word. **Undo** restores the last change until you switch views or act on another clip. Refresh after a conflicting edit. Highlights, drafts and set selections survive. |
| Compare with the site | Use **Clip details** for annotation, export and the panel’s **Find passage**. The live source can change or disappear. After a failed match use **Open offline copy**. **New clip** saves a separate version. |

**Remove from Read later** clears the place and keeps the clip, annotation and set references.
Requeue to restart. Confirming **Delete local clip** removes the copy and place. Sets show a missing entry.
Anyone using the profile can read saved material. It has no automatic expiry or server sync.
Clearing extension storage or removing Connect can erase it.

Select a passage and choose **Read on another device**. Review and approve the full address.
The plain JSON file exposes the citation, edited title, query and fragment, selected words and part number
to anyone holding it. It omits surrounding text, annotations, tags, Subject and sets. Only a private backup
carries exact place and read state. Transfer privately and delete each file copy separately.

On the receiving device use **Read later → Open passage file** (file icon on narrow panels).
Check source and text before **Save on device**. The file cannot prove origin, and identical passages
can be ambiguous without context.

### Queue storage

Queue order can differ from capture order. Seek down the sparse IndexedDB index
`[reading.added, id]` from the last displayed key. Use the library’s 20 rows, lookahead
and cancellable 64-record reads. Even sparse matches visit at most the queued records in a
stable traversal. Part turns preserve the key. Position, membership, edits and deletion check
the same clip revision. Reopen stale views before writing.

Split at 1,200 UTF-16 units or fewer, preferring paragraphs, sentence endings and words.
Parts survive width changes. Validate the part and character boundary of an optional absolute
UTF-16 offset before restoring. Filter state before splitting for position labels. A turn, draft
checkpoint or place change rewrites one clip. Profile text size stays out of transfers.
[Reader comparison and limits](../../docs/research/product-visits/readlater.md)

The file reader limits input to 300,000 bytes
before parsing, checks the 32,768-unit selection bound and part range, then
rebuilds a new draft through the ordinary source checks and Markdown writer.
It trusts no supplied record ID or markup.

### Design references

[Queue and reading decisions](../../docs/research/product-visits/readlater.md#what-the-references-establish)
compare Raindrop, Readwise Reader and wallabag. Preserve explicit passage transfers and local reading places.
Removing a clip from the queue keeps it in All clips.

## Release acceptance

Use a fresh Chromium profile and synthetic records. Record version, package revision and outcomes.
See [review cases](tests/review.test.ts) for selection, media, redaction, reimport and independent prompts,
and [archive cases](../../packages/conversation-export/tests/archive.test.ts) for formats and malformed input.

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
