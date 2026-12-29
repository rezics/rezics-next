# Will a translation note still point to both passages on another device?

[Current contract](../../../apps/web/src/library/continue/parallel-reading.md#take-pairs-to-another-browser)

A reader saved “B leaves the number of steps open.” Later, one paragraph
further along in A, the same reader wrote “A names the street next.”
Both observations use the same two account bookmarks. One points away from the
bookmark on just one side. Restoring by title, bookmark alone or an unordered
set of two passages would silently change the meaning of the observation.

## Which operation travels?

The [comparison](readingnotes.md) belongs to one browser and one account.
[Moving through a chapter](dictionary.md) can change just one selected block.
On a new profile, sign-in returns the account bookmarks. It cannot reconstruct
the step, the order, or the text. There are three nearby file choices.

- [Passage Notebook](../../capabilities/library/passage-notebook.md) can restore a bookmark
  with a fresh local identity. A restored bookmark with a similar name offers
  no evidence for connecting a previous observation.
- A [reading report](../../capabilities/library/passage-notebook.md#reading-report) can
  carry prose about several sources. Use that for a draft someone will read.
  It cannot restore a pair in the finder.
- [Study](../../../apps/web/src/library/continue/study.md#transfer-cards)
  already offers same-account file review, separate comparison of an incoming
  and a local record and explicit choices before replacement. The identity
  there is one bookmark and the changing values include scheduling. Neither
  the question nor a grade can stand in for the second position.

## Where an exchange can lose work

**Select what leaves.** The [KOReader guide](https://koreader.rocks/user_guide/#L2-exportinghighlights)
describes selecting books and export formats. Its separate
[annotation exchange](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerannotation.lua#L255-L336)
in [v2025.10, AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING)
records device, paging mode and time, compares positions and dates, and can
remove older entries missing from the incoming set. The device and paging
checks are useful when two readers have the same book file. Here a partial
selection is ordinary. Omitting the first note from the second download
must never delete it elsewhere. Neither browser has a shared edit clock.

**Preserve the unit of work.** [Readwise Reader’s export options](https://docs.readwise.io/reader/docs/faqs/exporting)
include copying highlights and notes from Notebook and downloading Markdown,
with templates and a mobile sharing path. Choose that kind of exchange for a
personal writing system that should remain readable away from the service.
A formatted highlight is poor evidence for reconstructing the selected
paragraph in another edition. Library needs two exact keys and personal words.
The file cannot serve as an offline copy of either chapter.

**Decide who owns the annotation.** [Zotero’s annotation storage guide](https://www.zotero.org/support/kb/annotations_in_database)
explains how database annotations can sync independently of PDF bytes. Existing
embedded annotations are locked by default. Importing makes them editable and
removes them from the PDF to avoid duplicates. Exporting can produce an
annotated PDF copy. For a group sharing one PDF and expecting continuous
annotation updates, Zotero’s database model is stronger. A browser file cannot
settle simultaneous edits or revoke a copy someone already downloaded.
In Library the sources remain under their existing reading grants. The import
owns only the selected local observations and positions.

These comparisons use public documentation and inspected KOReader source.
They establish no interchange compatibility or signed-in competitor behavior.

## A worked decision

In [the Library example](../../../apps/web/src/kernel/fake/library-passage-directory.ts),
choose the second *The key* on page two, from *The last boat*, and *La clé*.
Save both observations above, then swap and save a third. Download only the first
two. In a fresh browser, import and open the stepped pair. Check the paragraph
in Reader and return. Edit the note in this browser, then preview a file
containing all three.

One row is unchanged. One is new because French now comes first. The last
compares the two wordings on the same ordered pair. A replacement requires
a separate choice even if one side contains only positions. Replaying the file
after accepting both changes should offer zero writes. Withdraw the French
edition and reopen the stepped pair. A remains on its chosen paragraph. B
retains its reference and the observation remains readable. Only renewed
access to the original can restore the second passage.
