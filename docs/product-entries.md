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
| [Notes](products/personal/knowledge.md) `/knowledge` | Write a line without a title or account. Keep a file before signing in and import it as a private memo | Retrieve it by text, date, pin or tag. Review an older version, export selected notes or develop one passage in a notebook |
| [Studio](products/creation/studio.md) `/studio` | Sign in and write a first chapter in a private Book | Resume the manuscript, review a disputed save and choose the order of a proof without rearranging the Book |
| [Dialogue](products/personal/conversations.md) `/studio/conversations` | Review an export on the device, remove personal details and keep the selected messages | Export the review before signing in. Save a private draft, preview a publication and cite a precise reply. Withdrawing the publication keeps the draft private |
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

At [Products](../apps/web/src/routes/products.tsx), [find the task](research/product-visits/findtool.md)
by name or browse the nine workspaces, **Writing**, **Reading**, **Community**
and **Topic guides**. With a file in hand, open
**Imports** and filter by source or format. The receiving tool reads the file
and checks access. The directory builds its menu without reading shelves, drafts
or subscriptions. [How to evaluate a visit](research/index/product-visits.md)
covers the other clients and shared products.

Use the [replacement comparisons](research/product-visits/replacement.md) to challenge
each decision. The linked owner sets the exact behavior, prerequisites and availability.
A working example gives no estimate of catalogue coverage, demand or release readiness.

### Keep and reuse personal knowledge

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Topic notes](products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook) | Resume a folder import in the same unshared notebook using the source and private transfer record. [Find saved text](knowledge/outline.md#find-text-in-saved-pages), [move a task](editor.md#move-one-step-in-a-notebook-page) or [recover a paragraph](../apps/web/src/knowledge/history-recovery.md#recover-one-paragraph) | Each batch creates up to 32 pages including folders and links. Verify earlier pages before reuse. Ambiguous links stay as text |
| [Quick capture](products/personal/knowledge.md#try-notes-before-signing-in) | Save visitor JSON before sign-in clears the draft. Import that file or [flomo HTML](../apps/web/src/knowledge/memo-import.md#bring-flomo-entries-across). [Find a tag by prefix](knowledge/objects.md#private-memos) and [retag up to 20 memos](products/personal/knowledge.md#tag-several-memos) | flomo copies use the import date and omit media. Each exact tag change saves separately. Keep visitor files private |
| [Journal](../apps/web/src/knowledge/writing.md#journal-in-notes) | Sign in at `/knowledge?view=journal` to browse local dates and [review a week](products/personal/knowledge.md#write-a-weekly-note). Open `/knowledge?view=templates` to [repeat a field report](products/personal/knowledge.md#repeat-a-field-report) with blank answers | Journal requires list and search access. Weekly notes also need read and create access. Templates opens with create access |
| [Web clipping](products/applications/connect.md#start-a-notebook-note) | In Connect, [find a phrase](../apps/browser-extension/README.md#find-text) and [compare copies](../apps/browser-extension/README.md#compare-saved-copies) at the same saved address. Copy a highlight to the right occurrence | Include its private note separately. **New notebook note** sends no text. Check the Subject and paste selected highlights in an unshared notebook |
| [Highlight review](../apps/web/src/library/continue/parallel-reading.md) | Compare account bookmarks, step through each translation and [save a pair](../apps/web/src/library/continue/parallel-reading.md#keep-an-observation). Order up to ten single or paired entries in a [reading report](library/passage-notebook.md#reading-report) for Notes | Up to 128 pairs stay local. [Move selected pairs](../apps/web/src/library/continue/parallel-reading.md#take-pairs-to-another-browser) to the same account with a private file. The private text file carries references and chosen comments. Source prose stays in Reader |
| [Read later](products/applications/connect.md#resume-an-article-offline) | In Connect, save your place at an exact word. Visit a highlight and return. [Back up one set](products/applications/connect.md#move-saved-clips) to restore its order in another browser | The unencrypted set file carries exact places, addresses and saved notes for up to 32 clips. Finish highlight drafts first. [Passage files](../apps/browser-extension/README.md#read-later) carry the part number and full address |
| [Research](../apps/web/src/knowledge/public-reading.md#research-a-claim) | Recheck up to four citations. Copy a public link to selected sources or choose **Preview report** to keep the version findings and selected observations | A passage can change under the same ID. Private writing requires access and explicit selection. A conclusion needs the full set |
| [Conversation archive](conversations.md#find-an-exchange-across-branches) | Search by phrase and local date. Guests can [compare two chats](conversations.md#compare-separate-exports) in one import. Sign in to [find a reply](products/personal/conversations.md#find-a-saved-reply) across branches | Search up to three drafts on one page. Results omit spoilers. Excerpts keep whole messages. Check earlier prompts |
| [Study cards](../apps/web/src/library/continue/study.md#choose-cards) | Choose questions across releases. Turn on the [review log](../apps/web/src/library/continue/study.md#review-log), grade due cards and practice misses from the last seven days | Practice keeps due dates. The last 256 grades stay in this browser. [Deck transfers](../apps/web/src/library/continue/study.md#transfer-cards) carry counts and schedules for the same account. Answers require source access |
| [Team knowledge](knowledge/access.md#before-the-notebook-owner-leaves) | Before leaving, give one approved manual to a direct editor. Ask them to save and reopen an update in their own notebook | Both accounts need access in this test-only pilot. Child pages, history and grants stay with the original |

When signed in to Notes, [choose a tag](products/personal/knowledge.md#find-a-thought-again)
to narrow the list while writing. [Set one draft aside](products/personal/knowledge.md#check-another-memo-while-writing)
to open another memo. Use **Switch drafts** to edit both. Save each before
leaving or reloading. If a reply goes missing, [keep a text copy](products/personal/knowledge.md#keep-a-copy-when-a-memo-wont-save)
and retry that save. For a longer piece, [send a selected passage](research/product-visits/passmemo.md)
from a saved memo into an unshared notebook draft.

To keep entries separate, bring a [Browser backup](../apps/web/src/knowledge/memo-import.md#keep-browser-notes-separate)
or [export up to 100 memos](products/personal/knowledge.md#move-selected-writing)
as Notes JSON, up to ten per file. Plain text imports as one memo per file.
To [resume an import](../apps/web/src/knowledge/memo-import.md#leave-and-resume-later),
keep the source and latest private progress file together.

In an unshared notebook you own, [copy a saved section to a child page](knowledge/objects.md#copy-a-saved-passage-to-a-child-page).
The original stays intact. Save it separately to add a link to the new page.
[Inspect backlinks to a saved revision](knowledge/references.md#check-and-repair-a-passage)
across up to 20 sources on the current page. Check each use in the private and
public versions. **Return to draft** keeps the unfinished sentence in the open editor.

In your [unshared notebook](knowledge/access.md#check-whether-a-notebook-is-shared),
[export up to eight saved pages](products/personal/knowledge.md#take-selected-notebook-pages-with-you).
Check each child. Download the ZIP or use **View Markdown** to copy each page
to its numbered path. Links between matching pages survive. Other references
become text. Import creates new pages. For recovery, keep a [native backup](knowledge/references.md#restore-authoring-files).

If Save stops responding, [download your changes](../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing)
before leaving. Reopen the same note as its owner, with no pending edits. Compare
and recover eligible plain text. The unencrypted file cannot confirm a save.

### Find, read and discuss a work

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Books](book-discovery.md) | On a Work, [keep up to three editions](../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions) across pages in one tab. Compare translator and ISBN, then check **Reading options** for one printing | A page with no matches can lead to another page. Check reading access separately for each printing |
| [Edition comparison](products/knowledge/analytics.md#compare-two-entries) | In **Chapters**, [select up to four entries per edition](../apps/web/src/features/catalogue/README.md#following-a-split-chapter). Switch between two chapters numbered 3. Compare records or check for readable text | The selection lasts for this visit. Save the active pair in a [reading plan](products/personal/collections.md#pick-up-a-story-in-your-edition). Numbers alone cannot identify a passage. Reading requires access |
| [Citations](products/knowledge/cite.md#choose-the-printing-and-passage) | Match [Zotero CSL-JSON](products/knowledge/cite.md#bring-books-back-from-zotero) or [RIS](products/knowledge/cite.md#check-a-library-ris-export) to a printing. [Combine up to 12 passages](products/knowledge/cite.md#add-passages-from-another-project) before copying [Chicago notes](products/knowledge/cite.md#paste-a-chicago-book-note) or [Pandoc citations](products/knowledge/cite.md#write-with-pandoc-and-biblatex) | An ISBN can match several printings. One byline covers the record. Keep chapter credits separately. Update pasted citations by hand |
| [Personal shelves](library/loans.md#taking-due-dates-to-a-personal-calendar) | [Look up an ISBN](library/copies.md#check-a-book-by-isbn), then [check the shelf](library/copies.md#check-a-shelf) by binding and Copy ID. Confirm [who lent the copy](library/loans.md#installed-web-journey) before recording a return | Count up to 20 pages at a time. Recheck changed copies. Leaving clears marks. Finding a lent copy leaves its loan open. Export up to 100 dates and update calendar events yourself |
| [Continue reading](../apps/web/src/books/reader/progress.md#reread-without-moving-a-saved-passage) | [Find a repeated phrase](../apps/web/src/books/reader/reading.md#find-in-chapter) and choose **Back to reading**. Try a newer release or [catch up on skipped chapters](../apps/web/src/library/continue/chapter-queue.md) without moving your saved passage | Find covers visible chapter text. Closing the search leaves you at the match. Read marks stay in this browser for each exact text |
| [Reading guides](products/personal/collections.md) | Adapt up to ten readings, including repeats. [Review guide changes](library/collections.md#select-from-another-public-collection) from the private copy and save a new list | The source must still be public. Notes follow the original occurrences. Recreated readings start blank |
| [Ranking](products/community/boards.md) | Choose **Saved boards** for a ranking in this browser or [open a file](products/community/boards.md#keep-an-editable-copy). [Compare orders](products/community/boards.md#revisit-a-ranking-after-reading-more) or [check up to 16 answer files](products/community/boards.md#compare-a-groups-answers) | Adding a book can shift every rank without reversing a pair. A skip differs from a tie. Files cannot identify voters |
| [Reading clubs](library/collections.md#a-calendar-for-selected-readings) | Clear filters on a public guide. Export up to twelve dates and remember the plan for comparison. [Save a question and progress](library/collections.md#preparing-for-one-reading) for each meeting | Anyone using this browser can see up to twelve saved readings across guides. Calendars omit questions. Update events yourself |
| [Questions](catalogue/community.md#subject-discussion-and-questions) | Open **Accepted answer** from an edition’s Questions. Compare the chosen version with the reply in its thread. Return to the same list | New places disable [acceptance](products/community/posts.md#accept-a-reply) by default. Where enabled, the author or a moderator chooses. Readers still need access |
| [Corrections](products/knowledge/wiki.md#follow-up-on-a-helpful-reply) | From a public reply, choose **Propose a Wiki correction**. Check **Edition details** and [compare both printings](research/product-visits/printingpair.md) before choosing one. Cite the reply version if relevant | Sign in to propose a supported change. Accepting an answer leaves catalogue facts alone. Wiki review and display are separate decisions |

On the built-in **Books → Discover** page, apply topics and open a saved
chapter with **Continue**.
[Back to Books](../apps/web/src/books/catalogue/README.md#discovery-and-reading)
reopens those choices in the same tab. A shared chapter link leaves out
your filters and saved place. A [mixed list in a Zone](book-discovery.md#choosing-a-printing-in-a-zone)
can return you to the same occurrence. The theme grants no source access.
Check the printing and chapter when a follow covers several editions.

In Library, [export a shelf inventory](../apps/web/src/library/shelf/README.md#download-a-shelf-inventory)
for up to 100 selected entries. Check IDs and private columns. The CSV
omits ratings and reading history. [Goodreads transfer](library/README.md#ownership-and-behavior-contracts)
is planned for later. Where enabled, [resume with the current CSV and private JSON](library/import-goodreads.md#save-and-resume)
on the same account. Reconfirm up to eight statuses per batch.

When [writing a review](../apps/web/src/threads/authoring.md#writing-a-work-review),
use **Change destination** to choose where to publish. To cite your score
from another Realm, use **Other ratings**. **Show in review** reveals even a private score.

In **Library → My ratings**, [choose up to twelve ratings and reviews](products/community/reviews.md#take-a-copy).
**Your reviews** includes unrated writing. Check for private answers and protected
reviews. A quoted score can differ from today’s answer. Download the text or
use **Select all text** and copy it yourself. Both omit replies and marked spoilers.

### Write, publish and follow

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Long-form writing](products/creation/studio.md#check-another-chapter-while-writing) | Consult a saved chapter in **Reference**. Before correcting a serial, [compare outlines](../apps/web/src/studio/release.md#compare-outlines), check translations and open the intended occurrence | A saved draft can differ from both outlines. One correction preserves the published position and title. Reordering needs whole-Book preparation |
| [Branching stories](../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection) | Replay a private playtest report after an edit. In **Choice coverage**, try the route to an unplayed choice, then **Return to original** | Reports hold up to 128 moves. Sampling can miss paths. Matching choices and endings can hide changed prose |
| [Worlds](../apps/web/src/atlas/studio.md#follow-one-subject) | Follow a Subject across sheets. [Compare reader views](../apps/web/src/atlas/studio.md#compare-reader-views) on one date and branch with and without chapter five. Check events as well as markers | A note can disclose a clue while a marker stays hidden. Reveal rules guide presentation. Keep confidential material out of the release |
| [Public notebooks](knowledge/public-notebooks.md#choose-the-reading-order) | [Find a repeated passage](knowledge/public-notebooks.md#read-and-cite-one-note). Send that published note alone or choose **Include notebook order** to share two to four publications | The wider link reveals the whole selection. After a correction, share a new order. Old links still request the earlier versions |
| [Guide sites](zones/configuration.md#rename-or-remove-a-path) | In a public or unlisted static guide, compare a grid link’s words with its destination. Repair one occurrence, save and [check as a guest](zones/configuration.md#check-a-whole-guide) | Text edits preserve the address. Check up to 16 paths per step, including aliases. Printed links and other sites need separate review |
| [Author letters](feeds.md#author-updates) | Save a place in one author’s letters. Read a later issue out of order and return to the saved opening | Only saving a place moves it. The subscription sends no email |
| [Author pages](../apps/web/src/accounts/public-profile/README.md#follow-a-book-credit-to-a-profile) | Follow a byline to a verified profile. Choose **Book credits**, open a volume and return to its credit. Compare the author’s [recommended notebook](../apps/web/src/settings/profile.md#recommend-a-public-notebook) | The directory follows direct book credits. An edition’s translator may be absent. A credit cannot establish who wrote an account’s posts |
| [Tables and boards](knowledge/research-table.md) | [Append CSV rows](knowledge/research-table.md#bring-in-a-spreadsheet) or [match corrections](knowledge/research-table.md#compare-a-revised-spreadsheet) by a unique code. [Change statuses](knowledge/research-table.md#change-several-statuses) and [trace totals](knowledge/research-table.md#reconcile-totals) | Up to 200 rows. Appending allows duplicates. Blank cells keep matched values. Zero can replace a count. [CSV](knowledge/research-table.md#send-selected-columns) omits notebook links. Keep the editable JSON |
| [Forums](research/communities/forum-replacement.md) | Filter a Realm by section and opening Subject. From a [complete empty result](realm-classification.md#start-from-an-empty-selection), start a question about that Subject. Return to the filters | Public filters require an enabled directory. [Protected filters](realm-classification.md#change-a-classification) need separate access. The form rechecks posting rights and filing choices |
| [Feeds](feeds.md#reading-queue) | [Search up to 16 subscriptions](feeds.md#search-subscribed-posts) by phrase in titles and opening posts. Find a [starred letter](feeds.md#starred-posts) by writer and title words in any order | Continue past empty pages. Unavailable writers leave gaps. This browser keeps stars and read marks separate from the saved place |

In the [Zone directory](zones.md#public-directory), choose the title for the site
or a section for its guide. Filtering by site language cannot guarantee a translation.

In Studio, choose [**From file**](../apps/web/src/studio/manuscript-workspace.md#start-from-a-file)
in **New book** or **New chapter** before writing in the body. Check both
ends of one Markdown or plain text passage for private notes.
Apply it to the draft, then save separately. The original file stays on the device.

For an [EPUB proof](../apps/web/src/studio/manuscript-contract.md#read-an-epub-proof),
[reuse a selection](../apps/web/src/studio/manuscript-contract.md#reuse-a-selection).
Changed chapters start unchecked. Custom order drops part headings and leaves
the Book intact. [Review returned edits](../apps/web/src/studio/manuscript-contract.md#review-a-returned-chapter)
against the saved chapter.

Before updating an author page, reopen the [profile draft](../apps/web/src/settings/profile.md#keep-a-private-alternative)
on the same account. The file includes saved links and up to five proposed links.
Replacing a notebook link leaves old copies of the address intact.

For an [automated digest](products/platform/automated-accounts.md#create-a-bot-identity),
sign in as a person. Check the new handle and public operator in REZICS Account.
The new account inherits no publishing rights.

### Follow the evidence across media

The same story can lead into several existing products. Start [Reading plan](products/personal/collections.md#pick-up-a-story-in-your-edition)
at `/collections?view=plan`, choose chapters in Contents or return from the episode picker.
Use a character trail to find an appearance or a pair, or choose a stopping point for a recap.
Lists remembers the chosen placements. A private copy can show a changed guide without overwriting it.

[Find a story for me](products/knowledge/analytics.md#check-a-story-without-opening-the-ending) and
[Routes and endings](catalogue/games.md#follow-a-walkthrough)
start at `/catalogue/compare?story=find` and `/catalogue/compare?story=routes`. Compare evaluates
the reader’s selected titles and cited guides. Keep each ending’s evidence together. Choose titles
for an unplaced Rank board independently of the private rule. A guide checklist never moves a game save.

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Anime and manga](../apps/web/src/features/catalogue/manga-reader/README.md#after-the-anime) | In an active session you can update, [compare episode marks](library/episode-progress.md#compare-episode-marks) with a REZICS file or pair watched entries from a Bangumi JSON page by hand. [Find the next gap](library/episode-progress.md#return-to-an-unmarked-episode) | Only directly listed episodes qualify. Use **After the anime** separately to check the cited overlap |
| [Film journal](library/consumption-diary.md#transfer-a-letterboxd-diary-row) | Sign in with History and journal permissions. Prepare several Letterboxd screenings. Confirm one at a time, choosing the cut and viewing date if known | Resume with the CSV and private progress file. Recheck drafts and inspect possible saves. Log dates cannot fill missing viewing dates. Ratings, tags and reviews stay behind |
| [Scene music](catalogue/music.md#trace-a-scene-to-an-edition) | From a scene or recording, [keep up to six credits](catalogue/music.md#keep-a-cue-sheet) in this tab. Reopen **Cue sheet** to check the cut and time of each use | Review changed credits again. A composition credit alone cannot identify a performance |
| [Record collections](research/index/recordings-and-copies.md) | Compare [two track lists](catalogue/music.md#compare-two-track-lists) by recording ID and edition order. [Find a track](catalogue/music.md#find-and-check-a-track) and check repeats against the insert | Each side holds up to 50 pages, 1,000 entries and 4 MiB. Recording length cannot establish the track time on your copy |
| [Games](catalogue/games.md) | [Shortlist two tracked releases](catalogue/games.md#plan-the-next-session) across shelf pages. Compare planned minutes with free time. In [Time played](catalogue/games.md#review-time-played), correct one play in a UTC month | Confirm device access. Filtering by platform omits plays with none recorded. Time corrections leave progress alone |
| [Software alternatives](../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file) | Keep up to four releases in one tab. Check licence sources and choose one file for your system and CPU | Non-book Search is closed by default. Platform filtering requires Advanced Search. A digest cannot establish compatibility |
| [Model reports](research/index/model-reports.md) | Compare two releases against [up to five requirements](benchmarks.md#decision-sheet). Save locally. Choose **Export decision** for a dated record with or without your note | Changed reports need fresh targets. Missing or incompatible evidence leaves gaps. No model runs here. Public release of reports remains undecided |
| [Visual novels](catalogue/games.md#choose-a-release-for-a-language-or-patch) | Compare two translation packages for one release across pages. Check the required game version and each language citation | Recheck changed claims on return. Confirm the installed build, region and translated content separately |
| [Paper trails](products/personal/knowledge.md#follow-the-evidence) | Check a DOI or versioned arXiv link externally. Paste a public note link or find a publication by Subject with Search access. Follow a reference and choose **Compare citation** | An external ID cannot select a REZICS revision. A newer result alone cannot establish a retraction |
| [Recipes](catalogue/recipes.md#shop-for-several-dishes) | [Combine exact amounts](catalogue/recipes.md#review-a-shopping-total) in one unit across up to eight dishes. Keep garnish separate. [Save a cooking step](catalogue/recipes.md#follow-the-method) in this tab | Amounts cover the whole dish. Rescaling clears affected checks. The tab recalls one step in the same version. Choose servings again |

Compare a [selected film credit](catalogue/screen.md#screen-correction-visit-and-return)
and its source with Global before proposing a correction. From a [manga volume](catalogue/book-editing.md#manga-correction-public-origin),
identify the credit yourself. Opening Global grants no editing rights.

### Choose a client

Use [Desktop](products/applications/desktop.md#return-from-windows) for a Windows
shortcut to a recurring workspace and [Browser](products/applications/browser.md)
for a saved research layout. From an unfinished note, [find saved tabs](../apps/browser/README.md#find-saved-tabs)
across layouts in this workspace. Review up to 16 distinct destinations
to open in the background. Search skips unsaved edits. To resume a live
draft, [review one layout](../browser/docs/layouts.md#review-what-to-open) and
choose **Switch to tab**.

In [Local Editor](products/applications/local-editor.md#move-a-section), move
a scene and its subheadings to a new position under the same parent.
Use [Jump history](products/applications/local-editor.md#return-to-an-earlier-place)
to return to a Source selection or Preview scene after the move. It keeps
up to 50 places in the open manuscript. Opening another file clears the list.

[Rename a character](products/applications/local-editor.md#replace-a-name-across-chapters)
across up to 1,000 selected matches. Undo a move or rename in one step.
Save to disk separately. The [Mira example](research/product-visits/replacepass.md) shows which
matches to skip.

If another editor saves first, [compare both drafts with the last save](products/applications/local-editor.md#when-another-program-changed-the-file).
Review overlaps one by one. Applying the choices changes the draft. Choose
**Save a Copy** to keep the result under a new name.

On Android builds with the offline reader, [Mobile](products/applications/mobile.md#if-a-chapter-fails-to-load)
can open an exact download after a failed read. Readers on the device share
up to eight CC0 chapters per site. [Switch downloads](products/applications/mobile.md#switch-chapters-offline)
by language and version. **Go to saved place** needs the exact chapter and
a confirmed account with a position on this device. Reconnect for reading order.

On Windows x64, [Launcher](products/applications/launcher.md) identifies one
installation and [Overlay](products/applications/overlay.md#open-the-panel) returns
to the original window of a supported game. These clients are in development.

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
