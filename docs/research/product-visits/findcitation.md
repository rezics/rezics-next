# Can I cite a sentence when I cannot remember the page?

[Current contract](../../../apps/web/src/knowledge/public-reading.md#find-a-reference-across-branches)

A writer has just typed “Where did the key go?” in a notebook. The answer is in an unopened
branch. Three pages called *Shift report* mention a brass key. Looking up “brass key” in loaded
titles returns zero, even if the correct report happens to be on screen.

**Use Notes for a remembered phrase in a known notebook when the reference needs to survive
edits.** The writer can compare the three instructions, check one saved version and cite a
particular paragraph without leaving the draft. Finding a likely page and deciding which claim
to preserve require different evidence.

## How other editors get from words to links

I consulted public Craft help and read Logseq 0.10.9 source on 28 December 2026. These are
documented workflows and implementation observations. I did not sign into a private workspace.

- In [Craft's link menu](https://support.craft.do/en/organize-and-find/linking), typing
  `@` or `[[` starts a suggestion list for documents, pages and blocks in the Space.
  [Quick Open](https://support.craft.do/en/organize-and-find/search/quick-open) primarily
  looks up names. From the browse screen on Windows and Web, the writer can carry those
  words into a full search of the current Space. That handoff is useful when the writer
  remembers the wrong kind of clue. The manual does not establish that the mention menu
  itself searches every sentence.
- Logseq separates [block search](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/search.cljs#L92-L98)
  from its [page-name index](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/search.cljs#L135-L150).
  The [editor requests 20 block matches](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/handler/editor.cljs#L1669-L1674)
  and removes the current block and its parents. The [selection handler](https://github.com/logseq/logseq/blob/0.10.9/src/main/frontend/handler/editor.cljs#L1951-L1966)
  inserts a reference derived from the chosen block's UUID. These observations apply to
  [that release under AGPL v3](https://github.com/logseq/logseq/blob/0.10.9/LICENSE.md).
  Other ways to search the graph can have different limits.

In Notes, a single button to open the first suggestion would make a confident mistake.
The owner needs to see **which report** matched, then **which passage** will be cited.
Carry the words into the next search, keep the writer's own attachment separate and require
a fresh read before accepting a target.

## The late result

The [Find Citation example](../../../apps/web/src/stories/content/knowledge/knowledge-workspace.stories.tsx)
uses the synthetic archive from [Who should get the brass key?](pagebody.md). This time
the writer stays in *Season 1*.

1. Add an exact reference, open the notebook picker and type “brass key”. **Find text** checks
   saved pages in all branches. The example interrupts the read after 128 pages. Retry reaches
   512 with no matches and an offered next page. Declaring the search finished here would miss
   every relevant report.
2. Compare the winter instruction for the night porter with the summer instruction for the
   crossing supervisor. Inspect the winter entry. Its revision has changed since the search.
   Return to the same results page. The old match drops out on the fresh read. The museum
   store on the next page is a third possible destination for the same words.
3. Inspect the north pier report. **Choose a passage** brings the phrase into the
   [saved passage picker](chooseblock.md). Verify paragraph 29, then decide whether the
   draft needs that paragraph or the entire revision. Apply and use **Read in this notebook**
   to check where the citation lands. Applying updates the draft. Saving is separate.
4. In the title-only example, use [Find page](findpage.md) with “Shift” and compare paths on
   the next page. Outline access can resolve a title prefix. It gives no authority to read
   search excerpts across the notebook.

The [body operation](../../../services/kernel/src/content/knowledge-body-search.ts) examines
at most 64 candidates and returns at most 12 matching pages per request. A user action can
cross eight windows, stopping on matches, interruption or exhaustion. Title pages hold up
to 20 rows. Only a selected destination needs a document read. Lookups keep private words out
of the route. Searching for an absent phrase among a million small pages would still take at least
[15,625 bounded scans](../../capabilities/knowledge/outline.md#find-text-in-saved-pages). Prefer **Find page** when
the title prefix is known. Repeat a text search to pick up later edits behind the current position.

I tried these examples in the English web editor with synthetic reads, a desktop keyboard
and a narrow touch viewport. After cancelling the title lookup and returning to the document, typing
continued immediately after the question mark. After applying the passage, private inspection focused
the selected paragraph. These visits cover the interface. They give no estimate of live service latency.

## When the choice changes

A dispatcher updating a standing order needs tomorrow's handover. Pinning today's paragraph
would preserve the very instruction the dispatcher intends to replace. Choose **Link a note**
when the same page will carry the updates. If only a few letters of a name across several
workspaces are known, Craft's cross-Space Quick Open has a wider starting point. A notebook
owner searching saved text cannot discover a phrase that exists only in an unsaved draft.
