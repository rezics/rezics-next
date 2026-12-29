# Which translation note mentions Ana Bell?

[Current contract](../../capabilities/knowledge/public-notebooks.md#find-text-across-the-selection)

**Search the reading order when you remember a phrase but have forgotten the
source.** A seminar assigned four publications. Two carry the title *Translation
notes* and the same publication date. Neither opening excerpt names Ana Bell.
In a signed-out visit I picked the first note and used **Find a passage**. It
reported no match. The correction I needed was in the third note, a paragraph
past the September imprint. The fourth note also mentions Bell, but discusses
the correction secondhand. Finding one hit would have left a real choice hidden.

## A guide with two chapters called Preprocessors

I used the public [mdBook manual](https://rust-lang.github.io/mdBook/guide/reading.html)
without signing in. Searching for [preprocessors](https://rust-lang.github.io/mdBook/?search=preprocessors)
gave me 18 results. Breadcrumbs and snippets separated the developer chapter
from configuration. I followed the latter to
[Configuring Preprocessors](https://rust-lang.github.io/mdBook/format/configuration/preprocessors.html?highlight=preprocessors#configuring-preprocessors).
Back restored the result list. The phrase appeared in both the search address
and the destination's highlight parameter.

In a separate source reading, mdBook
[0.4.52 builds a search index](https://github.com/rust-lang/mdBook/blob/v0.4.52/src/renderer/html_handlebars/search.rs#L45-L77)
from eligible chapters, skipping drafts and disabled paths. It
[associates each result with a URL](https://github.com/rust-lang/mdBook/blob/v0.4.52/src/renderer/html_handlebars/search.rs#L87-L118)
and can derive a unique section anchor from heading text. The
[package declares MPL-2.0](https://github.com/rust-lang/mdBook/blob/v0.4.52/Cargo.toml).
I did not determine which version runs the live site.

For the seminar, the useful parts are the context before opening a hit and
the return to the same decision. The limits are different. The curator can
order published notes from different authors. One author may withdraw a
note independently. A packaged text index would keep distributing old
excerpts. A query in a copied URL would reveal what the reader was trying
to verify. Keep the phrase in the visit and put only the existing
[public passage locator](seriesreader.md) in the destination.

## The decision in the notebook

Use the note's slot and revision to identify its publication, and the block
ID to choose the reading position. The reader can compare the two reports
in order even when both match *Elin Park*. Distinguish an unavailable slot
from a checked note with no matching passage. Do not infer that an author
never mentioned a name from a partial search.

In the [signed-out Web examples](../../../apps/web/src/stories/content/knowledge/public-notebook.stories.tsx)
I searched for *Ana Bell* on desktop. The correction and the discussion
appeared under notes three and four. Opening the correction focused the
second passage in the September report. **Next note** opened the discussion.
**Return to results** brought me back to the correction.

At phone width, two identical observations followed separate gauge checks.
The neighboring lines let me choose the lower gauge. Browser Back restored
that result. Searching for *station* matched the abstract plus 42 readings.
On page nine of the second note I chose station 42. The return restored the
last page and that block. A page number alone could not disambiguate the two
gauges, and a block number alone could not identify its publication.

In a second example the report disappeared after the search. Opening its
result produced an unavailable slot. Back in the list the old title and hit
were gone. In a temporary interruption, the other report stayed readable and
**Read again** recovered both. These visits used synthetic publications. A
separate check of the [text projection](../../../apps/web/src/knowledge/series/find.ts)
with a spoiler in the middle of a paragraph found the surrounding text but
did not match across the gap.

## When the guide is a better fit

Suppose the same class needs to find which of 180 chapters defines a term
while traveling without a connection. A maintained book with an index shipped
alongside its chapters can answer that question offline. Splitting the book
into 45 public notebooks would make a reader repeat the search 45 times and
still depend on fresh public reads. Use the indexed book there. The notebook
works for a short, deliberately chosen order in which each publisher retains
the ability to withdraw a reading.
