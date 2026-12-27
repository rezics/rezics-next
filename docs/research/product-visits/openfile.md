# Which tool should open this export?

[Current contract](../../../apps/web/src/products/README.md#open-an-export)

A reader has a folder of downloads and remembers where one came from. Give
them a way to choose the source before giving any tool the file. A writer
who already has a notebook open should start in that notebook. Visiting a
directory first would interrupt the choice of destination.

## What the source tells us

- On [Notion's public import guide](https://www.notion.com/help/import-data-into-notion),
  choosing CSV brought up instructions for a database and field mapping.
  A ZIP takes another route. Adding rows to an existing database can leave
  duplicates. Borrow the source and format choices. A list of extensions
  alone loses the intended action.
- [Obsidian's Notion guide](https://help.obsidian.md/import/notion) separates
  its API and file flows. The file route calls for an HTML export including
  subpages. A Markdown export inside a ZIP would change the recommendation.
  Its [Importer 3.2.0 registry](https://github.com/obsidianmd/obsidian-importer/blob/3.2.0/src/importers.ts)
  gives these choices separate importers. The [format picker](https://github.com/obsidianmd/obsidian-importer/blob/3.2.0/src/importer-flow.ts#L210)
  precedes their controls. Follow that order. Leave each file reader and
  permission check with the destination. The inspected source uses the
  [MIT license](https://github.com/obsidianmd/obsidian-importer/blob/3.2.0/LICENSE).
- [Zotero lists CSL JSON](https://www.zotero.org/support/kb/importing_standardized_formats)
  among its reference formats. A reader with a Zotero export and a colleague's
  REZICS bibliography may have two JSON files. Opening a project and
  [checking individual items](citeintake.md) have different effects even
  though they open the same product.

These observations use public documentation, its navigation and published
source. They establish neither a private account import nor compatibility
with every version of an export.

## Try the second file

Open [Products](../../../apps/web/src/products/directory.tsx) and choose
**Imports**. Type CSV. One file is [a reading list](shelftransfer.md), the
other [a film diary](screenmove.md). A third choice opens a
[spreadsheet](tablemove.md) to map columns into a research table.
Only the diary needs a viewing date.
Now try ZIP. A [Memos archive](importreview.md) holds captures. A
[Markdown folder](vaultimport.md) needs a destination notebook. Neither
choice should move the whole archive into one note. A [flomo export](flomo.md)
calls for the extracted HTML file. With [a library RIS file](risintake.md),
choose Cite and verify each edition before preparing references.

A reader with a [reading report](shelfnotes.md) can take its TXT file into
Notes. A reader wanting to compose one should start in **Account bookmarks**.
Importing the report as a memo cannot recreate the underlying bookmarks.

The [directory](../../../apps/web/src/products/imports.tsx) uses local text
to narrow the choices. It never asks the browser for a file. Guests can
open Dialogue, Rank, a research table or Cite directly. A private action
leads through sign-in with the localized destination and its fixed section.
The receiving product can still lack a required grant. No typed phrase,
chosen file, private notebook, pending command or grant travels with the
link. A file picker before that decision could encourage someone to hand
a private archive to the wrong tool.

In the local Web examples, open Zotero using the keyboard. Choose
**Import CSL-JSON or RIS** and review a file containing both eligible and
unsupported items. Back returns to the source link. An interrupted
import belongs to the receiving tool. This directory keeps no recovery
file, auto-detection or import history.
