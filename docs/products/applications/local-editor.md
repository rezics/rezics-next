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

## Find a passage and return

Choose **Find** or press **Ctrl+F** (**Command+F** on macOS). Select a short
phrase in Source first to start with that text. Find searches the full Markdown source,
including unsaved changes and text outside the current preview excerpt.

- Type a single line of up to 256 characters. Turn on **Match case** to
  distinguish words like “March” and “march”.
- Compare the surrounding words, line and column. Press **Down** to enter the
  matches. **Page Down** moves by 20 matches and **End** reaches the last one.
  Press **Enter** to select the passage in Source, or **Esc** to stay where you were.
- Use **Back** to return to the previous selection or preview and **Forward** to
  revisit the match. On Windows and Linux use **Alt+Left** and **Alt+Right**.
  These arrows also retrace jumps from Outline and Compare. They leave your
  edits intact. Starting a new manuscript or opening another file clears the history.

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

## Start another manuscript

Choose **New** or press **Ctrl+N** (**Command+N** on macOS). If you have unsaved
changes, choose **Cancel** to keep editing or save them first. **Discard and Start New**
leaves the file on disk alone and opens a blank **Untitled.md** in Source.
You can’t undo back to the previous manuscript. The first **Save** asks for a new name.

## When another program changed the file

If **Save** reports a change on disk, choose **Compare**. **Your edits** shows
your current draft. **File on disk** shows the text the editor found when you
tried to save. If you see **Recovery copy** instead, check the copy at the path
shown beside your manuscript. The selected file may already contain your edits.

- Press **Right** for the next change or **Left** for the previous one. Each
  side shows its own line numbers and nearby text, even under repeated headings.
  An **Insertion** appears only in the other version, a **Deletion** only in
  **Your edits**. A **Replacement** highlights both readings. In a narrow
  window your edits appear above the other version.
- **Tab** to either passage and scroll it with **Up** or **Down**. For changes
  in spacing alone, dots show spaces, arrows show tabs and labels such as
  `[CRLF]` and `[LF]` show line endings. **Full text** shows the original text.
  Choose **Show changes** to return to the same passage.
- **Go to Source** moves the cursor to the changed lines or the gap in your
  draft. **Cancel** or **Esc** closes the comparison without moving the cursor
  or writing either version. Reopen **Compare** to include further edits.

Large files, extensive changes or a long wait can limit the comparison to full
text. Use the page arrows under each version to read it independently. If the
other version is unreadable, you can still keep your draft.

Choose **Save a Copy** or **Save As** and pick a new name before combining
changes yourself. The editor opens your saved copy and leaves existing files alone.

Saving on disk leaves the [website](web.md) unchanged. To prepare a hosted book,
start a draft in [Studio](../creation/studio.md). Its [shared editor](editor.md)
saves revisions there independently of your file.

## Why the preview follows your manuscript

[KDE ghostwriter](https://ghostwriter.kde.org/) describes keyboard jumps from
its outline into live preview. [VS Code](https://code.visualstudio.com/docs/languages/markdown)
also supports a side preview and can lock it to a file. Its
[preview manager](https://github.com/microsoft/vscode/blob/1.105.0/extensions/markdown-language-features/src/preview/previewManager.ts)
tracks the file, editor column and lock state.

Local Editor keeps one manuscript open. Heading jumps work in either view,
and Back brings you to the passage you left. A separate preview lock would
add a choice without a second file to follow.
