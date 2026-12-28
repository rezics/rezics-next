# Which bells still need a decision?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#review-in-order)

A novelist changes the crew’s bell to a chime. The pilot still has a bell, and so
does the child in the next line. Replacing every occurrence would ruin the rhyme.
Running the search again after every save would keep taking the writer back to the
pilot. The useful destination is the child’s line.

## From a search result to a sequence

- A [Scrivener for Windows support discussion](https://forum.literatureandlatte.com/t/word-search-result-display/150204)
  explains how project search supplies the term for Find Next, including across
  documents. The [Windows manual](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=233)
  separately describes the consequences of Project Replace. Borrow the repeated
  next action. Here each line needs an author’s decision and each chapter has
  its own save validator.
- In [novelWriter v2.7](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L11-L17)
  (GPL-3.0-or-later), [search saves the editor and iterates capped results](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L261-L278).
  [Opening a result](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L294-L301)
  sends the document handle, start and length to the editor. Studio already
  selects a verified passage. Keep that precision and give the writer control
  over when to save a new private revision.

These observations come from documentation, discussion and source inspection.
I did not run the desktop applications.

## The author’s decision

Start **Review in order** from the first group in **Find in drafts**. Keep the
first bell in *The crossing*, then keep the pilot’s bell in *Night 1*. Type
*chime* over the next selection and save. **Continue review** checks the saved
text and selects the child’s bell. Returning to the results leaves that match
first until the writer acts. The thirteenth bell in the chapter still matters
even though it lay outside the first twelve results.

When a writer revises an earlier line too, checking that chapter again costs
less than silently jumping past new wording. A different writer may also move
a chapter ahead of the search cursor. Run a fresh search before claiming a name
has disappeared from every current draft. For a single lookup during writing
use [Reference](referencehit.md) instead.
