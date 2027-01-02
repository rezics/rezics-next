# Writing an original Book in Studio

Choose **Create** → **New book** to go straight to the editor. Writers can also start a Book on the
Studio overview or in **Works**. Enter a title and opening text. Open **Document properties**
to change the licence or link a Subject. **Create private book** checks the new private revision
and opens its Book workspace. Choose **New chapter** to begin writing. Back from an inline creation
returns to your books. A standalone creation form is replaced by its Book. If the workspace cannot
open automatically, the receipt still offers **Open book** and **New chapter**. If a recovered
creation receipt refers to an opening that has since changed or become public, Studio directs you to reopen
the Book to review its current state. The discussion composer and the option to start a Book from a saved
discussion opening remain separate choices.

The header shows the current Book and save state. Use **Version history** to inspect a saved
revision or compare it with the one used by the outline. **Preview** keeps the current draft in
place. **File** holds imports, backups and recovery. Use **Review** for placement, review copies
and playtesting. **Insert** opens the available media and chapter tools.

Use **Chapter properties** for the chapter’s licence and Subject references. On a phone, open
**Document actions** in the header for these controls. Formatting stays at the bottom of the screen.
Closing a panel returns to the previous selection. If a licence is missing, Save reopens that field.
The bottom bar shows the body count and whether the outline uses the saved version. Choose **Focus mode**
to clear the sidebars and formatting strip. **Exit focus mode** or Escape restores them.

Select passage text and choose **Tools** →
[Ask assistant](../../../../docs/products/platform/agent-handoff.md#revise-part-of-a-draft)
to compare editable replacements. Applying a selection returns to the same draft.
Saving, placing a chapter and publishing remain separate decisions.

## Choose a byline

[Choose the name readers see](../../../../docs/products/creation/studio.md#choose-the-name-readers-see)
under the opening title. **Publish as** reads one page of usable names at a time. The
selected record stays visible across pages. Creating a new name is a separate operation
from creating the Book. If confirmation fails, retry the same name to recover the result.
Leaving the draft does not remove a created name.

Review the name and record reference before publishing the opening. If the claim ended,
reopen the picker, choose a different name and save. A draft edit leaves the public
credit unchanged until you publish the new opening.

## Start a chapter from a scene

In an untouched **New chapter**, choose **File** → **From chapter**. In the **Reference**
list choose **Copy scene** beside a saved draft in this Book. You can also start while reading
its latest save. The ordinary text reference includes spoilers. Choose directly from the list
to avoid revealing them.

1. Search the headings in that save. Check the block numbers and opening words when titles repeat.
   A section includes its heading, writing and subheadings up to the next peer or higher heading.
   Nested headings in a list or quote stay inside their block.
2. Choose **Blocks** to search the writing instead. In either view choose a row, then adjust
   **First block** and **Last block** to include both endpoints. A list, quote or table travels
   whole. Narrow the range if Studio identifies a block containing hidden text, links, media,
   references or unsupported elements. Studio never removes just the offending words.
   A copy can contain up to 20,000 nodes, 64 levels of nesting and 2 MiB of document data.
3. Review the formatted passage and title. A heading suggests a title and stays in the body.
   **Apply to draft** rechecks Book ownership, the current save and the untouched editor.
   If the chapter changed, reload the list and choose from the new save. **Undo** immediately
   restores the blank chapter.
4. Edit and **Save draft** to keep a separate, unplaced chapter. The source and its outline
   entry stay as they were. Subsequent changes to either copy are independent.

The picker reads only the selected revision through the same owner and Book as Reference.
Confirmation compares its document, revision and digest with the live head. Copying gives each
identifiable node a fresh ID and leaves the new chapter’s licence and references alone. The
[scene copy comparison](../../../../docs/research/product-visits/chapterstart.md) explains the
choice of a reviewed copy over splitting the original.

## Start from a file

In **New book** or **New chapter**, choose **File** → **From file** before writing in the body.
The opening is the introduction to the Book. Start a separate chapter for the first instalment.
You can enter a title and choose a licence or Subject references first. The file cannot replace
those choices, an edited body or a saved draft.

1. Choose one UTF-8 `.txt`, `.md` or `.markdown` on this device, up to 4 MiB and 100,000 lines.
   Studio reads the whole file or refuses it. A trailing line break counts an empty last line.
2. Search Markdown headings by name. Check the parent and line numbers when names repeat.
   A section includes its subheadings until the next peer or higher heading. A quoted heading,
   list item or fenced example starts no section. Choose **Before the first section** for front
   matter. For plain text, enter a repeated line prefix such as `Chapter ` with the exact case
   and spaces. Prefix matching also sees examples and ordinary prose.
3. Choose a section or **Whole file or line range**. Read the numbered lines and adjust
   **First line** and **Last line**. Both are included. Check **Left out** and the nearest
   nonblank lines on either side. Unlabelled notes inside the range will travel with the prose.
4. Keep plain text for literal formatting characters, spaces and blank lines. Each line becomes
   a paragraph. **Move to title** optionally takes a simple first line or heading, including
   its underline, out of the body and puts the name in a blank title. **Apply Markdown formatting**
   converts the selected body only. Check the reader preview. If links, media or reference
   definitions prevent a faithful conversion, switch back to plain text or narrow the range.
5. **Apply to draft** copies only the previewed writing into the editor. **Undo** immediately
   restores the previous form. Review the title, body and licence before **Create private book**
   or **Save draft**. On the New chapter route a confirmed save offers **New chapter** again.
   Choose the file afresh for each draft. From **Chapter drafts** you can return to the saved
   chapter and review placement later. Saving adds nothing to the outline or a release.

Studio never modifies the source. Closing the picker, changing the file or leaving the session
drops the selection and stops its worker. Studio keeps no source file or path for next time.
The applied writing follows ordinary draft and recovery rules. For ordered chapter files or
EPUB see the separately authorized [Book manuscript import](works.md#book-manuscript-import).
[Why inspect the boundary?](../../../../docs/research/product-visits/studiofirst.md)

### Select a passage locally

A host with explicit access to a local file can use the same [selection functions](manuscript-intake.ts)
without React, a session or generated messages. For example, from the repository root run the
following with Bun and installed dependencies.

```sh
bun --cwd apps/web - <<'JS'
import { documentText } from '@rezics/document'
import { readManuscriptSource, manuscriptBoundaries, prepareManuscriptPassage } from './src/studio/manuscript-intake.ts'

const file = new File(['## Night watch\nWest.\n## Night watch\nEast.\nNote for revision.'], 'work.md')
const source = await readManuscriptSource(file)
if (typeof source === 'string') throw new Error(source)
const second = manuscriptBoundaries(source, null)[1]
const draft = prepareManuscriptPassage(source, { first: second.first, last: 4, markdown: false, moveTitle: true })
if (typeof draft === 'string') throw new Error(draft)
console.log(draft.title, documentText(draft.body))
JS
```

Keep the returned source private and unchanged. `null` uses the Markdown outline. A nonblank
prefix of up to 256 UTF-16 units scans every line. `intakeTitle(source, range)` returns the
possible name and consumed line count, or `null`. Use one-based ranges from this same read.
The result carries a Blocks snapshot and an optional title. Only a current blank editor may
stage it. The host still needs the user's separate decision and normal authority to save.

A short read, invalid UTF-8 or a NUL fails the entire read. Choose another file on `file`,
`read` or `size`. Change the range on `empty` or `range`. For `format`, retry as literal text.
For `limit`, reduce the passage. The body allows 1 MiB of UTF-8 input after newline normalization,
a 2 MiB snapshot, depth 64 and 20,000 nodes under [writing admission](../threads/portable-writing.ts).
The picker shows five sections or forty top-level body blocks per page. Paging does not shorten
the draft.

## Return to your writing

On **Overview**, choose **Resume draft** beside the last manuscript you opened on this device.
Studio checks the latest saved text first. On a fresh device, you may see a recent chapter from one Book
instead. Studio restores the last edited block automatically unless you targeted a specific passage, started
interacting or the block is missing.
In **Outline and statistics**, set a word target for this saved document on this device. Studio keeps
the position and target separately for each document and account. These preferences cannot restore
unsaved text. If storage is unavailable, open the Book from **Works**.

To [count a passage](../../../../docs/capabilities/creation/editor.md#count-a-passage), select the text and open
**Outline and statistics**. **Document** covers the open chapter body, including headings
inside it. The separate chapter title and other chapters stay outside the count.

A return to a placed chapter checks the Book, document, outline revision and occurrence. If the outline
changed, you can open the draft separately. To replace a placement, select it again in the current
table of contents. Adding the draft separately creates another occurrence.

On the Studio overview or in **Works**, open an original Book by title or choose **Chapter drafts**
or **New chapter** beside it. The two shortcuts check ownership and load only the requested writing task.
In **Works**, open **Organize** (…) for editor handoff, outline tools and the option to reuse a discussion opening.
Returning to **Works** from a Book opened in that list reloads the same page. Studio focuses
the Book if it is still listed there. If the page has expired, reopen the list from the beginning.

In the editor, version history or a chapter review, choose **Review public Subject names** to inspect
the selected references. Studio keeps a reference in place even when its label is unavailable. Each
published chapter and translation uses the references saved with its own pinned version. Readers
can open them after the chapter.

### Arrange scenes in a chapter

In an original chapter, open **Outline and statistics → Arrange sections**. The list uses the
writing on screen, including unsaved edits. You can start before saving a new chapter.

1. Search by heading or starting block number. Check the parent, level, range and opening
   words when names repeat. Choose the heading to edit it. The list searches the whole
   chapter and shows up to 20 results at a time.
2. Use **Move section** beside the heading to move it with its text and subheadings.
   A heading inside a quotation travels with the quotation. Choose an earlier heading
   to move before it or a later one to move after it. The move takes effect immediately
   in the working draft. Only headings at the same level under the same parent qualify.
3. To change your mind before moving, choose **Cancel** to pick another section or close
   the list. Narrow a selection that straddles a boundary. Reopen the list if the draft
   or selection changes. **Undo** and **Redo** change the order in the editor.
4. Check the result and **Save draft** separately. The Book's table of contents, pinned
   versions, other languages and releases stay as they were.

A hidden spoiler stays blurred when its scene moves, including through **Undo** and **Redo**.
Selecting the spoiler itself can reveal it while writing. [Preview and the editor](../../../../packages/editor/README.md#inline-spoilers)
let you reveal the passage independently.

The action requires a heading outside nested blocks. Finish uploads and resolve any save
conflict first. Chapters containing footnotes or embedded references such as reader choices,
conditional passages or Atlas blocks retain ordinary outline navigation. These elements can
depend on other passages or their order. For an earlier save, use [Insert scene](#insert-an-earlier-scene).
See [two crossings in one draft](../../../../docs/research/product-visits/sceneorder.md).

## Link a public work to the opening

Open **Book opening** → **Document properties**. Search by name, link or Subject ID.
For matching titles, compare the short identifiers and open the public entry to check your choice.

If an entry is missing, choose **Add a public work**. The new tab starts with an empty public form.
Only enter information you want to share on the collaborative Wiki. Return to the original tab,
check the public name and choose **Link to draft**. You can also copy the Subject ID from the
creation receipt and paste it in the search box. **Save draft** keeps the reference private
until you publish the opening. Removing a reference leaves the public entry intact.

If the public name is unavailable, retry the read. If someone saved a newer opening, compare
it with your edits. In the same Book workspace you can link the created entry
to the newer draft. After leaving Studio or switching accounts, reopen your Book under its
author account and use the receipt ID to find the existing entry.

## Chapter drafts and the outline

When writing a placed chapter, use the Book sidebar to switch chapters. On a phone, tap
the Book title to open the same list. The [chapter window](../../../../services/kernel/src/content/hosted-authoring.md#chapter-windows)
opens at the exact placement. Scroll in either direction for adjacent chapters. The list keeps up
to 100 titles on screen and holds your place as it adds earlier rows. Chapter numbers follow reading
order. Unavailable chapters keep their numbers. Part headings do not use a number.

Search by title, Part path or chapter number. **Enter** opens the first match if you can edit it. **Escape** clears the search and restores the list you were browsing.
**Back to current chapter** returns to the editor's chapter. Each search reads successive intervals
as needed. When the first interval is empty, the open list checks up to 64 more while visible and online.
**Stop checking** keeps the last number for resuming. With matches already on screen, scroll to see more.
After ten consecutive empty intervals at a scroll edge, the earlier or later control takes over.
A temporary failure offers **Retry** at the interrupted edge. The working text stays open.

Open the menu beside the chapter count for other Book actions.
**Table of contents** returns to the Book for organization, reused Posts and publication.
**Edit outline** opens one page at a time, including for Books beyond the full outline limit.

After you replace a chapter version or add a destination, Studio checks the saved outline before showing
chapter links again. If the links stay hidden, choose **Table of contents** to reopen the current outline.
The receipt confirms which revision you saved.

**New chapter** opens a blank editor. **Save draft** stores a private working document. **Chapter drafts** lists the Book’s documents independently
of the outline, including a chapter saved just before an interrupted placement. A page can be empty and still
offer a continuation. Choose **Preview** beside a draft to read the saved version listed on this page.
When a page repeats a title, choosing it first previews the exact saved text. Choose **Edit latest draft**
to open the current working text, which can be newer. Unique titles open the current draft directly.
Opening another preview closes the first. Escape returns to the same row. Returning from the editor
focuses and marks the document by identity. After a save, look for it on the refreshed first page.
Saving from a private preview keeps the confirmed text in view. Escape returns to writing.
Use the back arrow to return to **Chapter drafts** at the same page and document, even if another
chapter has the same title. After a save or a detected conflict, Studio starts at the first page because
recently updated drafts move to the top. If the page has expired, reload the first page to choose again.

Use **Find in drafts** to search the text of saved chapters across pages. The
[search](manuscript-contract.md#find-a-passage-in-saved-chapters) follows the list by recent
update, including unplaced chapters and translations. Enter a phrase and choose **Search**.
Compare the highlighted excerpts and document references. Choose a page number to move
between result groups. Select a passage to edit those words
in the current draft. The back arrow returns to your result. A single lookup ends after
a save because the order can change.

To read across ruby annotations, open another chapter and choose
[Reference → Find in drafts](manuscript-contract.md#find-a-passage-while-writing).
For example, search for 渡船 even if 渡 and 船 each have their own pinyin.
**Results** returns to the selected excerpt. **Write** resumes your chapter.
The editable search in **Chapter drafts** stops at each ruby boundary.

To check a recurring name, choose **Review in order** in the first result group.
The editor selects the first match. **Show passage** selects it again. Choose **Keep and next**
to leave this wording in place, or type over the selection, **Save draft**, then
**Continue review**. A saved name that still matches can appear again. Rewriting earlier
text can restart that chapter. The count includes only words you explicitly kept.

Use the back arrow to see what remains and **Continue review** to resume at the first
unchecked passage. **Continue search** scans further when that group runs out. A new
query, another search or leaving Find in drafts ends the pass. Other saves can move a
draft ahead of the cursor. Search again for a final check. **Chapter drafts** or Escape
closes the search.

The chapter title wraps as you type. When it scrolls out of view, choose its name in the toolbar to return to the title.
**Preview** reads the current text before or after saving. Choose **Write** or press Escape to return
to the same editor. Outline placement controls stay in Write mode. The preview uses images available for the exact saved source. New local images
remain in the editor until saved. An upload or an incomplete snapshot blocks preview.

In a Blocks opening or chapter, choose **Video** or type `/video` to [cite a work or an exact cut](../../../../docs/products/knowledge/cite.md#cite-a-video-passage).
The draft stores your caption, time and work ID. Opening the draft
does not look up video titles. Searching the catalogue and choosing a cut are explicit actions.
An online reader can open an admitted video after publication. Offline reading keeps the caption and time.

**Choice wording** lists each option in manuscript order, including those hidden on some paths.
To follow a decision, return to **Write** and [play the draft](#play-an-unpublished-chapter).

For a Gamebook, insert a [reader choice](book-structure.md#interactive-chapter-choices) with
**Insert** → **Reader choice** or `/choice`. You can create a private destination while editing the choice.
**Add to Book** places that destination at the end of the outline immediately. Save and place
the chapter that contains the choice separately.
[Conditional passage](book-structure.md#write-a-conditional-passage) lets you vary the next paragraph
based on a remembered option, flag or counter. The chapter draft holds the text and rules together.

After saving, the outline uses the saved title by default. To propose a different title,
choose **Review** → **Placement title** and apply it. Choose **Review addition to outline**. The review shows the saved text, licence and proposed chapter title. Expand **Exact document version**
to compare the revision and digest before adding a new occurrence at the end of the outline. After confirmation, choose **Resume draft** to revise that occurrence, **New chapter** to continue
writing or **Edit outline** to organize the Book. For a first release, review the opening’s visibility
before [preparing the Book](release.md). Preparing a candidate keeps it private.

When two chapters share a title, check their positions and open **Inspect version** to read the
ending before choosing one for publication. In an outline edit, check the destination and the
following entry before saving. **Technical details** shows the exact references for your edit.
Selecting a short reference copies its full value.

After signing in again to the same account, **Resume draft** checks current ownership.
The editor still requires the same occurrence and outline revision. No draft changes are submitted.
A draft list or new chapter link reopens that destination after its own ownership check.

To change an existing placement, open its chapter from the table of contents. The link identifies
one occurrence and one outline revision. Studio checks the current owner and revision and reads only
that placement's metadata before opening the working draft. A resume link must match the requested document.
A release diagnostic can also name a specific language and field. Studio checks the language before focusing
the field. A changed outline requires a fresh selection. **Open book** returns to the current outline.
The bounded outline editor also offers direct editing from each placement.

The editor shows the destination Book and the original placement title while you edit and review the latest working version. It identifies the version
pinned to that occurrence. **Version history** reads an exact saved version without
replacing the working copy. Saving an edit leaves every pin in place. **Review outline change** and **Use this version in the outline**
update just the selected occurrence after a fresh document check against the reviewed version and a conditional
write against the observed outline revision. The confirmation shows the reviewed table of contents title,
which can differ from the document title and the previous placement title. The return to the outline reads the current owner and outline page.

## Prepare a reading copy

After **Resume draft**, finish and save your changes. Return to **Chapter drafts** or the Book.
Open **Export & print**, add a byline if needed and select **Choose chapters**. This reads the
saved opening and placed versions, including older pins. Unplaced drafts stay out of the file.

Suppose two chapters are called _The night watch_. Use **Shortest first** to find a likely
stub, then open each title to read the text and compare versions. Uncheck the unfinished
occurrence. Search and sorting leave the output order unchanged. **Preview .txt** shows the
actual text and the source notes at the end. If you left out chapter 13, check that 14 follows 12.
**Change selection** returns to your choices. **Download .txt** requests a private file
on this device. Closing clears the selection. Neither the outline nor a release changes.

For a [plain text sample](manuscript-contract.md#preview-a-chapter-sample), choose **Chapter sample**.
Five three-word chapters and a three-word opening give about 18 words in the manuscript and
15 in the sample. Check the chapter text and estimate before choosing **Download sample .txt**.

For another pass, use [Selection & order](manuscript-contract.md#reuse-a-selection) to save a private
selection file before closing. After inserting a chapter, reopen the file against a fresh review.
Check the old and new numbers before accepting. Moving chapters for the copy omits part headings.

For an [offline ebook](manuscript-contract.md#read-an-epub-proof), choose **EPUB proof**.
Give the copy a title. Open the numbered entries to check their order and wording, including
any notes in the prose. Choose **Download EPUB**. Open the saved file in your reader before
sharing it privately. [Comparing ebook tools](../../../../docs/research/product-visits/proofbook.md)

For a [paper proof](manuscript-contract.md#print-a-paper-proof), choose **Paper proof** from
the same selection. Read each section, then check all the page breaks in **Print proof**.
[Comparing page sides](../../../../docs/research/product-visits/pageproof.md)

[Export options and limits](manuscript-contract.md#export-a-private-manuscript) ·
[Export from a trusted host](manuscript-export.md) ·
[Choosing a compilation tool](../../../../docs/research/product-visits/draftdesk.md)

## Ask for corrections to one chapter

Open the saved draft in **Chapter drafts**. Choose **Review** → **Chapter review copy**.
By default, every image stays hidden. Under **Include image descriptions**, check only the
numbered lines you want to share. Each shows the exact text, even if a drawing appears
more than once. Only visible top-level images with suitable single-line alt text appear.
Concealed and decorative images stay hidden. The chapter still needs some editable prose.

Select the ID beside **Current saved draft** to copy the full version ID. Choose **Download .txt**.
Keep the ID with the original file and send a copy privately. It contains only the saved chapter.
The manuscript export and paper proof are for reading. They cannot be used for this comparison.

Check the editable paragraph count and any hidden blocks before sending a mixed chapter.
For example, in `[1] At dawn the ⟦1 Silver Gull⟧ sailed.` the reviewer can change “dawn”
or “sailed” while the ship’s name stays italic. Keep everything inside ⟦…⟧ and the brackets
themselves intact. On `[3] ⟦ALT⟧ A figure waits.` the reader can change “A figure waits.”
Keep the description on one line. A line with ⟦—⟧ stands for an omitted block, such as a paragraph containing
a link. Keep the header, title, instructions and numbered lines in order. Save as UTF-8 text.
If Studio flags a number, restore that line from the download and redo just the plain edits.
A new save requires a fresh copy.

Reopen **Chapter review copy** on the same draft. Check the same description lines again
before choosing **Compare returned file**. If the header differs, follow the
[first-line check](../../../../docs/products/creation/studio.md#check-a-returned-chapter).
Read each change. Check **Use this paragraph** or **Use this description** where you want
the correction. Studio protects changed or deleted blocks and images that moved to another
position. **Cancel** clears both sets of choices.
If someone also edited the outline, **Continue in private draft** opens a new
comparison without that placement. Your writing stays in this chapter. Saving
updates only its private draft. To change where it appears, open the Book again
and select the occurrence in the current table of contents.

**Apply to draft** brings the selected edits into the editor. Use **Undo** in the confirmation
immediately to restore the previous working draft. Use **Save draft** to keep the result privately.
[Comparison limits](manuscript-contract.md#review-a-returned-chapter) ·
[When to compare in another editor](../../../../docs/research/product-visits/returnproof.md) ·
[Protecting marked text](../../../../docs/research/product-visits/reviewmarks.md)

## Recover a save

When the result is unknown, keep this visit open and choose **Retry the same operation**. Studio
reuses the original command and key. Once it has a receipt it retries only the readback. You can
copy your writing while the result is uncertain.

When a save conflicts with another session, the comparison opens above your writing. Check
the chapter and the two version numbers. **Starting version** shows what you both
started from. When you edited different paragraphs, the review proposes keeping
both changes. If you edited the same paragraph or title differently, choose **My
edits** or **Latest save** for each. On a phone the options appear one above the
other. You can keep typing below the comparison. This updates the comparison and clears
prior choices. **Cancel** leaves your unsaved writing in place. Use **Compare with latest draft**
to reopen the comparison or retry an interrupted read.

**Apply to draft** brings the reviewed title and paragraphs into the editor together.
Use **Undo** immediately to return to your previous writing and the conflict.
Read the result before choosing **Save draft**. Another save can require another
comparison. The outline and published versions stay as they were.

If paragraphs moved, references changed or the [comparison limits](manuscript-contract.md#concurrent-chapter-edits)
are exceeded, review the complete drafts. **Preview** shows the latest saved copy.
**Keep only my version** reveals **Keep my version for editing**. This keeps your
entire local title, text, licence and references. Your next save replaces the other
edits unless you add them back first. The Book opening uses whole-version review.

For a separate copy, expand **Copy my writing**. **Copy title and plain text** preserves the
wording. **Copy body as JSON** keeps the structure of the body. Neither copy includes uploaded
files, the licence or Subject references.

After a chapter save conflict, **Edit latest draft** opens the current saved version of the same document.
This also works for a new chapter once the first save has been acknowledged, even when another
session changes it before Studio can show the result. If you have unsaved edits, choose **Stay** to
keep them or **Discard edit** to fetch the latest version.
Review the latest text before applying your changes again. Reopening does not retry the failed save
or update any outline pins.

To recover structured text, reopen the latest private draft and choose **File** → **Restore text from JSON…** before
editing. Preview the copy and choose **Use as unsaved body**. This replaces the working text and
images, keeping the current title, licence and Subject references. Review the result before saving.
Use a plain text copy for bodies over 1 MiB or with unsupported links, media or references.

After changing a placement, **Find last edited chapter** looks up that occurrence
in the current outline. If a chapter has become unavailable, you can still select its slot for removal.
Confirming removes just that occurrence from the draft. Earlier releases keep their original outlines.

## Play an unpublished chapter

Open a chapter from its placement in the table of contents. Choose **Review** → **Play draft** →
**Play from opening**. Studio uses the Book’s current Gamebook opening when that placement
is still available, or the first accessible chapter. If Studio cannot reach the current
release, choose **Retry the same operation** to check its opening again. To try a different opening, choose
**Route inspector**, find the chapter and choose **Use as trial opening**. This changes only
the trial in this editor.

The [trial](book-structure.md#draft-trials-and-route-inspection) includes your current text, even
before you save. Other placements keep the versions in the draft outline, including other uses
of the same chapter. Studio marks unsaved edits and a saved version newer than the outline.
Retry a failed read at the same decision. A missing destination points back to the choice that
led there.

- Open **Story state** to see which values changed, why options are hidden or disabled and
  where a detour returns. Select a decision to open its source or choose **Rewind here** to
  try the other option.
- Choose **Back to editing** to return to your text. **Resume trial** uses the same versions and
  decisions as before. **Replay after edits** runs the most recent route against the edited draft.
  If a step no longer works, choose **Go to source**, repair it and replay again.
- Choose **Record this route** to keep the path so far and stay in the trial. **Record and open
  inspector** keeps it and opens the list for replay or removal. With a recorded route, choose
  **Open route inspector** to view the list. Returning to the editor or rewinding also keeps
  a completed sequence of decisions.
  In-memory routes last until you close the editor. Playing here leaves your reader progress
  and publication unchanged.
- To try the path in another editing session, choose **Save playtest report**, review the steps,
  add an optional note and choose **Download JSON**. Check for `playtest.json`. If you cancelled
  or the file is missing, choose **Download again**. Leaving the review clears the note.
  Choose **Back to trial** to keep playing. Keep the file private. Open the same Book and
  language, then **Review** → **Play draft** → **Open playtest report**. Choose the file and review it
  before **Replay**. A changed draft can stop at an earlier decision. Follow **Go to source**
  and use **Replay after edits** after applying a repair.
- For several paths, choose up to four files together or add them one by one. **Check reports**
  compares them with the same working draft. **Replay** one result and use **Back to reports**
  to compare another. After **Go to source** and an edit, reopen **Open playtest report**
  and **Check again**. **Clear list** removes the selection. Leaving the chapter also clears it.
- **Try this choice** starts a simulation at that decision. Before answering, set **Assumed values**
  and choose **Replay** to apply them. Simulations leave the paused trial and its coverage alone.
- Open **Why this passage?** when conditional text appears. If several passages appear together,
  select one by its position and opening words. Read the current value in parentheses beside each
  condition. At trust 5, both `trust < 6` and `trust ≥ 5` match. The first alternative with all its
  conditions met wins. If none qualify, the default appears. Expand **Read when** for longer lists.
  Select a condition or **Default shown** to reach its source. After editing, try the choice again
  with the same values.

In **Route inspector**, choose **Search entire outline** to find a chapter by number, title or part.
Compare repeated titles by their placement and part path. **Check incoming links** reads up to 20
additional chapters at a time. Follow an outgoing destination to inspect that chapter, or select
the option text to edit its source. **References** lists the conditions that read a value in this
chapter or use a value it changes. Select a condition to reach its exact rule in an option or an
alternative passage. An appendix can intentionally have no incoming choice.

Open **Choice coverage** from a trial or the inspector to find an answer you have yet to try.
Review how you get there. **Try choice** repeats the earlier answers and takes the selected
option. With a group of answers, **Revisit decision** takes you back to choose the combination.
Use **Return to original** to restore your previous trial, then check coverage again.
**Routes to endings** separates paths even when they reach the same chapter. Compare
**Stops and loops** if the ending you expected is missing. The sample can miss other paths.

**Sample routes** replays recorded paths first and then tries a limited set of paths from the trial
opening. Check the coverage and any limits shown alongside the results. A warning means the sample
encountered a problem or missed an exit. You can replay the inputs and try a different path.
[Publication checks](#opening-visibility-and-publication) run separately on the exact release.

## Reuse an earlier version

Open **Version history** and choose **Inspect version**. You can inspect a version while editing. To reuse it,
finish any uploads and save your current edits first, or discard them when leaving the editor and reopen the
document.

Expand the comparison to see changes to the title, blocks, licence and Subject references since the
selected version. A short excerpt locates the first change in visible text and omits spoilers.
The comparison uses the latest saved draft. Unsaved edits stay in the editor. If Studio detects a
conflict, it hides the comparison until you reopen the draft. If a version was temporarily unavailable,
closing its preview after a successful retry reloads the history page you came from.

Compare **Current saved draft** and **Selected version**, then choose **Copy into working draft**. Studio checks
the exact version and its private images again. The title, text, licence and Subject references become unsaved
changes in the same document. A changed draft or unavailable source prevents the copy.

Review the working copy and choose **Save draft** to create a new revision. Save still requires the current
saved revision you started from. Copying and saving leave the outline, visibility and releases unchanged.

### Find a passage you cut

Open **Version history → Find in earlier versions** in the chapter. Enter a few words and
choose **Search**. Studio looks across up to three pages, even through an empty one, and
stops at the first matching save. Check the excerpt and block numbers. **Continue search**
can look for another match on the same page. Choosing a page repeats your submitted search
there. If a read stops, try again from the interrupted version.

[Search](manuscript-contract.md#find-a-cut-passage) uses the same text as the **Blocks** list.
Words can span formatting within one block. Blocks with hidden text, links or unsupported
content stay out. Check the block numbers and choose **Inspect version**. **Results** takes
you back to the match. With your edits saved, **Insert scene** opens the matching blocks.
Switch to **Sections** to compare identical headings in context. Select the range yourself.

### Insert an earlier scene

To keep your new ending, inspect a previous save of the same private chapter and choose **Insert scene**.
Save any outstanding edits first. You can cancel the review without changing a word.

1. Find a heading by its opening words and block numbers, or choose **Blocks**. Adjust the first and last
   blocks and read the formatted passage. The [scene selection rules](#start-a-chapter-from-a-scene)
   apply. A blocked passage, such as one containing a spoiler, must be narrowed or left out.
2. Select **Choose insertion point**. Search the current chapter by text or block number. Select the block
   that should follow the passage, or **End of chapter**. Check both versions, the selected range and
   the text on each side. **Change location** lets you try a different position.
3. Confirm with **Insert scene**. Studio checks access, the earlier text and the latest save again.
   If the chapter changed, reopen it and review the location again. The earlier save, current chapter
   and combined text must each fit within 2 MiB, 20,000 nodes and 64 levels.
4. **Show passage** takes you to the new blocks. **Undo** restores the prior draft until your next edit
   or save. The copied blocks have new identities. The current title, licence, Subject references and
   existing blocks stay intact. **Save draft** creates a private version. The outline still points to
   the version you placed there.

See [recovering a scene](../../../../docs/research/product-visits/scenereturn.md) for an example with two
identical headings and a revised ending.

## Reusing a Post

An original chapter needs no Post. For a chapter that reuses a Post, choose **Permission for this saved
version** in the draft outline. You can also open a saved Post translation in the language editor.
Studio checks permission for that version and Book when the controls open. Check the Book, text
and result before granting or revoking permission. If the lookup fails, choose **Check existing permission**
to retry. The check leaves access and publication unchanged.

Only the Post author can grant or revoke permission. Revoking can make that version unavailable to
readers of this Book. It leaves the original Post and other Books unchanged. If the result is unknown,
stay on the page and retry the same action. Once the retry succeeds, Studio checks the current permission
for that version and Book again. Another tab may have revoked or replaced it since the original action.
After leaving, reopen the exact version and check again.

## Opening visibility and publication

**Book opening** edits the title, opening text, licence and optional Subject references.
**Review visibility** shows the saved version and explains the effect of the choice. You can publish
the opening before releasing a single chapter. In **Works**, open the published introduction in
the [public reader](../books/reader/contents.md#book-opening). Readers can follow the references
they have permission to see. Private chapter drafts stay in Studio.

Choose **Share opening** after publication or when reopening the Book in Works. Check the public title
and Book ID, then copy the link. Readers reach the current introduction and any available contents
at that address, even before a catalogue entry exists. The separate chapter links retain their release.

**Full title lookup settings** loads the author's [discovery decision](../../../../services/kernel/src/content/manuscript.md#find-an-independent-opening-by-full-title)
on demand. Compare the exact published revision and title before offering consent. A changed
decision requires a fresh read. Before turning off lookup and after the setting is confirmed off,
explain that the link still works while the opening is public. Point authors to **Book opening** →
**Hide entire book…** for the separate withdrawal review.
**Check this title in Books** opens a separate catalogue search with only the published title
and the Book type. Review the [reference](#link-a-public-work-to-the-opening) independently.

Opening the dialog and choosing **Copy link** each check the same public opening revision anonymously.
Use publication metadata when there is a release. Before the first release only the public opening
point read is available. Return just the title to Studio. A changed or withheld opening retires the
address. A clipboard failure leaves the checked address selectable. Listing Books performs no share reads.

After publication, choose **Save draft** to correct a title, introduction or Subject reference privately.
**Private opening update** marks a saved difference. Follow the [reader link](../books/reader/contents.md#book-opening)
to check the public version. Readers keep the same introduction and chapters at their existing addresses.

- **Review opening update** compares the published opening with the saved draft. Expand the comparison to
  check the changed fields. When adding the first public references, compare the Subject IDs and
  available public names above the changes. **Retry missing names** only reloads unavailable names
  on that page. **Cancel** keeps the update private. **Publish updated opening** replaces the public
  version. Full title lookup stays off while the opening has references, even if a name is unavailable.
  The opening link still works even if catalogue search has no result. You keep control of the original.
  The Wiki remains open to contributors and the references add no author credit.
- **Review** → **Discard changes…** compares the same versions. Confirm to save the published version back into the draft.
  The earlier draft stays in version history. Leaving the review alone keeps it unchanged.
- **Hide entire book…** shows the published title and identifies the current release when available. A
  different draft title appears separately. **Hide book and all releases** stops public access to the
  opening and every chapter, including through older links. Your latest draft and releases stay saved.
  Publishing again can restore access to eligible releases.

If the published title is unavailable, check the opening link and revision. **Retry loading details**
refreshes the review without submitting it. You can still hide the Book. If the saved opening changed,
choose **Reload saved draft** and review the new version before deciding.

If confirmation is interrupted, retry the same action to find out whether it succeeded. Once Studio has a
receipt it can retry reading the result without repeating the write. If another editor changed the saved
version, keep a copy of unsaved writing and reopen the Book to review its current state. Reopen after a
publication change to refresh the chapter release controls.

Open the Book by title. For an original Book with a current release, **Prepare and publish**
offers **Review one chapter for publication** above the complete selection. A saved outline
change also offers that review. Reopen the Book to replace the whole table of contents from
the new outline. The previous checklist cannot include the new chapter.

For a complete release, check the working table of contents. Its numbered chapters refer to
placements, even when two titles match. Choose
**Inspect version** to read the saved version used here. When an original chapter differs from the
current release, **Compare versions** shows both texts at that placement. The latest private draft
may differ from both. **Pinned version** shows the exact revision and digest.

For repeated titles, a later chapter identifies the earlier placement with the same text, another
version of the same source, or a different source. **Compare chapters** shows just the two different
versions used in the table of contents. Inspection and comparison leave the checkboxes unchanged.
In a partial review, a comparison with an excluded chapter uses the table of contents numbers and
identifies the chapter outside this release.

Select every chapter to include and choose **Review publication**. Studio checks the current release
again. Review numbers follow the proposed reading order. When they differ, the table of contents
number identifies the source placement. Removing a currently released placement from the next release
requires confirmation. Cancel to change the selection.

To publish a Gamebook, include the chapter where readers should start and every chapter reached
by a choice. Choose the numbered placement under **Gamebook starting chapter**. You can use the
same document twice and choose either placement. The starting chapter needs at least one choice.
With all counters at zero, enough options must be visible and enabled to meet the first decision’s
minimum. **Play starts here** marks the chosen placement in the list and in **Review publication**.

A new Book starts in reading-only mode. The next review of a current Gamebook keeps its starting
chapter visible even when you leave it out. Include it again, pick another selected chapter, or
explicitly choose reading only to end play in the new release. Check the current starting chapter
beside the confirmation. Earlier releases retain their own starting chapters and saved progress.
Replacing or adding a single chapter preserves the current starting chapter.

For a long Book, confirm the draft and publication versions in **Prepare the whole Book**. Enable
**Let readers play this book** and choose the starting chapter from the draft pages before starting
preparation. In a partial release, include that placement, every destination and their parent parts
in the submitted pages. A preparation keeps its original entry when resumed. To change it, start
a new preparation.

If a choice prevents publication, check the indicated placement, destination and body language.
For an omitted chapter in a direct release, include the indicated destination in the selection and
review again. For a broken link or a translation with different rules, choose **Go to source** where
available. Studio opens the affected chapter in a separate tab and focuses the indicated field.
Saving a translation leaves the default chapter in place.

Open [Translate](book-structure.md#translate-decisions-and-passages) in the target draft to bring
over the source decisions, conditions and effects while keeping existing translations. Fill in
missing alternatives, save and [attach the new version](book-structure.md#chapter-body-language-associations)
in **Chapter body languages**. Prepare the release again. The previous release stays available.

For an original chapter, **Edit latest draft** opens the working document for the inspected placement.
The working text can be newer. Leaving clears the selection. Save the correction, choose **Review outline change**,
then **Use this version in the outline**. Open the Book to review the corrected placement before publishing.
**Publish reviewed chapters** releases the reviewed versions. A release containing Posts requires
a separate acknowledgement and leaves their visibility unchanged.

If publication or withdrawal is interrupted, keep the review open and retry the same operation to
recover its receipt. The original request remains bound to the reviewed selection. Once confirmed,
the result offers reader links for the admitted release and exact chapters when available.
**Next release** returns to selection. A confirmed withdrawal clears any previous selection.

If you leave after preparing a release, reopen the same Book on this device. **Resume preparation**
checks the saved stage again under your current account. You can also reopen the private preparation
link. Publication still requires your confirmation.

For a single chapter, choose **Add a public chapter** or **Replace a public revision**.
Find the placement in **Book outline**, using **Next outline page** as needed. Select it
to open that exact saved version. A top-level addition starts at the end.
Choose another public position if needed. Review every parent part of a nested chapter.
A correction requires the matching public placement and retains its title, part and position.

Choose **Compare published chapter**. Studio compares that exact placement with the version
a signed-out reader could open at the time of the check. The same chapter can appear twice with
different versions. If Studio cannot confirm the public version, refresh the outlines before deciding.

Choose **Review edit** and check the Book, public placement and saved text. **Pinned version**
shows the exact source and digest. A newer private draft does not replace these words. Choose
**Edit review** to return to the selection. If the reply is lost, stay here and retry the same
operation. Once Studio confirms a snapshot, a failed outline read can be retried separately.
After **Confirm this exact publication**, use **Read** with the chapter title to check that
placement in another tab. Expand **Reviewed public placement**
for the published snapshot ID and the previous public outline. The Book heading returns
to Studio after publication.

In **Publication history**, open the Book history and inspect the dated release or draft.
Check reader access from the current release when an available chapter is present. Closing
inspection returns to the selected row. An empty release records withdrawal.

To take down just the current table of contents, choose **Withdraw current chapter release…**. Check the
published name and [current release](book-history.md#author-book-withdrawal) before confirming. A different
saved name belongs to the private draft. If the name is unavailable, check the Book and release IDs.
The opening stays visible. Earlier links still require current access. Withdrawal is available even if an
unavailable chapter prevents editing the whole outline.

## Move a Book or chapter to Trash

Open **File** in the Book opening or unplaced chapter. Review the removal and confirm the current version.
Moving an opening to Trash hides the whole Book and its releases. Moving a chapter hides it everywhere
it appears. Other chapters and reused Posts keep their own identities. To remove a single placement,
edit the outline.

The author can restore an eligible document from account Trash for 30 days. Restore the Book before
a separately withdrawn chapter. Clearing or expiry closes self-service and retains versions, titles,
images and placements on the platform. Outstanding moderation restrictions still apply.
[Erasure and recovery](../../../../services/kernel/src/content/manuscript-protection.md#erasure-and-recovery)

## Recovery and private access

With [chapter recovery](../settings/privacy.md#local-drafts) on, reopen the same chapter or the same
blank new chapter of this Book in the same tab. Studio can put the unfinished title and formatted
text back after checking the author, authorization epoch, chapter, language, placement and saved
version. A targeted search or review keeps its selected passage. A competing version or unresolved
save leaves the editor alone. Use **Compare with earlier writing** and copy any passages you need
before discarding the earlier copy. Check **Chapter drafts** after an interrupted first save.

After 750 ms without an edit, or when the page hides, the browser keeps up to two unfinished
chapters for eight hours each. Each record must fit in 1 MiB and round-trip without repairs.
Hidden passages and eligible links are included. Attachments, interactive choices, uploads,
unfinished snapshots, version copies and changes to subjects or licences cannot be recovered
this way. Outline edits stay separate. If a later edit falls outside these limits, the last eligible
text can still be compared without replacing the open version. It keeps its original expiry.
If both spaces are full, the next checkpoint can use a space that has since cleared or an
expired copy whose editor has closed. An open Studio editor keeps its space while idle. If a copy fails, protect the text before leaving.
An acknowledged save or deliberate discard clears only that editor's working copy.

This convenience cannot protect closing the tab, switching accounts or losing the device.
**Save draft** still creates an account version. [Download a chapter backup](manuscript-contract.md#chapter-backup)
to transfer eligible prose privately. Recovery never creates a version, places a chapter or publishes it.

The shared rich editor blocks saving a pending or invalid snapshot and waits for outstanding image uploads.
For an existing Book you can dismiss a stalled upload, retry the same image reservation or replace a
rejected file. Saved images use the exact private revision and digest in
both the editor and historical review. The shared departure guard covers unsaved changes, pending writes and
unknown results. [Recover a save](#recover-a-save) in the same visit. A new session, including one
for the same account, retires pending reads, selections and retries. If the workspace ends, choose **Reopen your books**
to load the current account’s inventory. Open the Book and choose **Chapter drafts** to recover a saved
chapter that was never placed. Pending commands never transfer to another session.

[Private manuscript operations](manuscript-contract.md) · [Command recovery cases](manuscript-editor-visit.test.ts) ·
[Chapter history and departure](manuscript-workspace.test.tsx)
