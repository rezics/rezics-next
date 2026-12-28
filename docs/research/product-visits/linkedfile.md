# Which Index did I read?

[Current contract](../../products/applications/local-editor.md#read-a-linked-file)

Use Local Editor to check a passage in another Markdown file while keeping
a sentence selected in a draft. Choose the file yourself. When the folder
is what proves an identification, the editor cannot supply that proof.

## The handoff from a notebook

Extract the [four-page reading copy](notebookout.md#the-second-index).
Open `00-Notes/001-North Quay.md`. In the flood tide sentence, make an
edit and select two words. The next question is whether the pier is open.
The link label says **Second index**. The relative destination in Source
is `001-North%20Quay/003-Index.md`.

In the original Live Preview the label looked like surrounding prose.
Opening another manuscript warned that a successful Open would discard
the current edits. Even a second call to the existing
[native open operation](../../../apps/local-editor/src-tauri/src/files.rs)
would replace the single file handle used by Save. A stack of cursor
positions cannot restore a discarded document.

## What a workspace can do

[Obsidian’s internal links](https://help.obsidian.md/links) distinguish
the displayed label, encoded Markdown destination and heading. Its vault
can support updating links on a rename. Preserve the distinction here,
including the difference between an encoded space and the literal text
`%20` left after decoding `%2520` once. The notebook exporter writes paths
relative to the **containing file**. A vault root is a different starting
point.

[VS Code’s Markdown editor](https://code.visualstudio.com/docs/languages/markdown)
offers completion for paths and headings in another file. The
[Code OSS preview](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/extensions/markdown-language-features/src/preview/preview.ts#L508-L525)
([MIT](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/LICENSE.txt))
can resolve a link against its current resource, open a text document,
then pass the Markdown file and decoded fragment to the preview. The
opener also handles other destinations. Here the reader knows a display
name and the draft text. It has no authority to look up neighbours.
Use the heading as a reading hint and let the writer choose the file.

These are observations from public manuals and a pinned implementation.
They do not establish how an installed competitor handled this archive.

## One word changes the answer

Add these two ordinary links to a working copy. The export numbers its
files distinctly. An edited folder need not retain that property.

```md
[East](../East%20Bay/Index.md#Night%20watch)
[West](../West%20Bay/Index.md#Night%20watch)
```

Both files have a **Night watch** heading. East says to ring the bell
once. West says twice. A lookup by the last path segment can pick East
for West. Checking the heading would reproduce the same error. Even a
successful text search for “bell” says nothing about the selected folder.

In **File links**, review the complete destination before choosing.
A different filename is enough to reject a selection. A matching name
still leaves the folder unverified. Keep that uncertainty visible while
reading the chosen snapshot. Return to the system picker to correct a
mistake. If the identity of a source matters to the conclusion, verify
the directory independently or use a workspace that already knows the
files. A writer maintaining a changing tree with many cross-file jumps
will also benefit more from a vault or workspace.

## Boundaries of a reading copy

The [local list](../../../apps/local-editor/src/file-links.ts) reads
parsed Markdown marks from the current preview range. Neither the list
nor the [review](../../../apps/local-editor/src/file-links-dialog.tsx)
constructs a navigable URL. The chosen file is displayed as text, so a
link or image in that file cannot request another resource. A snapshot
can become stale after selection. Rechoose to read it again. No history
of chosen paths or texts survives dismissal.

## Returning to the sentence

In a local Chromium visit, I extracted the synthetic notebook ZIP and
tried the adjacent `002-Index.md` for **Second index**. The mismatch
left the reader empty. Choosing `003-Index.md` showed “The pier is closed.”
In the edited draft I selected “flood tide”, requested West and deliberately
chose East. Both the requested path and **Folder unverified** were visible
above East’s words. Choosing again corrected the passage. Closing restored
the two selected words. An ordinary Save then used the parent’s handle.
After a separate edit on disk, another lookup left both versions available
in Compare.

To compare two links, use **Back to file links**. In a list of 78,
returning from the last row once showed the top of the last page while
Enter still chose the hidden row. Back now keeps the filter and focuses
the reviewed link in view. Check the folder, then use **Up** or **Down**
to inspect its neighbour. **Esc** returns to the draft.

A longer reference placed the heading on page three and a second search
result on page five. Paging the raw text alone would have required guessing
where to look. Search the entire chosen copy, then show the matching page.
The [reader](../../../apps/local-editor/src/reference-text.tsx) uses the same
bounded passage search and heading index as the draft. Page boundaries
can split a word, and heading conventions vary across Markdown tools.

The visit used the desktop renderer with real synthetic files supplied
through Chromium’s file chooser. The parent used a temporary adapter at
the Tauri command boundary. This covers the in-app return at desktop and
compact widths. It leaves the installed WebView and native dialogs unverified.
