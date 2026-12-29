# Which gate for the last boat?

[Current contract](../../capabilities/zones/reading.md#find-a-passage-in-a-guide)

**Group by the link a guest can open. Within each group, let the reader
choose a particular mention.** In a local field school guide I added six
mentions of a gate under *After landing*. The search reported one match.
There really was just one heading to link to, but the first matching paragraph sent
early arrivals north. On a phone, even expanding that result left the
instruction for the last boat below the screen.

## Two different units of search

[Firefox Help](https://support.mozilla.org/en-US/kb/search-contents-current-page-text-or-links)
describes a current highlight, an ordinal, a total and arrows to move to the
next or previous occurrence. That model answers “which mention am I reading?”
It assumes the page is already open. Our guest is still reading the atlas
when the answer turns up on the western ferry page.

[Pagefind’s sub-results](https://pagefind.app/docs/sub-results/) give a
useful alternative for navigation. A heading with an ID can start a result
with its own excerpt and address. Text before the first such heading can
belong to the page. The documented preference for sections with many hits
would bring a densely written timetable forward. It would do little for two
similarly named return routes where direction matters more than frequency.
Keep the [original guide order](guidebook.md) and show the path.

On Pagefind’s documentation site I opened search and typed `sub results`.
The first result offered a component and an
[Attributes link](https://pagefind.app/docs/components/searchbox/#attributes).
Both showed much the same excerpt. Following the latter took me to the
level-two heading. Back returned to the documentation with the search box
closed. That worked for reaching a section. For comparing two boat times
I want to keep the current occurrence in view on return.

I also read the MIT-licensed
[CodeMirror search cursor at 6.5.11](https://github.com/codemirror/search/blob/6.5.11/src/cursor.ts#L50-L74)
([license](https://github.com/codemirror/search/blob/6.5.11/LICENSE)).
The cursor distinguishes advancing past a match from including overlaps.
The guide counts non-overlapping literal matches within a displayed block.
A search for `ana` in `banana` counts once. CodeMirror documents compatibility
decomposition in its [constructor](https://github.com/codemirror/search/blob/6.5.11/src/cursor.ts#L23-L38).
We retain the guide’s canonical composition and whitespace folding. A typed
accent can match a decomposed accent. The excerpt preserves the visible case
and marks whole graphemes, even when the query hits part of a joined emoji.
The Firefox comparison comes from its manual. I did not run CodeMirror
or index a guide in Pagefind.

## A late answer and a limit on sharing it

Open **Find in guide** from the atlas and enter `gate`. On **/west/return**,
expand *After landing*. Paragraph 2 has three mentions. Paragraph 3 warns
that the east entrance has steps. Skip to paragraph 5, then move from the
blue gate signs to the sixth mention. After sunset, ring twice at the west
gate. A guest can check the surrounding passage before sharing.

All six answers have the same public destination. Six separate links with
identical headings would crowd out the next route. Open or copy the heading
address once. Closing the new tab leaves the chosen words in the finder.
The recipient still has to read down from that heading. If a precise link to
the evening instructions is essential, the guide owner could give them a
separate level-two heading. A local match number would change as soon as
someone added a sentence earlier in the passage.

[Matching](../../../apps/web/src/zones/guide-search.ts) keeps counts and
positions by matching block. Moving between occurrences rereads only local
text. The guest sees the same missing paths or changed-guide warning as
before. A previously found sentence cannot grant access on a later visit.
