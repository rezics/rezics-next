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

The nine workspaces above and these three shared capabilities account for twelve of the
forty directions. The remaining twenty-eight have a home or a specific reason to wait.

### Extend the existing product

| Direction | Owner | Decisive observation |
| --- | --- | --- |
| Memo | Fast capture inside [Knowledge](knowledge-workspaces.md) | Save without filing, find an older thought beyond the first search window and turn selected writing into a private note |
| Clip | The [Connect extension](products/applications/connect.md) | Reopen an ordered set of passages, review the exact text for transfer and leave personal annotations out unless deliberately selected |
| Books | A themed [Zone](zones.md) and core Subjects | A guest can return from an edition to the exact list. A games editor and a character encyclopedia can reuse the same page structure |

Keep [Desktop](products/applications/desktop.md) shortcuts, offline
[Browser](products/applications/browser.md) notes and [Local Editor](products/applications/local-editor.md)
files in their respective clients. A companion can start the same job through a native menu
or offline file. The user chooses when to transfer material to the website.

### Keep the action where the person already is

| Direction | Existing home | When to reconsider |
| --- | --- | --- |
| Journal | Dates in Notes | People repeatedly plan and review a week independently of individual notes |
| Highlight review | A saved passage and its source | Scheduled review drives repeat use across unrelated works |
| Personal shelves | [Library](products/personal/library.md) | Managing individual physical copies and loans becomes a separate routine |
| Continue reading | Reader, progress and updates | Readers need a queue that spans independent providers |
| Questions | The relevant entry and discussion | Moderators maintain a reusable answer collection across works |
| Corrections | [Wiki](products/knowledge/wiki.md) and source evidence | Contributors need a cross-topic review queue with its own staffing |
| Interactive books | Studio and [Reader](products/applications/reader.md) | Authors and players return for independent playtesting or discovery |
| Author pages | Existing profile and published work | Maintainers need several curated pages, in which case try a Zone |
| Forums | [Realm](products/community/realms.md) membership and discussion | A community needs an editorial front page, which a Zone can supply |
| Updates | [Feeds](products/personal/feeds.md) and follows | People maintain subscriptions across external providers as a separate task |

### Prepare evidence before expanding

| Direction | Smallest useful example | What must be true first |
| --- | --- | --- |
| Read later | Reopen the exact saved passage on a second device | Retention, permissions and source changes are understandable |
| Study cards | Review a card and correct its source | A real schedule, editing and progress justify another daily habit |
| Reading clubs | A chapter-by-chapter group discussion | Organizers reuse a schedule and can manage spoilers and membership |
| Public notebooks | A writer selects a small series of analyses | Withdrawal, ordering and private ancestry remain clear across selections |
| Guide sites | One club authors and maintains a guide in a Zone | Another club can reuse its structure, verify guest visibility and withdraw it. Defer a separate Sites brand |
| Databases and boards | Two views of the same private records | Stable row identity, typed fields, edits and permissions work in both |
| Anime and manga | Where to continue after a season | An editor can maintain two reading routes through reordered or missing material |
| Film journals | A log tied to the cut actually watched | Contributors can distinguish versions and the owner controls the log |
| Soundtrack lookup | One scene and the exact recording | A second editor can verify the cut, time and credit |
| Music collections | Track, recording, release and owned copy | Matching these units survives reissues |
| Games | Follow one release across platforms | Compatible edition and platform data are maintained |
| Software alternatives | Compare options for one job | A named editor can reproduce the feature and version comparison |
| Visual novels | Identify a language patch and its edition | Platform, translation, compatibility and spoiler boundaries are clear |
| Papers | Trace a conclusion through a paper and a correction | Version and citation coverage support a reproducible trail |

### Hold the separate offer

| Direction | Why wait | Evidence that would change the decision |
| --- | --- | --- |
| Team wiki replacement | Page editing covers only part of the work | A group can delegate, remove access, audit changes, transfer ownership and leave with its records |
| Newsletters | A publication link solves distribution for the first experiment | Writers repeatedly need subscriber consent, scheduling, delivery and unsubscribe handling |
| Public model reports | Archive value and comparable evaluation are separate questions | The [benchmark owners](benchmarks.md) admit comparable methods, targets and evidence for public use |
| Recipe sites | A catalogue entry alone cannot support reliable substitutions | A maintainer can explain ingredients, measures, provenance and regional variants |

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
