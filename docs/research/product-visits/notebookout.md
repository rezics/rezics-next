# Can a writer take four linked notebook pages into a Markdown folder?

[Current contract](../../products/personal/knowledge.md#take-selected-notebook-pages-with-you)

**Yes, for a reading copy of saved prose.** A writer should be able to
leave a private notebook with a small part of the outline, open the second
of two identically named notes from a link, and know what stayed behind.
A citation that must still prove which passage was read needs the native
[export and reference manifest](../../capabilities/knowledge/references.md#copy-and-portable-export).

## The choices other tools make

These observations come from public manuals and pinned source. I did
not sign into those products or test a transfer with a hosted workspace.

- [Notion’s Markdown and CSV export](https://www.notion.com/help/export-your-content#export-as-markdown-&-csv)
  starts on a page. The desktop flow offers subpages and produces a ZIP.
  Databases use CSV, and some blocks need HTML. On a phone the result
  goes to the system share menu. Adopt one recognizable ZIP and show
  format losses before delivery. A switch for every descendant would
  include the writer’s research in a scene handout. Use individual checks
  and the browser’s download flow at both widths.
- [Obsidian’s internal links](https://help.obsidian.md/links)
  distinguish the displayed words from a file path and show Markdown
  destinations with escaped spaces. Its rename support depends on the
  vault. Write ordinary relative Markdown paths with extensions, encoding
  each segment. Keep the files together. Renaming a file outside a
  vault can strand links in other files.
- [Joplin’s import and export guide](https://joplinapp.org/help/apps/import_export/#importing-from-markdown-files)
  preserves directories on Markdown import and offers JEX for rich
  backups. In [Joplin lib 3.8.2](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/lib/package.json)
  ([AGPL-3.0-or-later](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/LICENSE)),
  the exporter [allocates distinct folder and note names](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/lib/services/interop/InteropService_Exporter_Md.ts#L93-L139)
  and [rewrites links using relative paths](https://github.com/laurent22/joplin/blob/3ec2bd990b2d2039bad3965a346138a9dbf03198/packages/lib/services/interop/InteropService_Exporter_Md.ts#L49-L80).
  Adopt that order of operations. Joplin also writes resources. A readable
  page here cannot confer lasting access to media or a referenced page.

## The second Index

On **Harbour field notes**, select the Index under South first. Collapse
South. Select **North / Quay** and both its Index children. Leave South
itself and Crew ledger unchecked. These are original examples on the Web
notebook route with synthetic account and Kernel responses.

| Saved selection in outline order | File under `00-Notes` |
| --- | --- |
| North / Quay | `001-North Quay.md` |
| Index beginning “Lanterns go out” | `001-North Quay/002-Index.md` |
| Index beginning “The pier is closed” | `001-North Quay/003-Index.md` |
| Index under the unchecked parent | `004/005-Index.md` |

A title lookup would make all three candidates plausible. Taking the
first filename match would silently open the wrong passage. The review
shows numbered paths, saved excerpts and outgoing destinations. The first
file keeps the slash in its heading, links **Second index** to
`001-North%20Quay/003-Index.md` and carries only the authored label for
the ledger reference. The concealed coordinates, ledger contents and
unchecked parent title stay behind. Only selected paths determine the
numbers. They are reading order within this ZIP, never stable identifiers.

On return, open **Import folder** and select the ZIP. Review the original
text. Select the targets too, or the corresponding links remain text.
The [folder reader](vaultimport.md) shows new parent pages, keeps the
literal Markdown and adds live references. The page for North and the
folder for its children are separate. Creating dependencies can change
the order of creation. Keep the numbered filenames to reconstruct the
original reading order.

In the local Web visit, both desktop and phone downloads reopened in
**Import folder**. The desktop review started with unselected targets.
Selecting all four files resolved three distinct destinations. Saving into
an empty synthetic notebook created six pages, including the two parents.
The downloaded ZIP held four Markdown files and no attachment or manifest.

## When a download never arrives

Consider a writer who selected the quay and three indexes for a colleague.
The project name on the original ZIP and its root directory would identify
the entire field study. Removing the title from the download alone still
reveals it after extraction. Use the neutral `rezics-notebook-pages.zip`
and `00-Notes` for these two containers. Keep the checked page titles
visible for review. A name written in the prose can still travel.

Notion’s phone flow gives the file to a share menu. A hosted page can
request a download without knowing whether the host offered a save.
For Desktop, make **View Markdown** available beside **Download ZIP**.
Show the path and exact text for one file at a time. Following the
[Obsidian path convention](https://help.obsidian.md/links), a link can
show one label while its destination includes a folder and escaped spaces.
The two Index files under North need their separate numbered paths.
A single pasted wall of text would erase the distinction.

On the local routed Web example, an account admitted to ordinary notebook
operations originally saw **Import folder** without the export action.
The notebook title was missing too. Both depended on an unrelated pilot
for collaboration. Read the title and the absence of installed grants
from [owner metadata](../../capabilities/knowledge/access.md#check-whether-a-notebook-is-shared) instead. On the same
example the four manually selected texts matched all four extracted files
byte for byte at both widths. With a new grant, a removed page or a changed
revision, the second read withheld the text. The checks apply when the
user opens the view. A later grant cannot recall a copy already displayed.

## Where to stop

The [exporter](../../../apps/web/src/knowledge/notebook-export.ts) reads
only the checked pages, at most eight. It never chases references. Unfold
a branch or load another outline page explicitly. Review and both delivery options
check ownership and the absence of current grants before and after the page
reads. The browser checks each saved head against its exact authoring
export and reopens the proposed ZIP with the existing importer. The
folder reader’s 1 MiB per file, 4 MiB total Markdown and structural limits
can reject a selection before the page limit. A missing page, changed
revision, incomplete result or new grant stops delivery. Cancel drops
the current work. Save edits first and start again after a change.

**Reverse the recommendation** if an editor needs a precise quotation
from last week’s closed-pier paragraph while its author has since rewritten
the page. A link to today’s Index would misrepresent the evidence. The
older or block-specific reference becomes text. Even a matching revision
loses its pin once the file is edited. Use the native representation for
that job. Neither sequential checks nor a ZIP provide an atomic snapshot,
remote revocation, synchronization or the notebook’s sharing rules.
