# Product entry plan

**Support nine direct workspaces.** A student can bookmark a place to write, follow a
friend's reading order or open a cited answer without visiting Home. Start at the
workspace, public result or configured topic site. Use the [product chooser](../apps/web/src/routes/products.tsx)
at `/products` to find another task.

The [product guide](products/applications/web.md) covers first visits,
[product boundaries](product-model.md) identify owners and
[evidence and alternatives](research/index/product-entries.md) explain the choices.
[Release scope](scope.md) controls availability. Development, host approval and
release are separate decisions. Example addresses have no operational effect.

## Pick a starting point

| Product and native start | First useful result | How someone returns or takes the work away |
| --- | --- | --- |
| [Notes](products/personal/knowledge.md) `/knowledge` | Write without a title or account. Keep a file before signing in and import it as a private memo | Find it by text, date, pin or tag. Review revisions, export a selection or assemble passages in a notebook |
| [Studio](products/creation/studio.md) `/studio` | Sign in and write the first chapter of a private Book | Resume writing, review a disputed save or arrange chapters for a proof without changing the Book |
| [Dialogue](products/personal/conversations.md) `/studio/conversations` | Review an export locally, remove private details and select messages | Export before signing in. Save a private draft, preview publication and cite a reply. Withdrawal keeps the draft private |
| [Research](knowledge/references.md) `/knowledge/research` | Weigh published documents or passages against a claim | Send only public sources or review a private interpretation and its notebook location before saving |
| [Compare](products/knowledge/analytics.md) `/catalogue/compare` | Find entries by title, identifier or link and compare evidence | Reopen the ordered pair, trace a difference to its source or export reviewed values |
| [Cite](products/knowledge/cite.md) `/cite` | Distinguish editions or recordings, then add the page or time used | Reorder the bibliography, reopen the downloaded project or send the sources to a citation manager as CSL-JSON |
| [Lists](products/personal/collections.md) `/collections` | Follow a reading order or start a private guide in My lists | Return to the exact occurrence, even when a work appears twice. The curator can preview changes and read the saved result |
| [Rank](products/community/boards.md) `/rank` | Build a board or reorder a private copy of a shared one | Save in this browser, exchange a board file or image, compare orders and deliberately add the result to a discussion draft |
| [Worlds](products/knowledge/atlas.md) `/atlases` | Explore a story map or create a private one | Return to an event on the right sheet, preview changes and share the released place at the intended story time |

Each workspace has a localized path on Main and can stay at an address like
`notes.example.test`. An installed shortcut reopens the chosen start. Explain
how long a local board, private draft or downloaded file survives.

## Investment order

1. **Daily writing.** Prioritize Notes and Studio. Follow the first save through an
   interruption to the next visit. Can the writer find and reuse an imported item?
2. **Work that travels.** A newcomer to Dialogue, Research, Compare or Cite should
   understand the shared branch, passage, ordered pair or source. Keep private reasoning
   and drafts with their owner.
3. **Participation and creation.** Follow a reading order in Lists, dispute a board in Rank or explore
   a point in a story in Worlds. Preserve the original while the recipient experiments.
   The person making a public change decides when to share it.

Use this order to guide design and research. Measure first actions, recovery and
return for each workspace separately.

## Choose the right owner

| Need | What the visitor gets | Where changes belong |
| --- | --- | --- |
| Do a job repeatedly | A focused workspace with the first action, recent work, help and an empty state | The existing product, including its access rules and recovery |
| Answer one question | An input, a result the recipient can reopen and a way to revise the question | The operation and evidence owner |
| Curate a topic | Named pages, navigation, language, appearance and admitted source selections | A [Zone](zones.md) with saved configuration |
| Recommend a sequence | A reusable order with a separate note for each occurrence | A [Collection](library/collections.md), optionally shown in a Zone |
| Govern participation | Membership, discussion rules and moderation | A [Realm](products/community/realms.md) |
| Identify a person, group or resource | A stable destination behind a name | The owner of the record and [Paths](paths.md) |

A new workspace needs its own task, audience and reason to return. An address grants
no ownership, subscription, editorial power or access. A separate
[application or service](product-model.md#applications-and-services) needs a purpose
such as offline work or a different operating boundary.

## Books is a Zone

Use the [Books discovery design](https://storybook.rezics.com/?path=/story/zones-books--home)
as a Zone theme. Editors can select, arrange and style shared blocks.
[Subject](products/knowledge/catalogue.md) owns identity and facts for a book,
edition or character. [Wiki](products/knowledge/wiki.md) owns corrections. Across
sites keep each name, summary, source and correction with the same entry. Preserve
the reader’s Context and return to the originating list.

Editors can build books and games sites from different pages, copy, languages,
definitions and admitted lists. Two sites using the same starter keep distinct
identities. A name, theme or guest navigation choice must never select an engine.

1. **Start with a plain guide.** Write Home and a directions page. Copy the second
   link. Audience changes cover both pages. Check the saved page as a guest before
   sharing it publicly. Withdrawal must stop the old link too.
2. **Vary the content.** With the right grants, try an edition list on one site
   and games on another. Reuse the reader, navigation and paging. A Subject visit
   must return to the same Zone, page, list, choice and occurrence. An empty list
   can still have a continuation.
3. **Try the wrong shortcut.** Point Books at the plain guide. The shortcut alone
   must never fetch a chapter, read progress or query the catalogue. A works list elsewhere
   keeps its filters. Other sections of a mixed page stay usable.
4. **Take a site away.** An unbound optional shortcut can offer its declared built-in
   destination. For conflicting, invalid, unavailable or withdrawn bindings, keep
   retries where appropriate and never widen the request to an unrelated catalogue.
   An explicit ISBN lookup still needs its own admission.

[Title, edition, identifier and chapter rules](book-discovery.md) stay with their owners.
The reader owns [reading progress](products/personal/progress.md). Zone owns the page
structure. Reuse native directories and improve shared actions for every caller.
Avoid a separate application, role, route family, store or deployment per topic.

The first release allows [static Zone pages](zones.md#public-exposure-boundary).
Search, scoped catalogue rows, mounted Collections and underlying data need separate
admission. A starter, plan, preview or working URL grants none.

## Portfolio decisions

Keep forty reasons to visit, each with one owner. Reordering a public notebook
must leave reading lists, author feeds and readers' places alone.

At [Products](../apps/web/src/routes/products.tsx), [search by task](research/product-visits/findtool.md)
or browse the nine workspaces, **Writing**, **Reading**, **Community** and **Topic guides**.
Filter **Imports** by source or format. The receiving tool reads the file and checks
access. The directory reads no shelves, drafts or subscriptions.

[Compare clients and shared products](research/index/product-visits.md) and
[challenge each decision](research/product-visits/replacement.md). The linked owner sets
behavior, prerequisites and availability. Examples cannot establish coverage, demand
or release readiness.

### Keep and reuse personal knowledge

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Topic notes](products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook) | Resume with the Markdown folder and private transfer record. Verify earlier pages before reuse. [Compare a changed file](research/product-visits/folderchanges.md) to its confirmed page in the same unshared notebook. Paste chosen lines there to keep links working | Each batch creates up to 32 pages including folders and links. Ambiguous links stay as text. If both sides changed, check page history |
| [Quick capture](products/personal/knowledge.md#try-notes-before-signing-in) | Save visitor JSON before sign-in clears the draft. Import that file or [flomo HTML](../apps/web/src/knowledge/memo-import.md#bring-flomo-entries-across). [Find a tag by prefix](knowledge/objects.md#private-memos) and [retag up to 20 memos](products/personal/knowledge.md#tag-several-memos) | flomo copies use the import date and omit media. Each exact tag change saves separately. Keep visitor files private |
| [Journal](../apps/web/src/knowledge/writing.md#journal-in-notes) | Sign in at `/knowledge?view=journal` to browse local dates and [review a week](products/personal/knowledge.md#write-a-weekly-note). Open `/knowledge?view=templates` to [repeat a field report](products/personal/knowledge.md#repeat-a-field-report) with blank answers | Journal requires list and search access. Weekly notes also need read and create access. Templates opens with create access |
| [Web clipping](products/applications/connect.md#start-a-notebook-note) | In Connect, [find a phrase](../apps/browser-extension/README.md#find-text) and [compare copies](../apps/browser-extension/README.md#compare-saved-copies) at the same saved address. Copy a highlight to the right occurrence | Include its private note separately. **New notebook note** sends no text. Check the Subject and paste selected highlights in an unshared notebook |
| [Highlight review](../apps/web/src/library/continue/parallel-reading.md) | Compare account bookmarks, step through each translation and [save a pair](../apps/web/src/library/continue/parallel-reading.md#keep-an-observation). Order up to ten single or paired entries in a [reading report](library/passage-notebook.md#reading-report) for Notes | Up to 128 pairs stay local. [Move selected pairs](../apps/web/src/library/continue/parallel-reading.md#take-pairs-to-another-browser) to the same account with a private file. The private text file carries references and chosen comments. Source prose stays in Reader |
| [Read later](products/applications/connect.md#resume-an-article-offline) | In Connect, save your place at an exact word. Visit a highlight and return. [Back up one set](products/applications/connect.md#move-saved-clips) to restore its order in another browser | The unencrypted set file carries exact places, addresses and saved notes for up to 32 clips. Finish highlight drafts first. [Passage files](../apps/browser-extension/README.md#read-later) carry the part number and full address |
| [Research](../apps/web/src/knowledge/public-reading.md#research-a-claim) | Recheck up to four citations. Copy a public link to selected sources or choose **Preview report** to keep the version findings and selected observations | A passage can change under the same ID. Private writing requires access and explicit selection. A conclusion needs the full set |
| [Conversation archive](conversations.md#find-an-exchange-across-branches) | Search by phrase and local date. Guests can [compare two chats](conversations.md#compare-separate-exports) in one import. Sign in to [find a reply](products/personal/conversations.md#find-a-saved-reply) across branches | Search up to three drafts on one page. Results omit spoilers. Excerpts keep whole messages. Check earlier prompts |
| [Study cards](../apps/web/src/library/continue/study.md#choose-cards) | Choose questions across releases. Turn on the [review log](../apps/web/src/library/continue/study.md#review-log), grade due cards and practice misses from the last seven days | Practice keeps due dates. The last 256 grades stay in this browser. [Deck transfers](../apps/web/src/library/continue/study.md#transfer-cards) carry counts and schedules for the same account. Answers require source access |
| [Team knowledge](knowledge/access.md#before-the-notebook-owner-leaves) | If another editor saves first, [choose edits to keep](research/product-visits/parallelnotes.md) in a title or existing plain paragraphs. Before leaving, give one approved manual to a direct editor to update and reopen in their own notebook | Both accounts need access in this test-only pilot. Comparison needs permission. Reconcile moved text by hand. The copy leaves child pages, history and grants behind |

Signed in to Notes, [filter by tag](products/personal/knowledge.md#find-a-thought-again) while writing.
[Pause one draft](products/personal/knowledge.md#check-another-memo-while-writing)
and **Switch drafts** to edit another. Save both before leaving or reloading.
For a lost reply, [keep the text](products/personal/knowledge.md#keep-a-copy-when-a-memo-wont-save)
and retry the same save.

For a longer piece, [start with a saved memo](research/product-visits/passmemo.md) in an
unshared notebook. [Append reviewed passages](research/product-visits/assemble.md)
before the first save. Undo removes the last addition. **Back to saved memo** opens the original.

To keep entries separate, use a [Browser backup](../apps/web/src/knowledge/memo-import.md#keep-browser-notes-separate)
or [export up to 100 memos](products/personal/knowledge.md#move-selected-writing)
as Notes JSON, up to ten per file. Plain text imports as one memo per file.
[Resume](../apps/web/src/knowledge/memo-import.md#leave-and-resume-later) with the
source and latest private progress file.

In an unshared notebook you own, [find saved text](knowledge/outline.md#find-text-in-saved-pages) or
[move a task](editor.md#move-one-step-in-a-notebook-page) or
[copy a section to a child page](knowledge/objects.md#copy-a-saved-passage-to-a-child-page).
Save the original separately to link the copy.
[Check backlinks](knowledge/references.md#check-and-repair-a-passage) from up to 20
sources per page against the private and public revisions. **Return to draft** keeps
the unfinished sentence.

In your [unshared notebook](knowledge/access.md#check-whether-a-notebook-is-shared),
[export up to eight saved pages](products/personal/knowledge.md#take-selected-notebook-pages-with-you).
Select each child. Keep the ZIP or use **View Markdown** to copy each numbered file.
Links between matching pages survive. Other references become text. Import creates
new pages. Keep a [native backup](knowledge/references.md#restore-authoring-files) for recovery.

[Recover a saved paragraph](../apps/web/src/knowledge/history-recovery.md#recover-one-paragraph)
from history. If Save stops responding, [download your changes](../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing)
before leaving. As owner, reopen the same note without pending edits to compare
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
| [Long-form writing](products/creation/studio.md#check-another-chapter-while-writing) | Consult a saved chapter in **Reference**. Before correcting a serial, [compare outlines](../apps/web/src/studio/release.md#compare-outlines), check translations and open the intended occurrence | A saved draft can differ from both outlines. A correction keeps the published position and title. Reordering needs whole-Book preparation |
| [Branching stories](../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection) | Replay a private playtest report after an edit. In **Choice coverage**, try the route to an unplayed choice, then **Return to original** | Reports hold up to 128 moves. Sampling can miss paths. Matching choices and endings can hide changed prose |
| [Worlds](../apps/web/src/atlas/studio.md#follow-one-subject) | Follow a Subject across sheets. [Compare reader views](../apps/web/src/atlas/studio.md#compare-reader-views) on one date and branch with and without chapter five. Check events as well as markers | A note can disclose a clue while a marker stays hidden. Reveal rules guide presentation. Keep confidential material out of the release |
| [Public notebooks](knowledge/public-notebooks.md#choose-the-reading-order) | [Find a repeated passage](knowledge/public-notebooks.md#read-and-cite-one-note). Send that published note alone or choose **Include notebook order** to share two to four publications | The wider link reveals the whole selection. After a correction, share a new order. Old links still request the earlier versions |
| [Guide sites](zones/configuration.md#rename-or-remove-a-path) | In a static guide, correct one grid label without changing its address. If another visit saved first, [review text by page](research/product-visits/guideconflict.md). Save and [check as a guest](zones/configuration.md#check-a-whole-guide) on public or unlisted sites | Choose a whole page across languages. Path changes need manual review. Check up to 16 paths per step including aliases. Check other sites and print separately |
| [Author letters](feeds.md#author-updates) | Save a place in one author’s letters. Read a later issue out of order and return to the saved opening | Only saving a place moves it. The subscription sends no email |
| [Author pages](../apps/web/src/accounts/public-profile/README.md#follow-a-book-credit-to-a-profile) | Follow a byline to a verified profile. Open a volume in **Book credits** and return. Feature [a public note by exact citation](research/product-visits/onepublication.md) or a [reading order](../apps/web/src/settings/profile.md#recommend-a-public-notebook) | Direct credits may omit an edition’s translator. A credit or link cannot prove authorship. Replace the link to feature a correction |
| [Tables and boards](knowledge/research-table.md) | [Map memo answers](research/product-visits/memosheet.md) from Notes JSON to a count. [Trace totals](knowledge/research-table.md#reconcile-totals) to the original rows. [Send checked rows](research/product-visits/checkedrows.md) after confirming any hidden by filters | The local file holds up to 200 rows. Reimporting a memo adds a copy. [CSV](knowledge/research-table.md#send-selected-columns) omits notebook links. Keep editable JSON |
| [Forums](research/communities/forum-replacement.md) | Filter a Realm by section and opening Subject. From a [complete empty result](realm-classification.md#start-from-an-empty-selection), start a question about that Subject. Return to the filters | Public filters require an enabled directory. [Protected filters](realm-classification.md#change-a-classification) need separate access. The form rechecks posting rights and filing choices |
| [Feeds](feeds.md#reading-queue) | [Search up to 16 subscriptions](feeds.md#search-subscribed-posts) by phrase in titles and opening posts. Find a [starred letter](feeds.md#starred-posts) by writer and title words in any order | Continue past empty pages. Unavailable writers leave gaps. This browser keeps stars and read marks separate from the saved place |

For a new log, [append CSV rows](knowledge/research-table.md#bring-in-a-spreadsheet).
For a revised log, [match corrections](knowledge/research-table.md#compare-a-revised-spreadsheet)
by unique code to avoid duplicates. A blank leaves a count alone. Zero replaces it.
Check the affected rows before [changing statuses](knowledge/research-table.md#change-several-statuses).

In the [Zone directory](zones.md#public-directory), choose a site title or open a
section directly. Site language cannot guarantee a translation.

In Studio, choose [**From file**](../apps/web/src/studio/manuscript-workspace.md#start-from-a-file)
in a blank **New book** or **New chapter**. Check both ends of the Markdown or
text passage for private notes. Apply, then save. The original stays on the device.

Before switching devices, [back up a chapter](research/product-visits/chapterrescue.md)
privately off the device. The unencrypted file carries the working title and
supported prose. Reopen the same chapter and language as its author. If the
saved revision changed, use the backup for comparison only.

For an [EPUB proof](../apps/web/src/studio/manuscript-contract.md#read-an-epub-proof),
[reuse a selection](../apps/web/src/studio/manuscript-contract.md#reuse-a-selection).
Changed chapters start unchecked. Custom order drops part headings and leaves
the Book intact. [Review returned edits](../apps/web/src/studio/manuscript-contract.md#review-a-returned-chapter)
against the saved chapter.

Before updating an author page, reopen the [profile draft](../apps/web/src/settings/profile.md#keep-a-private-alternative)
on the same account. The file includes saved links and up to five proposed links.
A single public note takes one slot and needs guest access. Replacing the link leaves
old copies of the address intact.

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

In [Local Editor](products/applications/local-editor.md#move-a-section), move a
scene and its subheadings under the same parent. [Jump history](products/applications/local-editor.md#return-to-an-earlier-place)
keeps up to 50 Source or Preview places until you open another manuscript.
[Read a linked file](research/product-visits/linkedfile.md) in **File links** to
keep your selection. Verify the folder yourself. Names and headings can repeat.

[Rename a character](products/applications/local-editor.md#replace-a-name-across-chapters)
in up to 1,000 selected matches. [Mira](research/product-visits/replacepass.md) shows
which to skip. Undo a move or rename in one step. Save separately.

If another editor saves first, [compare both drafts with the last save](products/applications/local-editor.md#when-another-program-changed-the-file).
Review each overlap. Apply to the draft, then choose **Save a Copy** for a new name.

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
