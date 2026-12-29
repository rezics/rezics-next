# When a missing word reverses a letter

[Current contract](../../capabilities/community/feeds.md#search-subscribed-posts)

In **Author updates → Reading queue → All**, a subscriber looks for
`bridge is open`. A dawn report says the opposite. Its author put the
negation behind a spoiler. The visible words on either side are genuine.
Joining them with a space invents a sentence. Even when a second report
contains a real match much later, that invented opening can displace it.

## Reading and returning

[Apple Books for Mac](https://support.apple.com/en-lamr/guide/books/ibks5f526382/mac)
describes searching inside the book and going back after a jump through
search results. A subscriber needs two separate returns. Back goes to the
issue in the current search. **Back to queue** goes to the list the search
interrupted. Reading a passage should cost neither position.

The [PDF.js v4.10.38 find controller](https://github.com/mozilla/pdf.js/blob/v4.10.38/web/pdf_find_controller.js#L531-L557)
checks both the selected page and the selected match before scrolling.
It also tracks [match lengths within each page](https://github.com/mozilla/pdf.js/blob/v4.10.38/web/pdf_find_controller.js#L758-L798).
[Apache-2.0](https://github.com/mozilla/pdf.js/blob/v4.10.38/LICENSE).
The useful distinction here is between a matching issue and the actual
occurrence. A post link alone locates only the issue. A text fragment can
expose the phrase in a URL or land on another occurrence after an edit.
Keep the native discussion link. Show the first verified body hit directly
in the queue and expand the surrounding passage there. The compact and
expanded views use the very same match.

[MDN’s hidden attribute reference](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Global_attributes/hidden#the_hidden_until_found_state)
describes a browser mode where finding text can reveal it. That is useful
for collapsed sections readers can search freely. A spoiler remains the
reader’s choice even when their query guesses the missing word. Exclude it
before matching or preparing the passage. These comparisons use public
guides and open source, without account access or claims about other
products’ handling of this exact letter.

## One selection, two sources of text

In the [Bridge reports visit](../../../apps/web/src/stories/library/following/author-updates.stories.tsx),
*Looking for the ferry* has a later noon sentence allowing pedestrians.
Its bold word and ordinary text form one visible phrase. *A letter from the
pilot* has only the interrupted dawn sentence. Search for `bridge is open`.
Only the ferry letter belongs. **Read more context** shows the inspection
and the lane restriction. Search for `bridge is open to traffic` and neither
letter belongs. A title search for `pilot` still finds the second letter,
with the opening preview ending at the gap.

Save both reports, then five newer choices. Repeat the phrase search in
**Starred**. Continue past the first five saved references. Both river
reports predate the writer’s latest five, so this move also exercises the
exact discussion read. A changed letter must supply fresh evidence on Back.
A missing phrase is an ordinary miss. A withdrawn writer leaves a disclosed
gap, even if a direct link still works.

## Where this stops

Use the [document run boundaries](../../../packages/document/src/snapshot.ts)
for searching, then trim detached sentence fragments at the excerpt edges
when the match survives. Sentence segmentation is a display aid. Only the
run decides whether the words occur together. A real phrase across two
paragraphs will be missed. Try a shorter phrase within one paragraph.
The queue shows one bounded passage per issue. If the discussion reader
later supports a revision-checked position inside the visible text, it
could take a reader directly to that occurrence in a very long letter.
