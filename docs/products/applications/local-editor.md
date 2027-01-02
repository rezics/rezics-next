---
title: "Local Editor"
description: "Edit a Markdown file on your computer, preview it and keep both versions if the file changes."
---

Local Editor is a standalone desktop app in private development. Work directly on a
file without signing in, looking up a Subject or creating a hosted draft. You can
keep the whole manuscript on your computer.

## Write and preview

1. Start writing in **Untitled.md**, or choose **Open** and select a UTF-8 `.md`
   or `.markdown` file up to 16 MB.
2. Write in **Source**. The highlighted line number tracks the cursor. Choose
   **Live Preview** (the eye) to read beside the source, or in its place in a
   narrow window. Choose **Source** (the pencil) to return. Both views use the
   same text and undo history. The preview never rewrites the file.
3. Choose **Save** to update the file or **Save As** to create a copy. Pick a new name
   for a copy. Save As leaves existing files alone.

On a blank page, **Open** is beside the filename. Once you start writing,
the manuscript navigation controls take its place. In a narrow window, use
**File** for **Open**, **New**, **Compare with**, **File links** and **Save As**.
**Save** stays on the toolbar.

## Write lists and tasks

In **Source**, put the cursor at the end of `- [x] Charge recorder`.
Press **Enter** and type `Pack the cable`. The new task starts unchecked
at the same indentation. **Live Preview** shows both states. Its boxes
are read-only. Use **Source** to make changes.

- Place the cursor anywhere on the task's first line, with no selection.
  Choose **Task** (the square beside **Proof**) or press **Ctrl+Shift+Enter**
  (**Command+Shift+Enter** on macOS) to check or reopen it. The button's
  accessible name is **Toggle task**. It stays pressed for a completed task.
- Press **Enter** on a new, empty item to clear the marker and indentation
  and return to prose. **Shift+Enter** inserts a line break without a new
  marker. **Tab** and **Shift+Tab** move focus between controls.
- Press **Ctrl+Z** to undo one continuation, exit or toggle and **Ctrl+Y**
  to redo it. On macOS use **Command+Z** and **Command+Shift+Z**. Save as
  usual to keep the changes.

Start a task with `-`, `*` or `+`, a space, `[ ]`, `[x]` or `[X]`,
then a space and the task text. Plain bullets continue too. Numbered
items such as `09) Set up` continue with `10) ` and leave later numbers
alone. Brackets in numbered items, escaped markers and code examples
stay literal. If a link definition could make `[x]` a link, edit the
brackets by hand.

## Read a linked file

Keep your draft open while you check another Markdown file. For example,
extract a [notebook reading copy](../personal/knowledge.md#take-selected-notebook-pages-with-you)
and open the parent page. You can leave a sentence selected while reading.

1. Choose **File links** or press **Ctrl+Shift+L** (**Command+Shift+L** on
   macOS). Filter by label, path or heading, then press **Enter**. In Live
   Preview, the file button after a paragraph reviews its links directly.
2. Read the path relative to the folder containing the draft. In
   `[West](../West%20Bay/Index.md#Night%20watch)`, go up one folder, then
   look in **West Bay** for **Index.md**. Use **Choose file** and check
   the folder in the system picker. A different filename stops the read.
   The editor cannot verify the folder. Two files can have the same name
   and heading. Use **Choose again** to correct a mistake or refresh the copy.
3. Read the chosen text or use **Find in chosen file**. Press **Enter** for
   the next match or **Shift+Enter** for the previous one. Clear the search
   to revisit a unique heading suggestion. A fragment such as `Night%20watch`
   suggests a heading by title, ignoring case and allowing hyphens for spaces.
   Missing or repeated headings leave the choice to you.
4. Choose **Back to draft** or press **Esc** to drop the copy and return
   to your writing. The file, selection, undo history and any external
   change warning stay in place. Use **Open** separately to edit another file.

The list shows relative Markdown links in the current preview range,
20 at a time. Only the first 64 linked text blocks get inline buttons.
In long manuscripts, move to another excerpt or place the cursor near
the link in Source. A code fence outside that excerpt can change how
Markdown is interpreted. Check Source if a result looks unexpected.
Web addresses, absolute paths, images and code examples in the parsed
range stay outside the list. Use forward slashes and explicit `.md` or
`.markdown` names. Paths with queries, ambiguous percent escapes or encoded
separators are omitted. The picker reads one UTF-8 Markdown file up to
1 MiB. Text is read-only and paged. Its links and images are inert.
See [two folders with the same Index](../../research/product-visits/linkedfile.md).

## Find a scene

Choose **Outline** or press **Ctrl+Shift+O** (**Command+Shift+O** on macOS).
Type part of a heading, including Japanese text, to search the whole manuscript.
Choose **H1–H2** to see just the first two levels, or **All levels** to include
every scene. Use the source line number to tell two chapters with the same name apart.

- Press **Down** to enter the list. Use **Up** and **Down** to move, **Home** and
  **End** to reach the first and last match, or **Page Up** and **Page Down** to
  skip a page. Press **Enter** to jump. **Esc** closes the outline.
- In **Source**, continue writing at the chosen heading. In **Live Preview**,
  inspect the heading, then choose **Source** to edit there. If a heading has no
  reliable preview match, the editor takes you to its source. In a compact window
  the outline closes when you jump.
- The outline updates after you pause typing. Add a heading with `# Chapter` or
  `## Scene` on its own line. Underlined Markdown headings also work. Examples
  inside code fences and HTML blocks stay out of the list.

For long manuscripts, Live Preview shows an excerpt with its line range. Use
the arrows by the line range to read nearby passages. Formatting that crosses an
excerpt boundary can look different. Source, undo and saving still cover the whole file.

## Move a section

In **Outline**, use the double arrow beside a heading. With a heading
focused, **Alt+Up** or **Alt+Down** previews one step in that direction.
Enter on the heading still jumps. The heading, its body and all its
subheadings travel together. Headings in lists and quotes are jump targets
only. A move keeps the same parent and heading level.

1. For a nearby change, preview **Move up** or **Move down**. To move
   farther, open **Choose destination**. Search by heading or opening
   words. This list includes eligible headings hidden by the Outline filter.
   Use original line numbers to distinguish repeated names.
2. Press **Down** to enter the list. Use the arrow keys, **Page Down**,
   **Page Up**, **Home** or **End**, then **Enter** to preview. **Back**
   leaves the previous proposal in place.
3. For an earlier destination the preview starts **Before** it. For a later
   destination it starts **After** it. Switch sides or **Change destination**
   until the opening words on either side are right. An unchanged position
   leaves **Apply to Draft** unavailable.
4. **Esc** cancels the move. **Apply to Draft** returns to Source. A selection
   inside the section moves with it. Otherwise the cursor goes to its heading.
   One **Undo** restores the whole previous order. **Redo** restores the move.
   **Save** checks for external file changes separately.

If a move would change which lines are headings, try the other side of the
destination or check Source for a missing blank line before an underlined
heading or an unclosed fence. If the draft changes during review, cancel
and choose the section again.

The file keeps its original line breaks. If the last section has no final
newline, the breaks between the exchanged ranges stay at the join.
See [two crossings with the same title](../../research/product-visits/chaptermove.md)
and [a destination on the second page](../../research/product-visits/outlinejump.md).

## Find words across chapters

Choose **Find** or press **Ctrl+F** (**Command+F** on macOS) in Source or Live
Preview. A short selection in Source fills the search field. Type a word or phrase
from the Markdown, including any punctuation. Turn on **Match case** if needed.
The search includes unsaved edits and text outside the preview excerpt. If a
phrase from the preview has no matches, check how the words are marked up in
Source or try a shorter phrase. If the search fails, choose **Retry**.

- Check the words around each match. Two occurrences in the same paragraph
  have different columns. The first highlighted result starts at or after the
  start of your source selection, wrapping to the beginning if necessary.
- Press **Down** to enter the results. Use the arrow and page keys as in Outline.
  The arrows beside the result range move a page at a time.
  **Home** and **End** reach the first and last results across all pages. **Esc**
  or **Cancel** keeps your place, even while the search is running.
- Click a result or press **Enter** to select those exact words in **Source**.
  Typing now replaces the selection. Use **Back** to resume writing where you
  left off or return to the preview excerpt. **Forward** revisits the other place.
  On Windows and Linux use **Alt+Left** and **Alt+Right**.

Back and Forward also work for Outline jumps and **Go to Source** from Compare.
They leave edits intact. Use Undo for text changes. A new jump after Back replaces
the forward path. Saving a copy keeps your place. Opening another file or starting
a new manuscript clears both directions once the switch succeeds.

If the file changes on disk, Find still searches your open draft. Use **Save**
to check for a conflict and **Compare** to inspect the other version. A word
added only on disk will be absent from your search results.

## Return to an earlier place

Choose **Jump history** beside the Back and Forward arrows or press
**Ctrl+Shift+J** (**Command+Shift+J** on macOS). Each arrow and number
shows how many steps the trip would take.

- Choose a row or filter the displayed words, line numbers or view.
  **Source** highlights selected words. **Preview** shows the nearby
  heading or the excerpt range. Use **Down** to enter the list, **Up**
  and **Down** to browse, **Home** and **End** to reach its ends and
  **Enter** to jump. **Esc** closes the list without moving.
- To alternate between two places, open the list again and press **Enter**.
  **Return** goes straight to the place you left. Back and Forward still
  visit the stops in between.
- Opening Live Preview in a short manuscript starts near the selection's
  heading when the editor can match it. Switch to Source to edit the
  selection. Switch back without changing the selection or text to resume
  reading. Typing, selecting, scrolling and switching views add no steps.

The list keeps up to 50 places in this visit. It follows edits and section
moves. If an edit removes the selected passage or a move splits it, check
the cursor before typing. Save and Save As keep the list. A file conflict
stays open while you navigate. A successful Open or New starts a fresh list.
See [two crossings and a letter](../../research/product-visits/writereturn.md).

## Replace a name across chapters

Open **Find**, search the draft, then choose **Replace**. Enter the new name
on one line. Use **Match case** to distinguish a person called Mira from a
boat called MIRA. Check the context too. A star can have the same spelling as
the person. The search includes Markdown such as link destinations and code.

- **One occurrence.** Check the highlighted line and column. **Replace next**
  changes it immediately in the draft and advances past the new text. To skip a
  match, use the arrow keys in the list. At the end, **From start** returns to
  the first match without editing. This matters when changing Mira to Mirabel.
- **Several occurrences.** Click rows or press **Space** on a result. Continue
  on later pages, or choose **Select all** and clear the exceptions. Changing
  the query or **Match case** clears the checks. Changing the replacement keeps
  them. **Clear** returns to replacing one at a time.
- **Review selected** shows the original and proposed readings in source order.
  Check both columns when a name appears twice on one line. **Edit selection**
  returns to your choices. **Apply to Draft** makes one edit and selects the
  first change in Source. Already identical matches are skipped.

**Esc** discards uncommitted choices. It keeps changes made with **Replace next**,
as does **Done**. Use **Undo** once per individual change or reviewed group.
**Back** returns to the place you left. **Save** remains separate, including
when another program has changed the file.

Use a nonempty literal replacement up to 256 UTF-16 units. Include the whole
character, including accents. If the draft changes during review, reopen Find.
When there are over 1,000 matches, narrow the query or check up to 1,000 from
any pages. Very long paragraphs can require smaller groups. See
[renaming a character](../../research/product-visits/replacepass.md) for the
difference between a literal match and the person you mean.

## Make a chapter proof

To send the last chapter of one volume and the first of the next, choose **Proof**
or press **Ctrl+Shift+P** (**Command+Shift+P** on macOS) in Source or Live Preview.

1. Search for a heading. For two chapters called *Ferry*, compare the volume,
   the number within that heading level and the inclusive source lines. Use
   **Down** to enter the list, **Page Down** to reach more headings and **Space**
   to select or remove one. Changing the search keeps your choices.
2. Choose **Selected** to see just the checked ranges in manuscript order.
   A heading includes everything up to the next heading of the same or a higher
   rank, including scenes and unsaved edits. To narrow a whole volume to one
   chapter, clear the volume first. Headings inside lists, quotes and code
   examples cannot split a chapter. Check the lines of underlined headings,
   which can span a whole paragraph.
3. Choose **Review proof**. Use **Left** and **Right** to switch chapters.
   The arrows below a long chapter continue through its exact Markdown.
   **Edit selection** returns to your choices. Check the first and last lines,
   especially when a private note follows a chapter without its own heading.
4. Choose **Save proof** and give the copy a new Markdown filename. Cancelling
   the file picker keeps the review open. Wait for verification before sharing.
   **Done** or **Esc** returns to your manuscript. Your editing position, undo
   history, unsaved changes and any disk conflict stay with the original visit.
   Closing the proof clears its choices.

The copy joins only the selected source ranges with their original line endings.
Parent names shown for orientation, unselected introductions and other chapters
are omitted. A referenced image or footnote outside those ranges must be supplied
separately. Review pages divide long text for reading. They have no printed size
or page parity.

## Start another manuscript

Choose **New** or press **Ctrl+N** (**Command+N** on macOS). If you have unsaved
changes, choose **Cancel** to keep editing or **Save and Start New** to save first.
**Discard and Start New**
leaves the file on disk alone and opens a blank **Untitled.md** in Source.
You can’t undo back to the previous manuscript. The first **Save** asks for a new name.

**Open** and closing the window also offer to save first. Check the full filename.
If you cancel the save, the file changes on disk or you type more while saving, the
editor keeps your draft open. A conflict offers a copy under a new name. If you
have [paused comparison choices](#when-another-program-changed-the-file), resume
the comparison to review them before leaving. Cancelling the Open picker keeps
the current manuscript, including any copy you just saved.

## Compare with an earlier file

To check an author's rewrite, open the new manuscript first. Choose
**Compare with** and select the previous UTF-8 `.md`
or `.markdown` file up to 16 MiB. Check its folder in the picker if both
versions have the same name. The editor uses your choice as the earlier version.

- **Open draft** includes unsaved edits. **Earlier file** shows a read-only
  snapshot. Press **Right** or **Left** to move between changes. Added and
  removed passages describe what changed in the open draft.
- **Go to draft** closes the comparison and moves to the changed line in
  Source. For a removal, look at the gap before the next line or at the end.
  **Back** returns to your previous position or preview. **Close** or **Esc**
  leaves your position alone.
- To read more context, choose **Full text**. Use **Show changes** to return
  to the same change. If the [comparison limits](#design-and-limits) prevent
  a list of changes, read the paged text and use **Find** after closing.

Comparing files preserves both originals and your save destination. Choose
the earlier file again to refresh it. If the draft changes during comparison,
start again. A paused review of a save conflict keeps its own choices.

## When another program changed the file

If **Save** reports a change on disk, choose **Compare**. **Your edits** shows
your current draft. **File on disk** shows the text the editor found when you
tried to save. If you see **Recovery copy** instead, check the copy at the path
shown beside your manuscript. The selected file may already contain your edits.

- Press **Right** for the next change or **Left** for the previous one. Each
  side shows its own line numbers and nearby text, even under repeated headings.
  **Changed in draft** or **Changed on disk** identifies the side that
  differs from the last successful Open or Save. For **Both changed**, expand
  **Last saved** to read the earlier wording. In a narrow window your edits
  appear above the other version.
- **Tab** to either passage and scroll it with **Up** or **Down**. For changes
  in spacing alone, dots show spaces, arrows show tabs and labels such as
  `[CRLF]` and `[LF]` show line endings. **Full text** shows the original text.
  Choose **Show changes** to return to the same passage.
- **Go to Source** moves the cursor to the changed lines or the gap in your
  draft. When you can choose between versions, this pauses the comparison.
  Read the surrounding lines, then choose **Resume comparison** in the
  file warning. From Source, use **Shift+Tab** to reach it and **Enter**
  to return. The editor checks the file before showing your choices again.
- While waiting, **Cancel check** or **Esc** returns to the editor with
  the comparison still paused. If the check fails, choose **Try again**
  or **Back to editor**. You can resume later in the same visit.
- If **Save** reports the same conflict again, the pause survives. Resume
  checks the file again. With the same draft, last save and file on disk,
  you return to the same change with your choices intact. If the text
  changed, the comparison starts over. If the file matches the last save
  again, the editor returns to your draft. Returning never applies a choice.
- To abandon the choices, choose **Discard choices** or press **Esc** in
  the open comparison when no check is running. **End review** in the
  editor also dismisses the warning. Both leave your draft and disk file
  untouched. Saving successfully, encountering a different conflict or
  switching manuscripts ends a paused comparison.

For each change, choose **Keep mine** or **Use disk**. For a replacement,
**Keep both** puts your passage first and the disk passage on the next line.
Check repeated headings and quotations for duplicates. **Next choice** skips
to an undecided passage. You can revisit a change and pick a different reading.

With several changes, **Keep separate edits** shows how many unanswered
passages changed on one side only. It chooses that side for each and leaves
your earlier choices intact. Check both ends of a moved passage. An addition
and a deletion can belong together. Overlapping changes still need a decision.

1. Once all changes have a choice, open **Review draft**. Use **Left** and
   **Right** to check the choices in the combined text. **Back to changes**
   returns to that passage.
2. Choose **Apply to Draft**, or **Keep draft** if you kept every passage
   from your edits. During this check, **Cancel check** or **Esc** keeps
   the review open without applying anything. Each attempt checks the
   file. If it changed again, a new comparison opens with fresh choices.
   If the conflict went away, the original draft stays open. After applying,
   continue in Source. **Undo** reverses a combined edit. The file on
   disk stays untouched.
3. Choose **Save a Copy** or **Save As** and pick a new name. The editor
   opens your saved copy and leaves existing files alone.

If the file is missing or unreadable, **Compare** shows your edits beside
**Last saved** from this visit. The missing text cannot be recovered from
disk here. **Save a Copy** keeps your current draft under a new name.

If the editor cannot align the last save, choose each passage manually.
An **Insertion** appears only in the other version, a **Deletion** only in
**Your edits**. A **Replacement** highlights both readings. A recovery copy,
large files, extensive changes or a long wait can limit you to inspection.
Use the page arrows under each version to read long text.

See [two revisions of one chapter](../../research/product-visits/markupmove.md)
and [two identical lines](../../research/product-visits/localcompare.md)
for examples of separate and overlapping edits. See [a trip back to
Source](../../research/product-visits/reviewreturn.md) for a second disk change
and [stopping a file check](../../research/product-visits/checkagain.md)
for a slow response during review.

Saving on disk leaves the [website](web.md) unchanged. To prepare a hosted book,
start a draft in [Studio](../creation/studio.md). Its [shared editor](editor.md)
saves revisions there independently of your file.

## Inspect local copies with Bun

With a trusted checkout, [check terminology across volumes](../../../examples/opportunities/writing.md#check-terms)
or [preview a proof with required and private phrases](../../../examples/opportunities/writing.md#check-a-proof).
The [report](../../../apps/local-editor/src/manuscript-report.ts) reads saved text and
uses the editor's chapter boundaries. Save unsaved changes first. Each volume is a separate
input. The command scans one file per term and keeps a page of excerpts. An exception for
one line never suppresses another occurrence. Counts use the literal file, including Markdown.
Review the exact selected text before requesting Markdown output.

## Headless Markdown session

A trusted Bun host can edit one temporary manuscript without starting Tauri.
Run `bun apps/local-editor/scripts/headless-journey.ts` from the repository root
for a [working example](../../../apps/local-editor/scripts/headless-journey.ts).
It creates its own files, edits a draft, follows a second page of matches, compares
an external change, saves a copy and checks both files before removing them.

Keep the [SDK](../../../apps/local-editor/src/headless.ts) in the host. Give
`openMarkdownSession({ original, copy })` two canonical absolute `.md` paths in
the same private temporary directory. Keep that directory stable for the visit.
Use a regular UTF-8 original up to 16 MiB with no symbolic link or additional
hard links. The host reads it without write access. Choose a new name for the copy.

To keep one visit open over standard input, have the host set `original` and
`copy` to those paths and start the [Bun example](../../../apps/local-editor/scripts/headless-session.ts)
from the repository root.

```sh
bun apps/local-editor/scripts/headless-session.ts "$original" "$copy"
```

The first line reports `operations` and `state` or an open failure. Send one
UTF-8 JSON request per line, up to 256 KiB. Wait for each JSON response and
replace `VERSION` below with its latest `state.version`. Closing standard input
discards an unsaved visit. A successful `saveCopy` prints the result and exits.

```text
{"id":"state"}
{"id":"read","version":"VERSION"}
{"id":"find","version":"VERSION","query":"Harbour"}
```

For direct SDK use, call `const visit = await openMarkdownSession({ original, copy })`.
Give the caller the JSON catalog `editorOperations`. Its keys are operation IDs.
Each entry describes its parameters and effect. Forward only JSON requests to
`visit.run(request, signal?)`. Keep paths, the SDK and disposal in the host.
Unknown fields are rejected. An open failure returns `{ ok: false, error, next }`.
Each operation returns `ok`, the latest `state`, suggested `next` actions and either
`data` or an `error` code. The host handles `request-grant` by choosing a fresh pair.

- `{"id":"state"}` reports the version, dirty flag, selection, navigation, length,
  line count, last observation of the original and whether the session has closed.
  Include the current `version` in every other request. After `stale-version`,
  inspect the current draft and reselect the range before editing.
- `read` returns up to 32,768 UTF-16 units of Source. Line breaks count as one
  unit. `edit` replaces `[from, to)` with `insert` in memory. Use zero-based Source
  offsets and keep surrogate pairs together. Lines and columns start at one.
  Each edit serializes the draft to enforce the same 16 MiB limit as the file.
- `find` searches unsaved text and returns up to 20 matches with nearby words.
  Pass a match's `from` and `to` to `jump`. Use `back` or `forward` to revisit a
  selection. For `read`, `find` and `compare`, repeat the request with
  `offset: data.nextOffset` while a next offset is present.
- `check` rereads the original. If `state.original` is `changed`, `compare`
  returns one change at a time with a Source jump range, or reports `identical`
  or `full-text`. For full text, use `read` with `side: 'edits'` or
  `side: 'external'`. Each side uses its own raw offsets including original
  line endings. When the original is `unavailable`, only the draft can be read.
- `chapters` lists up to 20 source ranges per request. Follow `nextOffset`.
  Use `chooseChapter` with the returned one-based `line` and `include` set to
  true or false. Repeating the same choice is harmless. On `overlap`, remove
  the containing or contained choice first. List `chapters` with
  `selectedOnly: true` to check the order. An edit clears the choices.
- `readProof` starts at `chapter: 0` in that order. Follow `nextOffset` in
  each chapter, then `nextChapter` with offset zero. Concatenating the returned
  text reproduces the proposed file, including original line breaks. A change
  of version requires another review. `saveProof` writes the entire selection
  to the granted copy after review starts. Check both verification results.
  The draft stays open. Once `state.copyWritten` is true, neither save operation
  can use this grant again.
- `saveCopy` stages the whole draft, then checks the original again. If this
  reveals a new change, `original-changed` keeps the draft open for review.
  Use the returned version to save an independent copy. Publication requires
  [hard link support](https://man7.org/linux/man-pages/man2/link.2.html).
  If the name is taken, `destination-exists` leaves the other file intact.

After creating the copy, the SDK rereads both files. `data.verification.original`
compares the original with its last observation before publication.
`data.verification.copy` compares the new file with the serialized draft or proof.
Each reports `match`, `changed` for different content or `unavailable` if the
file cannot be safely identified and read. The result contains no paths or
file text. Even if verification fails, `data.saved` remains true. Inspect the
files in the host and avoid repeating the write.

Run one request at a time. Overlapping requests return `busy`. An aborted
`AbortSignal` stops dispatch. A running search also checks between batches
and returns `cancelled` without moving the selection. Once a save starts,
wait for its result. Only a successful whole-draft save closes the session. To abandon
a draft, call `visit.dispose()` when idle. It returns false during a request.

## Design and limits

[KDE ghostwriter](https://ghostwriter.kde.org/) describes keyboard jumps from
its outline into live preview. [VS Code](https://code.visualstudio.com/docs/languages/markdown)
also supports a side preview and can lock it to a file. Its
[preview manager](https://github.com/microsoft/vscode/blob/1.105.0/extensions/markdown-language-features/src/preview/previewManager.ts)
tracks the file, editor column and lock state.

Local Editor keeps one manuscript open. Heading jumps work in either view,
and Back brings you to the passage you left. A separate preview lock would
add a choice without a second file to follow.

[VS Code navigation](https://code.visualstudio.com/docs/editing/editingevolved)
supports returning within a file. The open-source workbench
[records the origin of a jump](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/services/history/browser/historyService.ts#L2041-L2070)
and [drops the forward branch on a new jump](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/services/history/browser/historyService.ts#L2399-L2424).
Its [Find model](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/editor/contrib/find/browser/findModel.ts#L384-L430)
can advance beyond the highlighted ranges. These observations cover Code OSS.
They make no assumptions about proprietary distribution components.

[Zettlr Search](https://docs.zettlr.com/en/editor/search.html) distinguishes
highlighting from selecting text. Its [4.11.1 keymap](https://github.com/Zettlr/Zettlr/blob/20f54980b04e61cc6a36571a9615f16d171c697a/source/common/modules/markdown-editor/keymaps/default.ts#L278-L284)
delegates to the [CodeMirror Search dependency](https://github.com/Zettlr/Zettlr/blob/20f54980b04e61cc6a36571a9615f16d171c697a/package.json#L78),
whose [next and previous commands](https://github.com/codemirror/search/blob/4db1811530f9e77239e5de8bd7bb155ffc0377e0/src/search.ts#L441-L470)
move the editor selection. Local Editor uses
the existing CodeMirror draft and Outline's list controls. Browsing sixty
identically titled scenes should leave the starting edit untouched until the
writer chooses a passage. Searching rendered text would miss Markdown markers
and later excerpts.

**Cost.** [Passage search](../../../apps/local-editor/src/passage-search.ts)
scans one immutable draft in source order. Queries are single-line literals up
to 256 UTF-16 units. Matches are non-overlapping. Columns count the same units
from one, so an emoji can occupy two. Each 32,768-unit block reads enough of
the next block to finish a match. The scan yields between batches, retaining
one checkpoint per matching block. Result 21 starts a new page of up to 20
rows. Reading a page skips earlier blocks by count and rescans only the blocks
needed for those rows. A common letter still requires scanning the full draft.

[Replacement](../../../apps/local-editor/src/replace-pass.ts) retains at most
1,000 offsets for one search. Select all can read that many across blocks.
Review sorts those choices, checks character boundaries and prepares a single
CodeMirror transaction on the unchanged draft. Each change can copy its line.
The sum of original line lengths, counting a line once per changed occurrence,
must fit 16,777,216 UTF-16 units. Review and Replace next also serialize the
candidate to check the 16 MiB UTF-8 file limit. Each single edit starts a new
search. A group pays those costs once. Review pages read up to 20 changes from
the two immutable documents.

[Source](../../../apps/local-editor/src/source-wrapping.ts) counts lines over
32,768 UTF-16 units when opening and recounts only touched lines on edits.
While any remain, Source scrolls horizontally to keep jumps visible past very
long paragraphs. Live Preview still wraps.

[List commands](../../../apps/local-editor/src/source-lists.ts) use the
incremental Markdown syntax tree and the current line. They leave ordinary
typing available while the parser catches up or if that line exceeds
32,768 UTF-16 units. The guard for possible `[x]:` link definitions counts
matching lines on open and updates the count on changed lines. The
[task reader](../../../packages/document/src/markdown.ts) interprets the
preview range. Brackets can remain visible in an excerpt missing its opening
context, or when a list starting at zero requires the plain reader.
See [the field checklist](../../research/product-visits/taskline.md)
for the editing choices and limits.

For a [chapter proof](../../../apps/local-editor/src/proof-selection.ts), the
[outline parser](../../../packages/document/src/markdown-outline.ts) reads the whole
draft and walks its original separators once. The window does this in a worker.
It retains one range per heading, filters titles across the index and shows up
to 40 at once. Checking a choice looks up its neighbours in source order and
copies the selected list. Review and writing use the same disjoint slices.
The 501st line is still part of the proof even if Live Preview ends at line 500.
Review splits long text near 32,768 UTF-16 units without splitting a surrogate
pair or CRLF. Saving joins the full selection and reads back the file, up to
the same 16 MiB limit as Open.

For a [section move](../../../apps/local-editor/src/scene-move.ts), the
destination worker keeps one index of the eligible headings. A new query
checks each title and the first opening line within 128 UTF-16 units of
the body. Paging returns up to 40 summaries from the filtered order.
Each proposal parses the original and proposed drafts in a worker and
checks the expected positions and subheadings throughout the file.
Applying checks the full source again. The same 16 MiB limit applies.

[Compare with](../../../apps/local-editor/src/compare-file-dialog.tsx) uses the
[read-only picker](../../../apps/local-editor/src/markdown-picker.tsx) and runs
one direct comparison, preserving the original line endings and byte order mark.
It drops the result on exit. A jump checks the open visit and draft text.

[Save conflict comparison](../../../apps/local-editor/src/manuscript-changes.ts) can separate
adjacent edits that a direct comparison would group. The desktop worker indexes
up to three texts of 2,000,000 UTF-16 units and 80,000 lines each. It traces
two paths from the saved text, each limited to 400 inserted or deleted lines
and a million matching steps. It sorts the ranges and walks them once. If
that fails, it can try one direct comparison. All share four seconds. A result
must fit 400 passages of up to 32,768 units per side or give way to paged text.
Review builds one draft and checks the active file again before applying it.
The native save guard stays in place.

[Navigation](../../../apps/local-editor/src/manuscript-navigation.ts) remaps
at most 50 entries on each edit. Jump history derives short labels from the
current buffer when opened. A jump across the list transfers skipped places
without rendering each destination. Full previews can use an aligned outline
of up to 4,000 lines and 256,000 UTF-16 units to restore a heading and a
relative scroll offset. Larger previews use the same excerpt boundaries as
the reader. Changes to layout or text can shift the visible lines. There is
no disk watcher, folder search or persistent history.
