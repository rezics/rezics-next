# Can a guide answer a question from another page?

[Current contract](../../capabilities/zones/reading.md#find-a-passage-in-a-guide)

**Use a Zone for a small field guide whose answers live in published prose.**
A visitor arrives at a crossing note and needs to collect a bicycle. Both branches
have a page called *Island ferry*. Both have an *After landing* heading. One says
to use a blue shed. Giving a westbound visitor that answer sends them to the wrong
quay. A good search result lets the reader check the branch and the instruction
together, then send someone directly to that section.

## What a visitor can see

**GitBook.** In the public [Quickstart](https://gitbook.com/docs/getting-started/quickstart)
I opened Search and typed `redirects` with All docs selected. The first two results
were both called *Site redirects*. One belonged to Documentation, the other to
Developers under the API reference. The visible trails and summaries distinguished
them even though the accessible option names repeated. The
[search release note](https://www.gitbook.com/blog/new-this-month-new-october-2025)
describes type-ahead and section and variant filters. The
[guide to combining sites](https://gitbook.com/docs/guides/content-organization-and-localization/combine-multiple-docs-sites-using-sections)
explains why one query can reach several spaces. For one Zone, use the exact path
and passage in the selectable label. A product-wide result, an inferred parent
or a generated answer would leave the branch in doubt.

**Notion Sites.** I read the public [site customization instructions](https://www.notion.com/help/edit-and-customize-your-notion-sites).
They place visitor search and breadcrumbs under separate header controls on paid plans.
The [block link instructions](https://www.notion.com/help/create-links-and-backlinks#link-to-a-block)
describe copying an individual block from the editor. That is evidence for a useful
destination granularity. I did not verify that an anonymous visitor gets the editor’s
menu. In REZICS the reader can copy the section directly. The owner can correct
repeated titles during [guest review](../../capabilities/zones/configuration.md#check-a-whole-guide)
or change a path and retain the old address. The site audience still applies.
There is no separate switch to hide one readable page from guide search.

**MkDocs.** On [Writing your docs](https://www.mkdocs.org/user-guide/writing-your-docs/)
I opened Search and tried `index pages`. Results appeared after a further keystroke
and included a section excerpt with a link ending in `#index-pages`. The
[MkDocs 1.6.1 indexer](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/contrib/search/search_index.py#L60-L85)
([BSD-2-Clause](https://github.com/mkdocs/mkdocs/blob/1.6.1/LICENSE)) associates parsed
sections with table-of-contents targets. Full indexing includes body text. Restricting
the index to headings would miss the bicycle entirely. Use the same unit of reading,
but resolve it from newly admitted pages. A static download could outlive a change
of audience. I inspected the source independently of the public site's deployment.

## Try the handoff

Use the local [field school examples](../../../apps/web/src/stories/zones/reader/guidebook.stories.tsx).
These are fictional Web fixtures. They cannot establish production access or latency.

1. Enter through the old maps address at **Compare crossing windows**. Open **Find in guide**.
   Without a query, reach the last page through **Show more**. Type `bicycle`.
   Both instructions should appear immediately, even though the western one is on page 16.
2. On a phone, expand the western match and compare the red boathouse with the eastern shed.
   Copy the link. A blocked clipboard should leave a selectable address. On desktop,
   open the link in a new tab by keyboard. It should focus **After landing** on
   `/west/return`. Closing that tab leaves the query and expanded match intact.
   Close search to continue reading the original crossing note.
3. In the interrupted example only one ferry is searchable. Inspect the skipped path
   before relying on that answer. Retry to recover both. A change of revision instead
   requires a reload. Neither failure can establish that a second answer does not exist.

## When to keep a documentation product

Suppose the school adds a winter edition under a separate site and asks one query
to compare the summer and winter return instructions. Only the summer page mentions
a bicycle. The winter edition directs all equipment to a depot in a live timetable.
Even a complete search of summer prose gives a misleading answer for winter.
Keep a versioned documentation site for cross-edition discovery and open the live
source for departures. Reconsider when a reader can select both editions, see
which sources answered and share the chosen result under their current permissions.
