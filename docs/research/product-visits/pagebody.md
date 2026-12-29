# Who should get the brass key?

[Current contract](../../capabilities/knowledge/outline.md#find-text-in-saved-pages)

**Use Find text when the owner remembers a phrase and knows the notebook.**
The winter and summer instructions have the same title, *Shift report*.
Both say to leave the brass key. Only the words after *key* identify the
person who should receive it. The [title lookup](findpage.md) cannot see
that sentence. [Finding a memo](memofind.md) searches a different collection,
even if the writer began the report there.

## Where each search begins and ends

I used public help sites and read the linked product instructions and source.
The interactions below with help search used public documentation. They
establish what appeared there, without access to anyone's private workspace.

- In [Obsidian Help](https://obsidian.md/help/plugins/search), I typed
  `exact phrase` in the page or heading box. The result for Search included
  text from the explanation of quotation marks and surrounding sentences.
  The [vault command](https://help.obsidian.md/plugins/search) has separate
  controls to hide matching text and show more context. Combining `path:`
  and `content:` can narrow a phrase to one directory. A title alone would
  have hidden the clue I used to recognize the passage.
- In [Craft Help](https://support.craft.do/en/introduction/shortcuts), I
  searched for `Search in Space`. Six choices included the keyboard shortcuts
  and [Search in a Document](https://support.craft.do/en/organize-and-find/search/in-document).
  Opening the latter explained how to include subpages. Craft's
  [product guide](https://support.craft.do/en/organize-and-find/search)
  distinguishes Quick Open by name, space search with a matching block count
  per document and finding occurrences in the open document. It warns that
  unopened shared documents can have only a title and preview indexed.
  Its [space API](https://connect.craft.do/api-docs/space) describes twenty
  ranked results with snippets and a separate block search with neighboring
  blocks. The twentieth result cannot establish the absence of another match.
- [Notion workspace search](https://www.notion.com/help/search) accepts quoted
  phrases. **In** includes descendants. **Title only** drops the page body.
  Database search checks titles and properties, while workspace search can
  find prose inside a database page. Picking the wrong box can therefore make
  a correct sentence look absent. Keep the destination notebook visible and
  name the field being searched.
- [Joplin](https://joplinapp.org/help/apps/search/) documents both filters in
  `notebook:Harbour body:"brass key"`. The notebook scope includes its descendants. I read
  the [notebook conditions](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/search/queryBuilder.ts#L26-L76)
  and [text conditions](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/search/queryBuilder.ts#L349-L432)
  in 3.7.27 ([license](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/LICENSE),
  AGPL-3.0-or-later by default). The builder handles inclusion and exclusion
  separately and can use SQLite full-text matching or LIKE. The guide
  describes slower searches for some languages. A whole-account local
  index would require a new private replica here.

## Try the second report

In the synthetic [Harbour operations notebook](../../../apps/web/src/stories/content/knowledge/body-example.ts),
open **Page text** under Knowledge → Workspace. Start on the notebook with
all branches closed. Use **Find text** and enter `brass key` without quotes.
Pause and continue, retry the interrupted request, then move past the first
512 checked pages. A short group without hits can still have a next page.

Compare the two excerpts. The South pier page changes before it opens.
Return to results to see which instruction remains. Choose North pier,
replace the selected words with `spare key`, save the revision and return.
That group can now be empty while the next one still has the museum key.
Search again from the start for the corrected phrase. On the phone the
excerpt stays in the link, so no hover or side pane is needed.

The notebook owner can do this without downloading other bodies. Each
window checks live heads, including unopened pages. This trades ranked
discovery for resumable coverage, at linear total cost. It adds no second
index to update, withdraw or erase. Repeating the search picks up edits
behind the cursor. A collaborator keeps the existing title and document
access rules.

## When I would choose a different tool

Suppose the note reads “The brass cabinet holds the spare key.” and the
writer recalls only *brass* and *key*. The literal phrase misses it. If
the daily job is to find all such pages except winter records, try
`notebook:Harbour body:brass body:key -tag:winter` in Joplin. If the job
is to inspect every occurrence under one heading, Obsidian's section
filter and expanded context are stronger. A first excerpt per page also
cannot prove which of two instructions in the same report is current.
