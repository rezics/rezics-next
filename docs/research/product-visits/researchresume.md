# How do I pick up a disputed claim tomorrow?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#resume-an-unfinished-comparison)

A researcher asks whether a project reduced peak flow by at least 10%. The October paper
reports 12%. The November correction, after removing duplicates, reports 2%. Both readings
have the same title and use the block called `result`. The researcher marks the first
as supporting the claim and the second as challenging it. Then the connection fails.
There is no conclusion yet.

A [public citation list](claimbook.md) can take the reader back to both editions. It leaves
the reasoning behind. A [dated report](evidencefile.md) can include chosen observations,
but a missing source gets only a number and a reason. A text import into Notes cannot
recover an editable comparison. Making a conclusion mandatory at this point pressures
the researcher to decide before checking the correction.

## What the other tools keep

I read the public manuals and inspected released Zotero source. These are documented
workflows and implementation observations. I did not sign in to an external service or
transfer any annotations there.

- In [Zotero Advanced Search](https://www.zotero.org/support/searching#saved_searches),
  name the search and select it later in the library. A relative date filter moves with
  time. In Zotero 7.0.15
  [saving rewrites the conditions](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/search.js#L175-L225).
  [Running the search](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/search.js#L537-L615)
  evaluates item membership, including the scope of another search. A changing set is
  useful for discovery. It would quietly change which readings the two judgments concern.
- [Zotero notes](https://www.zotero.org/support/notes) offer a child note under a selected
  item or a standalone note in the library. The editor saves during writing. The
  [7.0.15 save path](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L933-L990)
  stops for a read-only note, updates a changed item in a transaction and sets the
  parent key when creating a child. The editor and search sources are
  [AGPL-3.0-or-later](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/search.js#L1-L23).
  A stable parent helps keep an explanation attached. REZICS also needs a publication,
  source digest and optional block inside that version. The Research visit has no
  authorized notebook destination until the writer chooses one.
- [Hypothesis export and import](https://web.hypothes.is/help/exporting-and-importing-annotations/)
  starts from a document and group. Choose whose annotations to take, review the count
  and choose JSON for reimport. Choose a file and annotations again in the receiving
  group. The importer becomes their author. Replies do not come back and duplicates
  can be skipped. In the flood example, treating two blocks called `result` as
  duplicates would drop the correction. Detect a duplicate by document, revision
  and block. Reject an ambiguous file as a unit and keep access failures visible
  on the exact rows.

## Decision for Research

Keep one ordered set of up to four exact addresses together with the claim, each choice,
its reasoning and any conclusion. Let the researcher inspect the entire plain JSON copy,
including private text, even if one link has since stopped working. Do not gather text
from the readings. Someone with this file can learn which publications were investigated.
The researcher chooses where to keep it and must protect it.

On return, open a local preview first. Only **Check exact sources** requests those
publications. A fresh check distinguishes an unavailable October passage from a readable
November correction. A file cannot certify what the reader saw last time. The same source
revision can have a different public disclosure. Preserve the prior assessment visibly
and require a new choice against today's reading. Keep the current comparison through
preview and cancellation. **Replace comparison** replaces the whole set, with no public
citations selected. Deliberately selecting the remaining readable citation can support
a narrower public comparison. An unresolved row still blocks a private note.

In the Web fixture, I left the conclusion empty, downloaded the two readings as
addresses with my writing and reopened the file over a different claim. Cancelling
kept the other claim. Replacing it took two exact reads and required two fresh choices
before the writing could enter an unshared note. With the November publication ID
changed to October’s, the November row kept its old judgment but lost the excerpt.
After removing it, adding the real correction again offered a blank assessment.

The full comparison costs at most four exact reads and four reassessments on return.
Keeping each new copy is a deliberate step. Losing the tab before making a copy
can still lose the writing.

## When I would choose differently

Suppose the actual task is to check every new flood paper from the last seven days,
including a fifth paper that arrived overnight. Reopening the four pins misses that
paper by design. I would use a Zotero saved search over a maintained library and
attach notes to its items. For a group seminar where participants must see the
annotations in context, I would use the group's annotation workflow. A private working
file cannot deliver a shared discussion, a synchronized archive or offline access to
a withdrawn publication.
