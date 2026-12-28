# Return to two investigations on the same device

[Current contract](../../../apps/web/src/knowledge/public-reading.md#keep-projects-on-this-device)

I am weighing two estimates of the fall in summer peak flow. The paper reports
12%. Its correction reports 2% after removing duplicate readings. I want to
leave both judgments in place while I investigate sampling schedules. Tomorrow
I need to find the first argument again, even if one publication has disappeared.

Previously, a public link preserved only the readings. A private working file
required writing access and manual file handling on every return. Neither gave
me a list of the investigations I had started.

## What carries over from Zotero

[Zotero’s collections guide](https://www.zotero.org/support/collections_and_tags)
describes naming a collection, adding the same item to multiple collections,
renaming a collection and removing it while leaving the items in the library.
In the [7.0.15 collection implementation](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/collection.js),
`_saveData` tracks a collection ID separately from its name. `addItems` requires
a transaction, skips existing membership, saves the association on each item
and reloads the collection’s children. `removeItem` removes membership without
deleting the item. I read the guide and source, without running the desktop app.

## Decisions for Research

- Give each investigation a durable local identity. Renaming keeps that identity.
  Making a copy separates the next edits. Deleting a project deletes the local
  argument and leaves every publication and other project alone.
- Preserve order, passage and version inside each project. Two projects can
  disagree about the same passage. A global assessment on the paper would make
  the second investigation change the first.
- Keep the two reading columns intact. Use one project list above them, in a
  dialog or phone sheet. List recent edits by name, count and time. Only a
  deliberate open reads the writing and requests fresh public access.
- A name starts local saving. Visiting a shared link starts no collection.
  Reuse the working file’s validated addresses and previous assessments. A
  successful save can restore my writing, even when a fresh read refuses the
  passage. It can never restore the publication itself.
