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
2. Edit in **Source** and switch to **Live Preview** to check the result. Both views
   use the same text and undo history. If something looks different, return to Source
   to inspect it. The preview never rewrites the file.
3. Choose **Save** to update the file or **Save As** to create a copy. Pick a new name
   for a copy. Save As leaves existing files alone.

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
**Previous** and **Next** to read nearby passages. Formatting that crosses an
excerpt boundary can look different. Source, undo and saving still cover the whole file.

## Start another manuscript

Choose **New** or press **Ctrl+N** (**Command+N** on macOS). If you have unsaved
changes, choose **Cancel** to keep editing or save them first. **Discard and Start New**
leaves the file on disk alone and opens a blank **Untitled.md** in Source.
You can’t undo back to the previous manuscript. The first **Save** asks for a new name.

## When another program changed the file

Your edits stay open. Choose **Compare** to review the version on disk when available.
If the editor shows a recovery copy beside your manuscript, check that copy as well.
Use **Save As** to preserve your edits separately before combining them.

Saving on disk leaves the [website](web.md) unchanged. To prepare a hosted book,
start a draft in [Studio](../creation/studio.md). Its [shared editor](editor.md)
saves revisions there independently of your file.
