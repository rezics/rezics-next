# Which mention of the lantern belongs in the next sentence?

[Current contract](../../../apps/web/src/studio/manuscript-contract.md#find-a-passage-while-writing)

**Use Reference when a remembered phrase is the only clue to another saved chapter.**
Leave the unfinished sentence in Night 19. Search for _lantern_ and read the words on
both sides of the match. The title filter in [the chapter viewer](studioindex.md)
can miss the right draft twice. It might be on the next page and its title might be
_Night 1_.

## How a search result becomes a destination

I read the public instructions and inspected tagged source. These describe the other
products’ behavior. I did not run either desktop application.

- [Scrivener Project Search](https://www.literatureandlatte.com/blog/use-scriveners-project-search-to-find-anything-in-your-projects)
  lists matching files and keeps the terms highlighted as the writer moves among them.
  The [Windows manual](https://www.literatureandlatte.com/docs/Scrivener_Manual-Win.pdf#page=223)
  describes reopening the previous search as a collection, even after reopening the
  project. That suits an author checking every use of a renamed town over several days.
  A [writer’s question about repeated matches](https://forum.literatureandlatte.com/t/word-search-result-display/150204)
  illustrates the remaining cost of locating an individual sentence. That report cannot
  establish how often this happens. Keep a result group while the author checks
  another passage. Saving a private query after that visit would be a separate decision.
- In [novelWriter v2.7](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L10-L21)
  (GPL-3.0-or-later), [starting a search](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L260-L280)
  invokes the editor save and searches the project. The [result tree](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L327-L354)
  groups snippets by item. [Double-clicking a snippet](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/search.py#L294-L301)
  sends a handle, start and length to an open-and-select command. Separately, the
  [viewer history](https://github.com/saga-soft/novelWriter/blob/v2.7/novelwriter/gui/docviewer.py#L529-L586)
  returns to a document and scroll position. Studio needs the snippet’s precision
  and the viewer’s independent return path. A hosted save would create a revision
  for a sentence the author was still composing.

## A choice that survives a second read

Use the [two local examples](../../../apps/web/src/stories/content/studio/studio-reference-search.stories.tsx)
with the same author and Book. These exercise Studio’s Web interface with synthetic
data. They do not establish production latency or access to another account.

1. Leave the caret after “At dusk, ”. Choose **Reference → Find in drafts**. Searching
   _Mara_ finds two chapters called _The crossing_. Compare the document references
   and excerpts. One describes a bus, the other a boat. Read one, choose **Results**
   and inspect the other. A title, date or chapter number alone cannot identify them.
2. Search _bell_. Continue past the first twelve results. In Night 1 the thirteenth
   occurrence completes the rhyme. The chapter also contains formatting and paragraph
   breaks. Counting characters from the start of the displayed text would use a different
   coordinate system from the editor’s. Studio verifies the saved range first and
   [locates it in the reading text](../../../apps/web/src/studio/manuscript-reference-passage.ts).
   **Write** resumes the sentence. On a phone, **Reference** returns to the same match.
3. In the changed example the search sees a brass lantern. An intervening save
   substitutes a tin lantern and leaves the brass one on the quay. The new version
   still contains _lantern_. Repeating the query inside it automatically would make
   an old excerpt appear to support a different fact. Ask for a fresh search and
   a new choice. A temporary failure instead lets the writer retry the admitted read.

In the [bilingual example](../../../apps/web/src/stories/content/studio/narrata-author.stories.tsx)
the French chapter is open at _la carte des marées_. Searching for _tide chart_ brings
up its English counterpart, _The signal desk_. Searching only the titles in the visible
outline would miss it. Use the document ID to check which save the excerpt belongs to.
The chapter list alone does not establish which language a reader will receive.

## When to choose another tool

Suppose the English draft says _tin_, its unplaced translation says _brass_ and
the released edition still uses the previous English revision. A translator checking
the current drafts can use these excerpts. An author promising continuity with the
printed edition needs that exact edition, even if both titles and the first dozen
matches agree. To correct the earlier draft, use **Chapter drafts → Find in drafts**
after securing the current work. The reference search only reads.
