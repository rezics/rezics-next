# Product entry plan

A student can bookmark a place to write, follow a friend's reading order and open a cited answer.
Each visit should start at the work the student came to do. Home helps people find another product.
It should never be a required stop on any of those three visits.

**Support nine direct workspaces.** A visitor can start with a product, a public result
or a configured topic site. The [product chooser](../apps/web/src/routes/products.tsx) at
`/products` helps someone who has yet to choose. Someone with a saved link can bypass it.

The [product guide](products/applications/web.md) explains how to get started.
[Product boundaries](product-model.md) identify the owner behind each record.
[Evidence and alternatives](research/index/product-entries.md) explain the choices.
[Release scope](scope.md) controls availability. A workspace in development, an approved
host and a live release are three separate decisions. The example addresses below have
no operational effect.

## Pick a starting point

| Product and native start | First useful result | How someone returns or takes the work away |
| --- | --- | --- |
| [Notes](products/personal/knowledge.md) `/knowledge` | Write a line without a title or account. Download a text copy or sign in to save a private memo | Retrieve it by text, date, pin or tag. Review an older version, export selected notes or develop one passage in a notebook |
| [Studio](products/creation/studio.md) `/studio` | Write the first chapter without creating a public record | Resume that manuscript, review a disputed save and take a copy in outline order |
| [Dialogue](products/personal/conversations.md) `/studio/conversations` | Review an export on the device, remove personal details and keep the selected messages | Find the draft again. Preview the selected publication, cite a precise reply and withdraw the publication without exposing the draft |
| [Research](knowledge/references.md) `/knowledge/research` | Assess how published documents or passages support a claim | Send only the public sources, or review a private interpretation and its notebook location before saving |
| [Compare](products/knowledge/analytics.md) `/catalogue/compare` | Identify each entry through a title, identifier or link and compare the evidence | Reopen the ordered pair, follow a difference to its source or export the values as reviewed |
| [Cite](products/knowledge/cite.md) `/cite` | Distinguish editions or recordings, then add the page or time used | Reorder the bibliography, reopen the downloaded project or send the sources to a citation manager as CSL-JSON |
| [Lists](products/personal/collections.md) `/collections` | Follow a reading order or start a private guide in My lists | Return to the exact occurrence, even when a work appears twice. The curator can preview changes and read the saved result |
| [Rank](products/community/boards.md) `/rank` | Build a board or reorder a private copy of a shared one | Save in this browser, exchange a board file or image, compare orders and deliberately add the result to a discussion draft |
| [Worlds](products/knowledge/atlas.md) `/atlases` | Explore a story map or create a private one | Return to an event on the right sheet, preview changes and share the released place at the intended story time |

A name such as `notes.example.test` can keep the workspace open at that address. Every
workspace also has a localized path on Main. Give a student the shortest route to a saved
thought. Give the recipient of a citation the precise public reading. Neither needs an
intermediate product page. An installed shortcut reopens the chosen start. A private draft,
local board and portable file have different lifetimes, which the relevant product must explain.

## Investment order

1. **Daily writing.** Prioritize Notes and Studio for people returning to their own work.
   A first save, an interrupted save and the next visit are one commitment. Importing a
   large archive has value only if someone can find and reuse the right item afterward.
2. **Work that travels.** Dialogue, Research, Compare and Cite can attract someone who has
   never visited the catalogue. Make the recipient's exact branch, passage, ordered pair
   or source independently understandable. Keep unshared reasoning and drafts local to their owner.
3. **Participation and creation.** Lists, Rank and Worlds each give the recipient something
   different to do. Follow an order, disagree with it or explore a point in a story. Preserve
   the original when the recipient experiments. The person making a public change controls
   when it is shared.

This order guides where to spend the next increment of design and research effort. Each
workspace has its own starting action, recovery and reason to return. Measure each separately.

## Choose the right owner

| Need | What the visitor gets | Where changes belong |
| --- | --- | --- |
| Do a job repeatedly | A focused workspace with the first action, recent work, help and an empty state | The existing product, including its access rules and recovery |
| Answer one question | An input, a result the recipient can reopen and a way to revise the question | The operation and evidence owner |
| Curate a topic | Named pages, navigation, language, appearance and admitted source selections | A [Zone](zones.md) with saved configuration |
| Recommend a sequence | A reusable order with a separate note for each occurrence | A [Collection](library/collections.md), optionally shown in a Zone |
| Govern participation | Membership, discussion rules and moderation | A [Realm](products/community/realms.md) |
| Identify a person, group or resource | A stable destination behind a name | The owner of the record and [Paths](paths.md) |

Only a distinct task, actual audience and reason to return justify another workspace. A new
address can take someone to any of these destinations. It conveys no ownership, subscription,
editorial power or access. An independent [application or service](product-model.md#applications-and-services)
also needs a reason such as offline work or a different operating boundary.

## Books is a Zone

Keep the [Books discovery design](https://storybook.rezics.com/?path=/story/zones-books--home)
as a theme on a configured Zone. The discovery page can select, arrange and style shared
blocks. On a single book, edition or character, the [Subject](products/knowledge/catalogue.md)
owns identity and facts. [Wiki](products/knowledge/wiki.md) owns the correction journey.
A name, a summary, a source and a proposed correction must still refer to the same entry
when approached from a second topic site. Preserve the visitor's selected Context and
the return to the originating list.

A books editor and a games editor should be able to make different sites by choosing
different pages, copy, languages, definitions and admitted lists. A third editor can use the
same starter twice for different audiences. Each saved Zone keeps its own identity. Assigning
a name, changing the theme or putting a site in guest navigation must never select an engine.

1. **Start with a plain guide.** Put text on Home and directions on a second page. Copy the
   second link. Changing the site audience affects both pages. Check the saved page as a guest
   before offering it as a public link. Withdrawing it must also stop the old link.
2. **Vary the content.** With the appropriate grants, configure an edition list on one site
   and a game list on the other. Use the same page reader, navigation, paging and return
   behavior. Preserve the Zone, page, list, choice and exact occurrence through a visit to a
   Subject. A list can be empty and still have a continuation.
3. **Try the wrong shortcut.** Point the Books entry at the plain guide. It must not fetch
   a chapter, show reading progress or issue a catalogue query just because of the shortcut.
   A real works list on a different Zone keeps its valid filters without that name. A mixed
   page must keep its other sections usable.
4. **Take a site away.** An optional shortcut with no binding can offer its declared built-in
   destination. A conflicting, invalid, unavailable or withdrawn binding must never widen the
   request to an unrelated catalogue. Keep a retry where appropriate. An explicitly supplied
   ISBN is still an identifier lookup with its own admission.

Keep title, edition, identifier and chapter semantics with [their owners](book-discovery.md).
A [reading position](products/personal/progress.md) belongs to the reader. Editorial page
structure belongs to Zone. When a second topic needs the same layout or action, improve
the shared capability and its callers. Avoid a new application, role, route family, store
or deployment per topic. Use an existing native directory for its own inventory.

The first release allows [static Zone pages](zones.md#public-exposure-boundary).
A starter does not open dynamic sources. Search, scoped catalogue rows, mounted Collections
and each list's underlying data still require the corresponding admission. A product plan,
a preview and a working direct URL cannot change these conditions.

## Portfolio decisions

Keep forty reasons to visit, each with one owner. A writer can use a public notebook,
a scheduled reading list and an author feed for the same book. Reordering the notebook
must leave the list and every reader's saved place alone.

Start at [Products](../apps/web/src/routes/products.tsx) for the nine workspaces, or
jump to **Reading**, **Community** or **Topic guides**. The directory links to existing
destinations. It never reads a visitor's shelves, drafts or subscription choices to
assemble that menu. [How to evaluate a visit](research/index/product-visits.md) covers
the other clients and shared products.

Use the [replacement comparisons](research/product-visits/replacement.md) to challenge each decision. The linked owner sets the exact behavior, prerequisites
and availability. A working example gives no estimate of catalogue coverage, demand or
release readiness.

### Keep and reuse personal knowledge

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Topic notes](research/reading-and-writing/references.md) | Find a notebook page by the beginning of its title, then move the second of two identically named sections and review incoming links | A section stays in its document. A page link leaves its target in the original notebook |
| [Quick capture](products/personal/knowledge.md) | Save an untitled memo or bring selected observations from an older notebook. Check apparent repeats against the full text and return to an interrupted save | Keep the archive. Closing the import loses its working selection and progress |
| [Journal](../apps/web/src/knowledge/writing.md) | Jump to a day with entries. Choose memos from the seven days ending there and edit a private weekly note | Only saving the new entry gives it a date. Editing the original preserves its day |
| [Web clipping](products/applications/connect.md) | Save a passage and its address in Connect. Review the location and your own note before taking an excerpt into Notes | A citation alone holds no reading copy. A handoff creates no notebook entry until the writer saves it |
| [Highlight review](../apps/web/src/library/continue/study.md) | Compare two account bookmarks from different editions and open either passage in its own chapter | A missing or changed source needs review before credit |
| [Read later](../apps/browser-extension/README.md#read-later) | Resume a saved article, mark a repeated sentence and choose whether your comment goes into a new notebook note | The reading copy stays in the browser profile. Further marks cannot update the note |
| [Research](../apps/web/src/knowledge/public-reading.md) | Write separate interpretations of two passages and choose which public sources to share | A matching block ID can contain different words. A private interpretation stays out of a shared link |
| [Conversation archive](conversations.md) | Choose a prompt and its intended reply, redact selected text and inspect the excerpt before sharing | A text replacement cannot detect all private information. Sibling replies and the original archive stay separate |
| [Study cards](../apps/web/src/library/continue/study.md) | Rehearse missed cards, return from a source and resume the round without grading | A change in another tab ends practice. Reload the deck before trusting its schedule |
| [Team knowledge](knowledge/access.md) | Find the right manual among namesakes, confirm the next editor can open it and check direct and Realm access before a contributor leaves | A notebook editor cannot replace an absent owner. The collaboration pilot still applies |

### Find, read and discuss a work

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Books](book-discovery.md) | Choose a printing from a mixed Zone list and follow the edition to its published chapters. Return to the same occurrence | Each record still opens on its Subject. The theme grants no source access |
| [Edition comparison](products/knowledge/analytics.md) | Compare editions, inspect chapter order and choose the right passage to try in another text | Neither a title match nor the same chapter number proves that passages correspond |
| [Citations](products/knowledge/cite.md) | Distinguish two editions and cite a page in each. Compare the old and revised lists before changing the numbers in a manuscript | Cite can reconstruct the markers in two saved projects. It cannot locate the places where you pasted them |
| [Personal shelves](library/loans.md) | Plan which copy to get back by Wednesday. Record the return and open its receipt beside another copy | A personal shelf has no lending desk or reservation queue |
| [Continue reading](../apps/web/src/books/reader/progress.md#reread-without-moving-a-saved-passage) | Check the latest release or try a chapter in another publication of the same work, then return to the saved passage | A follow can include several editions. Readers choose the counterpart themselves |
| [Reading guides](products/personal/collections.md) | Follow a guide with the same book twice. Choose up to ten readings and write a different question for each in a new private Collection | The original guide and your copy can diverge. Changes need another review |
| [Ranking](products/community/boards.md) | Choose a shuffled pool, answer independently and compare two sets of placements, including ties | The files travel between readers. An exchange cannot enforce blind voting |
| [Reading clubs](library/collections.md) | Find the next dated reading, check the assigned chapter and open the exact discussion or post | Hiding a prompt avoids spoilers. It grants no access to a private discussion |
| [Questions](research/communities/accepted-answers.md) | Find the discussion in its publication place, identify the proposed answer and follow its evidence | The place determines who may accept an answer. Selection alone cannot change a fact |
| [Corrections](products/knowledge/wiki.md) | Open the precise claim and review the source for a proposed change to that edition | A reviewer still decides whether the evidence supports the change |

### Write, publish and follow

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Long-form writing](../apps/web/src/studio/manuscript-contract.md) | Find a passage in a saved chapter, choose what goes to the reader and inspect a paper proof. Add a blank page before a chapter if needed | Check facing pages in print preview. The printer and browser determine the final layout |
| [Branching stories](../apps/web/src/narrata/README.md) | Find a broken destination, repair it in the draft and try the route again | A sample playthrough cannot prove that every conditional route reaches an ending |
| [Worlds](../apps/web/src/atlas/reader.md) | Check whether a reader can discover a transfer on a given day without the station plan | An author’s rehearsal cannot grant access to hidden maps or events |
| [Public notebooks](knowledge/public-notebooks.md) | Share two to four publications in order. When a correction appears, review the replacement and issue a new link | The original link keeps its selection. A curator cannot republish withdrawn text or change an address already in print |
| [Guide sites](zones/configuration.md#check-a-whole-guide) | Check guest access, search the guide for a passage and open the correct heading on one of two identically named pages | The visitor checks up to 16 published prose pages. A missing page can still hold the answer |
| [Author letters](feeds.md#author-updates) | Catch up on a writer’s earlier issue before reading the newest opening, then resume from that writer’s saved point | The in-app subscription creates no email list, sending job or delivery receipt |
| [Author pages](../apps/web/src/accounts/public-profile/README.md) | Choose the public list or essay that introduces your work. Review the links as a guest | A credited work cannot establish who wrote a post. Every link still needs its own access |
| [Tables and boards](knowledge/research-table.md) | Open a research table, follow a cited passage and compare it with the current note. Find other rows referring to that note | A file holds up to 200 records. Passing it to a colleague does not grant access to the notebook |
| [Forums](research/communities/forum-replacement.md) | Find a thread by place and classification, read the replies and return to the relevant list | A Realm governs membership and discussion. A guide page can introduce the group |
| [Feeds](products/personal/feeds.md) | Compare the next letters from two writers and return to the right account even when their names match | An author checkpoint cannot represent independent unread flags across external feeds |

### Follow the evidence across media

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Anime and manga](../apps/web/src/features/catalogue/manga-reader/README.md#after-the-anime) | Inspect possible starting points after an episode. Check the cited overlap and open the exact volume and chapter | An episode can combine distant scenes. A plan alone cannot establish which chapters it covers |
| [Film journal](library/consumption-diary.md) | Plan a second screening, log the chosen cut, then correct the earlier viewing | A private screening diary and a public review have separate audiences |
| [Scene music](catalogue/music.md#trace-a-scene-to-an-edition) | Find the second use of a recording in one episode and return to the cue | A composition credit alone cannot establish which performance was heard |
| [Record collections](research/index/recordings-and-copies.md) | Choose a recording and compare its track positions across pressings. Inspect the listing and check the copies you own | An indexed position alone cannot identify the physical disc in your hand |
| [Games](catalogue/games.md) | Switch platforms and return to a particular release with its own play time and progress | Logging play cannot transfer a game save between platforms |
| [Software alternatives](../apps/web/src/features/catalogue/README.md) | Find a candidate release, compare licence and distribution evidence and return to the shortlist | A partial result cannot confirm an unrecorded feature or platform. Search access is still required |
| [Model reports](research/index/model-reports.md) | Compare two releases for a specific task. Follow the measure, direction, method and conditions behind a reported advantage | Missing or incompatible evidence leaves the decision open. The report runs no model |
| [Visual novels](catalogue/games.md#choose-a-release-for-a-language-or-patch) | Compare two translation packages for the same release, including a choice from another page | The publisher still has to confirm the exact build and region. A listed language says nothing about translation quality |
| [Paper trails](products/personal/knowledge.md) | Follow two papers to the same disputed source, inspect the exact revision and return to the comparison | Only references in the inspected publications are searchable. A correction can change the conclusion |
| [Recipes](catalogue/recipes.md#cook-a-different-number-of-servings) | Scale a recipe, save two household versions and compare quantities while cooking | The versions use the same recorded method. The checklist makes no substitution or safety judgment |

### Choose a client

Use [Desktop](products/applications/desktop.md) shortcuts for a recurring workspace,
[Browser](products/applications/browser.md) for a saved research layout and
[Local Editor](products/applications/local-editor.md) for a Markdown file on disk.
[Mobile](products/applications/mobile.md) can retry the chosen chapter when a hosted
page fails. [Launcher](products/applications/launcher.md) identifies one installation
and [Overlay](products/applications/overlay.md) helps someone return to the game.
Each host owns the state needed for that return.

## Roll out addresses separately

1. **Start with native links.** Reopen a saved task from a bookmark or a message, with a
   fresh session, another language and a second account. Keep the same authorized destination
   through [sign-in](accounts/sessions.md). A shared result needs a durable resource address.
   Keep the sender's transient cursor, draft, local layout history and private notes out of it.
2. **Choose the address behavior.** On an approved first-party site, a localized root
   starts the product and its own pages stay on that site. An explicit redirect instead opens
   the ordinary destination on Main. The redirect address itself serves no workspace.
   Use that option only for shortcuts. A dedicated topic address selects a public Zone by ID and rechecks its Home.
   See the [Web contract](../apps/web/docs/public-pages.md).
3. **Qualify the complete visit.** Provide local navigation, recovery and help. Confirm
   exact origins, sign-in callbacks, sign-out, uploads, language, installation, cross-product
   return, link previews and withdrawal. Never copy a visitor's session or draft to a sibling
   host. Keep one [canonical public URL](seo.md) per language for the same reading. Existing
   [Handbook](../apps/handbook/README.md) addresses remain reserved.
4. **Make removal cheap.** Keep the ordinary links working if an alias is disabled. Plan
   redirects for issued public links before moving a canonical page. A failed or retired
   Zone must not become an unrelated search page. Domain provisioning, certificates,
   host registration, release and rollback stay with their [operators](../tools/release/README.md).

Do not infer an account, Realm, Zone, publication or product from a host label. An
allowlisted entrance can select a destination. The destination checks current access.
User-owned domains, wildcard allocation and general hosting need separate operating decisions.

## Decide from observed visits

Use comparable cohorts and change one variable at a time. First compare a route through
Home with a direct link to the same task. Then compare that direct link with a short address
to the same page. Separate new and returning users, language, device and acquisition channel.
A person following a public citation should not need an account merely to be counted.

| Decision | Count and denominator | Stop or revise when |
| --- | --- | --- |
| Is entry easier? | First successful task per eligible arrival, plus time to that result and wrong destinations | Faster clicks hide more failed sign-ins, lost work or wrong records |
| Does the workspace earn a return? | People completing another meaningful action within seven days per first completer with seven days of observation | A shortcut works as well as another home, or return requires unrelated navigation |
| Is the shared object useful? | Recipients reaching the intended occurrence, comparing or continuing per admitted shared visit | People only see a title, cannot verify a claim or must recreate the sender's choices |
| Does a name help? | Successful revisits and unaided address recall with the same destination and audience | The name adds no value beyond the route, confuses the audience or increases support work |
| Can the site be maintained? | Time to correct a representative error and remove a withdrawn item across current placements | A new topic requires a fork, stale copies or an unstaffed moderation queue |

Set a minimum useful improvement and observation window before each trial. Report the
denominators, uncertainty and failed visits alongside successes. The seven-day window is
a proposed comparison for frequent tasks. Use a chapter cycle for serials and recipient
success for occasional tools. Record no private bodies, search terms, source URLs or clipboard
data for these counts. Use opt-in research where existing measurement cannot answer the question.
Any unintended disclosure, silent loss or widening of access stops the affected trial.
These are decision criteria. No adoption, retention or search ranking gain is assumed.
