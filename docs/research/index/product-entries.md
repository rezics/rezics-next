# Which task deserves its own address?

[Current contract](../../products/entries.md)

A reading group can share a guide with ten thousand visitors. A student might open the same
private writing field ten times in a day. Both need direct access. Only the second example
gives us a reason to spend the first screen on recent work. To decide whether the first needs
a site, ask who will maintain it, what its readers will return for and whether one ordered
list can answer their question.

Use the [forty visits](../../products/entries.md#portfolio-decisions) to choose the task.
The studies below pair help and design guides with concrete open source implementations.
They tell us which behavior to look for. Switching cost, demand, import fidelity and catalogue
coverage still need evidence from people bringing their own work.

## What happens on a second visit?

| Try this | Evidence and decision |
| --- | --- |
| Save two thoughts on different days. Return after a week without writing anything | [Memos calendar code and Craft daily notes](../../../apps/web/src/knowledge/writing.md#design-evidence) inform navigation between days with entries. Opening an empty day leaves the notebook alone |
| Remember the title of a project but forget where it lives | [Notebook links](../reading-and-writing/references.md#observed-operations) show why a writer needs the notebook and a few words of context beside each result. Opening a result must preserve the unsaved draft |
| Move one paper from To read to Reading on a board and reopen its table | [Notion and Baserow](../product-visits/tableviews.md#follow-the-comparison) show how views can share a record. Check that [the same record](../../capabilities/knowledge/research-table.md#ask-a-question-about-each-source) keeps its number and source across views and a JSON backup. This exercise leaves concurrent editing untested |
| Change a private page after sending the reading order | [Publishing choices](../../capabilities/knowledge/public-notebooks.md#reference-decisions) separate a link to chosen publications from a whole site. Check what a guest sees if one publication is withdrawn |
| Resume a saved article on a train, then check the wording of the cited paper online | The [clip queue](../../../apps/browser-extension/README.md#design-references) retains a local reading copy. [Research](../../../apps/web/src/knowledge/public-reading.md#papers-and-editorial-changes) compares disclosed versions and asks the reader to choose the evidence again |
| Lend two copies of one printing and take back only the annotated one | [Copy identity](../../capabilities/library/loans.md#evidence-and-choice) must survive checkout and return. The same distinction between a recording and a copy matters for [music](recordings-and-copies.md) |

For the application around a visit, follow the [client and product studies](product-visits.md).
A tab, saved file, account setting and public citation have different destinations on return.

## What would someone switch for?

| Starting point | What to reproduce in a real visit | What would defeat the proposal |
| --- | --- | --- |
| [Memos](https://usememos.com/), [flomo](https://flomoapp.com/) and [Keep](https://support.google.com/keep/answer/6320648?hl=en) | Capture a line while holding a phone. Put it away. Recover it by date before organizing anything | A required title, public topic, destination picker or second save makes capture a filing task |
| [Notion pages](https://www.notion.com/help/create-your-first-page) and [databases](https://www.notion.com/help/intro-to-databases) | Start a private page and develop a project around it. Separately try one record in a table and a board | A page tree cannot by itself preserve typed columns, filters, views or a team's operating process |
| [Craft](https://www.craft.do/) and [its publishing flow](https://support.craft.do/en/share-and-publish/publish) | Write a polished document, inspect it on a phone and send a link that reads well without the editor | Publishing needs a site builder first, or the author cannot tell what a recipient will see |
| [Obsidian](https://obsidian.md/) and [Publish](https://obsidian.md/publish) | Keep a file locally and decide later whether to publish selected writing | An account is required before writing or a local file is silently added to a hosted workspace |
| [Readwise](https://docs.readwise.io/highlights/docs/importing-highlights/ocr) and [Zotero](https://www.zotero.org/) | Take a paper quotation and its page number back to the right edition and use it in an argument | The source collapses to a title, or copy turns a supplied page number into an asserted catalogue fact |
| [Reedsy Studio](https://reedsy.com/studio/) and [World Anvil](https://www.worldanvil.com/) | Continue a second chapter, consult setting notes and check a reader's view of one place | The author must publish an unfinished character or disclose future events to explain an earlier scene |

The first three comparisons support a single Knowledge workspace with several ways to enter it.
They are weak evidence for replacing a whole team wiki. [Verified pages](https://www.notion.com/help/wikis-and-verified-pages)
introduce a continuing responsibility to review information. A shared editor alone cannot
demonstrate that a departing owner has a successor.

For publication, distinguish three concrete choices. [Notion's site guidance](https://www.notion.com/help/public-pages-and-web-publishing)
calls out subpages and automatic updates. A REZICS [notebook publication](../../capabilities/knowledge/README.md)
selects a revision of one document. A [Zone audience change](../../capabilities/zones/configuration.md)
applies to the whole configured site. Put a second page on each side of the example. Ask the author
to predict which page a guest can open after a private edit, an update and a withdrawal.

## What can a small, separate tool prove?

[ZoteroBib](https://www.zotero.org/blog/introducing-zoterobib/) lets people assemble a bibliography
without setting up a research library. [LibraryThing and TinyCat](https://www.librarything.com/about)
illustrate another useful split. The person maintaining the records and the visitor browsing a small
library have different first actions. Try changing the input or audience while keeping one record.
These examples give no evidence that duplicating storage or splitting account systems would help.

- **A comparison to send.** Use two [Open Library](https://openlibrary.org/) edition records as
  an example of how a recipient can identify a printing. Ask which translation has an extra chapter.
  Compare with two credits on a concert and an album. A durable pair and clear source evidence help
  both. An unrecorded chapter cannot by itself establish an omission.
- **A guide someone follows.** Start with a list that includes the same work twice for different
  reasons. Send the second note, open the work and move the note before returning. Only a stable
  occurrence can recover the curator's meaning. A [ranking tool](https://tiermaker.com/) poses a
  different question. Can a recipient make another arrangement without changing the original?
- **An answer worth citing.** [ChatGPT shared links](https://help.openai.com/en/articles/7925741-chatgpt-shared-links-faq)
  already provide a way to send a conversation. Ask a recipient to distinguish a reply to a person
  from its preceding prompt in a different branch. A precise return to the selected words could
  support an archive. If sending the conversation answers the question, leave it within Studio.

## Can the visitor bring work in and take it out?

Use small, authorized samples produced through the relevant
[Memos](https://usememos.com/docs/usage/export-import),
[Notion](https://www.notion.com/help/export-your-content),
[Craft](https://support.craft.do/en/import-and-export/export/folder) and
[ChatGPT](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data)
export paths. An upstream export is evidence of a possible input. Check support for each format
before offering an importer.

1. Include repeated titles, a time-zone boundary, a missing attachment and an internal link.
   For a conversation include alternatives and a missing parent. Keep originals unchanged.
2. Preview the supported selection, skipped items, unresolved relationships, dates, visibility
   and destination. Never infer a public audience from a public source.
3. Interrupt a save, retry and find the same item after a new sign-in. Check for duplicates,
   preserved text and stable references. Follow one link from the copied result.
4. Take a selected item back out. Record which fields, attachments and links survived. Keep
   private data out of a public export. A published copy outside the product cannot be recalled.

## What is worth maintaining by hand?

[Where Does the Anime Leave Off?](https://wheredoestheanimeleaveoff.com/about-where-does-the-anime-leave-off/)
illustrates a useful question about adaptations. Start with one season that reorders scenes.
Have an editor provide a direct continuation and a second route through omitted material.
Ask a reader with a different translation to identify the right chapter without seeing spoilers.

A [Tunefind example](https://blog.tunefind.com/2018/06/top-tv-song-experience-ludovico-einaudi-starkey-sense8/)
and the [MusicBrainz entity model](https://musicbrainz.org/doc/MusicBrainz_Entity) show why a song
name can leave a recording unresolved. Start with one cut of one episode. Trace a time to the
recording and back to another scene. Stop at the work if the recording is unknown. Measure how
long a second editor needs to verify and correct either example before opening a directory.

## What could a subdomain change?

[Google's site name guidance](https://developers.google.com/search/docs/appearance/site-names)
treats a subdomain as a possible site boundary. It gives no reason to predict a ranking gain for a
redirect. [Duplicate URL guidance](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls)
also matters if the same public reading is reachable under several names.

First give someone the direct route and see if they complete the task. Keep the destination
identical when testing whether they remember a shorter address. A permanent product origin
deserves separate work if visitors need their own navigation, support or search identity there.
The [entry plan](../../products/entries.md#decide-from-observed-visits) sets out the observations
that can change these recommendations.
