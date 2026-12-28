# Product entry plan

**Support nine direct workspaces.** Bookmark where you write, follow a reading
order or open a cited answer without visiting Home. Start at the workspace,
public result or configured topic site. Find another task at
[Products](../apps/web/src/routes/products.tsx) (`/products`).

See the [first visit](products/applications/web.md), [record owners](product-model.md)
and [alternatives](research/index/product-entries.md). [Release scope](scope.md)
separates development, host approval and release. Example addresses are illustrative.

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

Each workspace has a localized Main path and can stay at a name like
`notes.example.test`. An installed shortcut reopens that start.
Explain the lifetime of local boards, private drafts and downloaded files.

## Investment order

1. **Daily writing.** In Notes and Studio, follow a save through interruption and
   return. Can the writer find and reuse an import?
2. **Work that travels.** In Dialogue, Research, Compare and Cite, let newcomers
   understand a shared branch, passage, pair or source. Protect reasoning and drafts.
3. **Participation and creation.** Follow an order in Lists, dispute it in Rank or
   explore Worlds. Preserve the original. The author decides when to share changes.

Prioritize design and research in that order. Measure first actions, recovery and
return separately for each workspace.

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
| [Topic notes](products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook) | Resume with the Markdown folder and private transfer record. Verify earlier pages. [Compare a changed file](research/product-visits/folderchanges.md) with its confirmed page in the same unshared notebook. Paste there to preserve links | Up to 32 pages per batch including folders and links. Ambiguous links stay text. If both sides changed, check history |
| [Quick capture](products/personal/knowledge.md#try-notes-before-signing-in) | Save private visitor JSON before sign-in clears the draft. Import it or [flomo HTML](../apps/web/src/knowledge/memo-import.md#bring-flomo-entries-across). [Find tags by prefix](knowledge/objects.md#private-memos) and [retag up to 20 memos](products/personal/knowledge.md#tag-several-memos) | flomo copies omit media and use the import date. Each exact tag change saves separately |
| [Journal](../apps/web/src/knowledge/writing.md#journal-in-notes) | Sign in at `/knowledge?view=journal` for local dates and [weekly review](products/personal/knowledge.md#write-a-weekly-note). At `/knowledge?view=templates`, [repeat a field report](products/personal/knowledge.md#repeat-a-field-report) with blank answers | Journal needs list and search access. Weekly notes add read and create permissions. Opening Templates needs create access |
| [Web clipping](products/applications/connect.md#start-a-notebook-note) | In Connect, [find a phrase](../apps/browser-extension/README.md#find-text), [compare saved copies](../apps/browser-extension/README.md#compare-saved-copies) at one address and copy a highlight to the right occurrence. [Collect up to 32 highlights](research/product-visits/highlightset.md) across sources in **Reading note** | Choose full URLs and private notes separately. **New notebook note** sends no text. Check the Subject and paste into an unshared notebook |
| [Highlight review](../apps/web/src/library/continue/parallel-reading.md) | Compare account bookmarks, advance each translation and [save a pair](../apps/web/src/library/continue/parallel-reading.md#keep-an-observation). Order up to ten single or paired entries in a [reading report](library/passage-notebook.md#reading-report) | Keep up to 128 pairs locally. [Move selected pairs](../apps/web/src/library/continue/parallel-reading.md#take-pairs-to-another-browser) by private file to the same account. Report text includes references and chosen comments. Prose stays in Reader |
| [Read later](products/applications/connect.md#resume-an-article-offline) | In Connect, save your place at a word, visit a highlight and return. [Back up one set](products/applications/connect.md#move-saved-clips) to restore its order in another browser | Finish highlight drafts first. The unencrypted file keeps positions, addresses and notes for up to 32 clips. [Passage files](../apps/browser-extension/README.md#read-later) keep part number and full address |
| [Research](../apps/web/src/knowledge/public-reading.md#research-a-claim) | Recheck up to four citations. Share selected public sources. **Preview report** keeps version findings and chosen observations. [Resume private reasoning](research/product-visits/researchresume.md) from a file containing all reasons | Writing needs access. Select observations explicitly. Reassess each passage even if its ID matches. A report conclusion needs the full set |
| [Conversation archive](conversations.md#find-an-exchange-across-branches) | Search by phrase and local date. Guests can [compare two chats](conversations.md#compare-separate-exports) from one import. Sign in to [find a reply](products/personal/conversations.md#find-a-saved-reply) across branches | Search up to three drafts per page. Results omit spoilers. Excerpts keep whole messages. Check earlier prompts |
| [Study cards](../apps/web/src/library/continue/study.md#choose-cards) | Choose questions across releases. [Hold a question](research/product-visits/studydefer.md) for this visit without grading it. Enable the [review log](../apps/web/src/library/continue/study.md#review-log), grade due cards and practice misses from the last seven days | Practice keeps due dates. This browser keeps the last 256 grades. [Deck transfers](../apps/web/src/library/continue/study.md#transfer-cards) carry counts and schedules for the same account. Answers need source access |
| [Team knowledge](knowledge/access.md#before-the-notebook-owner-leaves) | If another editor saves first, [choose edits](research/product-visits/parallelnotes.md) to titles or existing plain paragraphs. Before leaving, give one approved manual to a direct editor to update and reopen in their notebook | Both accounts need access in this test-only pilot. Comparison needs permission. Reconcile moves by hand. Copies omit child pages, history and grants |

In signed-in Notes, [filter by task status](research/product-visits/checklist.md), exact
[tag](products/personal/knowledge.md#find-a-thought-again), pin, phrase and dates.
Unchecked children count under checked parents. Literal Markdown stays text.

[Pause one draft](products/personal/knowledge.md#check-another-memo-while-writing).
**Switch drafts**. Save both before leaving or reloading. For a lost reply,
[keep the text](products/personal/knowledge.md#keep-a-copy-when-a-memo-wont-save)
and retry that save.

[Link to another saved memo](research/product-visits/memolinks.md) for its
latest version. Exports omit these links.

[Browser backups](../apps/web/src/knowledge/memo-import.md#keep-browser-notes-separate)
keep memos separate. [Export up to 100 memos](products/personal/knowledge.md#move-selected-writing)
as Notes JSON, up to ten each. Text imports one memo per file.
[Resume](../apps/web/src/knowledge/memo-import.md#leave-and-resume-later) with the
source and latest private progress file.

In [your unshared notebook](knowledge/access.md#check-whether-a-notebook-is-shared),
[start from a memo](research/product-visits/passmemo.md).
[Append reviewed passages](research/product-visits/assemble.md) before the first save.
Undo removes the last addition. **Back to saved memo** opens the original.

In that notebook, [find saved text](knowledge/outline.md#find-text-in-saved-pages),
[move a task](editor.md#move-one-step-in-a-notebook-page) or
[copy a section to a child page](knowledge/objects.md#copy-a-saved-passage-to-a-child-page).
Save the original separately to link the copy. [Check backlinks](knowledge/references.md#check-and-repair-a-passage)
from up to 20 sources per page against private and public revisions. **Return to draft**
keeps unfinished text.

[Export up to eight saved pages](products/personal/knowledge.md#take-selected-notebook-pages-with-you)
from your unshared notebook. Select children individually. Keep the ZIP or copy numbered
files with **View Markdown**. Only links between matching pages survive as links.
Import creates new pages. Keep a [native backup](knowledge/references.md#restore-authoring-files).

[Recover a paragraph](../apps/web/src/knowledge/history-recovery.md#recover-one-paragraph)
from history. If Save stalls, [download changes](../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing).
As owner, reopen that note without pending edits to recover eligible plain text.
The unencrypted file cannot confirm a save.

### Find, read and discuss a work

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Books](book-discovery.md) | On a Work, [keep up to three editions](../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions) across pages in one tab. Compare translator and ISBN. Check **Reading options** per printing | Continue past empty pages. Check each printing’s access separately |
| [Edition comparison](products/knowledge/analytics.md#compare-two-entries) | In **Chapters**, [select up to four entries per edition](../apps/web/src/features/catalogue/README.md#following-a-split-chapter). Switch between two chapters numbered 3. Check records and reading access | The selection lasts one visit. Save the active pair in a [reading plan](products/personal/collections.md#pick-up-a-story-in-your-edition). Numbers alone cannot locate a passage |
| [Citations](products/knowledge/cite.md#choose-the-printing-and-passage) | Match [Zotero CSL-JSON](products/knowledge/cite.md#bring-books-back-from-zotero) or [RIS](products/knowledge/cite.md#check-a-library-ris-export) to a printing. [Combine up to 12 passages](products/knowledge/cite.md#add-passages-from-another-project) before copying [Chicago notes](products/knowledge/cite.md#paste-a-chicago-book-note) or [Pandoc citations](products/knowledge/cite.md#write-with-pandoc-and-biblatex) | An ISBN can match several printings. One byline covers the record. Keep chapter credits separately. Update pasted citations by hand |
| [Personal shelves](library/loans.md#taking-due-dates-to-a-personal-calendar) | [Find an ISBN](library/copies.md#check-a-book-by-isbn), [check binding and Copy ID](library/copies.md#check-a-shelf), then [verify the lender](library/loans.md#installed-web-journey) before recording a return | Count up to 20 pages at a time. Recheck changed copies. Leaving clears marks. A found copy can still be on loan. Export up to 100 dates and update events yourself |
| [Continue reading](../apps/web/src/books/reader/progress.md#reread-without-moving-a-saved-passage) | [Find a repeated phrase](../apps/web/src/books/reader/reading.md#find-in-chapter) and choose **Back to reading**. Try a newer release or [catch up](../apps/web/src/library/continue/chapter-queue.md). At the ending, [mark the chapter read](research/product-visits/readmark.md) without moving your saved position | Find covers visible text. Closing leaves you at the match. This browser keeps marks per account and exact text |
| [Reading guides](products/personal/collections.md) | Adapt up to ten readings including repeats. [Review changes](library/collections.md#select-from-another-public-collection) from your private copy and save a new guide | The source must stay public. Notes follow original occurrences. Recreated readings start blank |
| [Ranking](products/community/boards.md) | Choose **Saved boards** in this browser or [open a file](products/community/boards.md#keep-an-editable-copy). [Compare orders](products/community/boards.md#revisit-a-ranking-after-reading-more) or [up to 16 answer files](products/community/boards.md#compare-a-groups-answers) | One new book can shift every rank without reversing a pair. Skips differ from ties. Files cannot identify voters |
| [Reading clubs](library/collections.md#a-calendar-for-selected-readings) | Clear public guide filters. Export up to twelve dates and remember the plan for comparison. [Save progress and a question](library/collections.md#preparing-for-one-reading) per meeting | Anyone using this browser can see up to twelve readings across guides. Calendars omit questions. Update events yourself |
| [Questions](catalogue/community.md#subject-discussion-and-questions) | In an edition’s Questions, compare the **Accepted answer** version with the reply in its thread. Return to the list | New places disable [acceptance](products/community/posts.md#accept-a-reply) by default. Where enabled, the author or a moderator chooses. Readers need access |
| [Corrections](products/knowledge/wiki.md#follow-up-on-a-helpful-reply) | Choose **Propose a Wiki correction** on a public reply. In **Edition details**, [compare both printings](research/product-visits/printingpair.md) before choosing. Cite the reply version if relevant | Sign in to propose supported changes. Answer acceptance leaves facts alone. Wiki review and display are separate |

In **Books → Discover**, filter by topic and **Continue** a saved chapter.
[Back to Books](../apps/web/src/books/catalogue/README.md#discovery-and-reading)
restores same-tab choices. Shared chapter links omit filters and position.
A [mixed Zone list](book-discovery.md#choosing-a-printing-in-a-zone) can restore
an occurrence. Themes grant no access. Check printing and chapter on multi-edition follows.

[Export up to 100 shelf entries](../apps/web/src/library/shelf/README.md#download-a-shelf-inventory).
Check IDs and private columns. CSV omits ratings and reading history.
[Goodreads transfer](library/README.md#ownership-and-behavior-contracts) is planned.
Where enabled, [resume with current CSV and private JSON](library/import-goodreads.md#save-and-resume)
on the same account. Reconfirm up to eight statuses per batch.

When [writing a review](../apps/web/src/threads/authoring.md#writing-a-work-review),
choose **Change destination** to publish elsewhere. **Other ratings** finds scores
from another Realm. **Show in review** reveals even private scores.

In **Library → My ratings**, [choose up to twelve ratings and reviews](products/community/reviews.md#take-a-copy).
**Your reviews** includes unrated work. Check private answers, protected reviews
and older quoted scores. Download or copy with **Select all text**. Both omit replies
and marked spoilers.

### Write, publish and follow

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Long-form writing](products/creation/studio.md#check-another-chapter-while-writing) | Consult a saved chapter in **Reference**. Before a serial correction, [compare outlines](../apps/web/src/studio/release.md#compare-outlines), check translations and open the exact occurrence | A saved draft can differ from both outlines. Corrections keep published order and title. Reordering needs whole-Book preparation |
| [Branching stories](../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection) | Replay a private playtest report after editing. In **Choice coverage**, try an unplayed route, then **Return to original** | Reports hold up to 128 moves. Sampling can miss paths. Identical choices and endings can mask prose edits |
| [Worlds](../apps/web/src/atlas/studio.md#follow-one-subject) | Follow a Subject across sheets. [Compare views](../apps/web/src/atlas/studio.md#compare-reader-views) with and without chapter five on one date and branch | Check events too. Notes can disclose a hidden marker’s clue. Reveal rules affect display. Omit secrets from releases |
| [Public notebooks](knowledge/public-notebooks.md#choose-the-reading-order) | [Find a repeated passage](knowledge/public-notebooks.md#read-and-cite-one-note). Send one published note or **Include notebook order** for two to four | The wider link reveals every selection. Share a new order after corrections. Old links request old versions |
| [Guide sites](zones/configuration.md#rename-or-remove-a-path) | Correct a static guide’s grid label at the same address. After a conflicting save, [review pages](research/product-visits/guideconflict.md). Save and [check public or unlisted sites as a guest](zones/configuration.md#check-a-whole-guide) | Choose whole pages across languages. Review path changes by hand. Check up to 16 paths per step including aliases. Review print and other sites separately |
| [Author letters](feeds.md#author-updates) | Save a place in one author’s letters. Read ahead and return to the saved opening | Only a new save moves it. Subscriptions send no email |
| [Author pages](../apps/web/src/accounts/public-profile/README.md#follow-a-book-credit-to-a-profile) | Follow a byline to a verified profile. Open a **Book credits** volume and return. Feature [a public note by exact citation](research/product-visits/onepublication.md) or a [reading order](../apps/web/src/settings/profile.md#recommend-a-public-notebook) | Direct credits may omit edition translators. Credits and links cannot prove authorship. Replace links for corrections |
| [Tables and boards](knowledge/research-table.md) | [Map Notes JSON answers](research/product-visits/memosheet.md) to counts. [Trace totals](knowledge/research-table.md#reconcile-totals) to rows. [Send checked rows](research/product-visits/checkedrows.md) after confirming hidden ones | Up to 200 local rows. Reimports add copies. [CSV](knowledge/research-table.md#send-selected-columns) omits notebook links. Keep editable JSON |
| [Forums](research/communities/forum-replacement.md) | Filter by Realm section and opening Subject. From a [complete empty result](realm-classification.md#start-from-an-empty-selection), ask about it and return to those filters | Public filters need an enabled directory. [Protected filters](realm-classification.md#change-a-classification) need access. The form rechecks posting rights and filing |
| [Feeds](feeds.md#reading-queue) | [Search up to 16 subscriptions](feeds.md#search-subscribed-posts) by phrase in titles and openings. Find a [starred letter](feeds.md#starred-posts) by author and unordered title words | Continue past empty pages. Missing writers leave gaps. Browser stars and read marks leave the saved place alone |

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
| [Anime and manga](../apps/web/src/features/catalogue/manga-reader/README.md#after-the-anime) | In an editable active session, [compare a REZICS episode file](library/episode-progress.md#compare-episode-marks) or manually pair watched episodes from a Bangumi JSON page. [Find the next gap](library/episode-progress.md#return-to-an-unmarked-episode) | Only directly listed episodes qualify. Check cited overlap separately in **After the anime** |
| [Film journal](library/consumption-diary.md#transfer-a-letterboxd-diary-row) | With History and journal access, sign in and prepare Letterboxd screenings. Confirm one screening at a time with cut and viewing date if known | Resume with CSV and private progress file. Recheck drafts and possible saves. Log dates cannot supply viewing dates. Ratings, tags and reviews stay behind |
| [Scene music](catalogue/music.md#trace-a-scene-to-an-edition) | [Keep up to six credits](catalogue/music.md#keep-a-cue-sheet) from scenes or recordings in this tab. Reopen **Cue sheet** to check cuts and times | Recheck changed credits. A composition credit alone cannot identify a performance |
| [Record collections](research/index/recordings-and-copies.md) | Compare [two track lists](catalogue/music.md#compare-two-track-lists) by recording ID and edition order. [Check repeats](catalogue/music.md#find-and-check-a-track) against the insert | Per side, 50 pages, 1,000 entries and 4 MiB maximum. Recording length cannot prove track time on your copy |
| [Games](catalogue/games.md) | [Shortlist two tracked releases](catalogue/games.md#plan-the-next-session) across shelf pages. Compare planned minutes with free time. Correct one play in [Time played](catalogue/games.md#review-time-played) by UTC month | Check device access. Platform filters omit unspecified plays. Time edits leave progress alone |
| [Software alternatives](../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file) | Keep up to four releases in one tab. Check licence sources and choose one file for your system and CPU | Non-book Search is closed by default. Platform filtering requires Advanced Search. A digest cannot establish compatibility |
| [Model reports](research/index/model-reports.md) | Check two releases against [up to five requirements](benchmarks.md#decision-sheet). Save locally or **Export decision** for a dated copy with optional note | Changed reports need fresh targets. Missing or incompatible evidence leaves gaps. No model runs here. Public release remains undecided |
| [Visual novels](catalogue/games.md#choose-a-release-for-a-language-or-patch) | Compare two translation packages across pages for one release. Check required game version and language citations | Recheck changed claims. Verify installed build, region and translations separately |
| [Paper trails](products/personal/knowledge.md#follow-the-evidence) | Check DOI or versioned arXiv links externally. Paste a public note link or find a publication by Subject with Search access. Follow a reference to **Compare citation** | External IDs cannot select a REZICS revision. Newer results alone cannot establish retraction |
| [Recipes](catalogue/recipes.md#shop-for-several-dishes) | [Combine exact amounts](catalogue/recipes.md#review-a-shopping-total) in one unit for up to eight dishes. Keep garnish separate. [Save a cooking step](catalogue/recipes.md#follow-the-method) in this tab | Amounts cover the whole dish. Rescaling clears affected checks. The tab recalls one step in the same version. Choose servings again |

Compare a [selected film credit](catalogue/screen.md#screen-correction-visit-and-return)
and its source with Global before proposing a correction. From a [manga volume](catalogue/book-editing.md#manga-correction-public-origin),
identify the credit yourself. Opening Global grants no editing rights.

### Choose a client

Use [Desktop](products/applications/desktop.md#return-from-windows) for a Windows
workspace shortcut. In [Browser](products/applications/browser.md), [find saved tabs](../apps/browser/README.md#find-saved-tabs)
across workspace layouts. Review up to 16 distinct background destinations.
Search skips unsaved edits. For a live draft, [open its layout](../browser/docs/layouts.md#review-what-to-open)
and **Switch to tab**.

In a Browser note, [distinguish links](research/product-visits/referencefolder.md)
by workspace folder or short code. Save references to current destinations.
In Scripts, [cancel a draft switch](research/product-visits/draftreset.md) to retain
your selection. Save before closing the tab.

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

Windows x64 clients in development include [Launcher](products/applications/launcher.md)
for one installation and [Overlay](products/applications/overlay.md#open-the-panel)
to return to a supported game’s original window. If Launcher [cannot open a guide](research/product-visits/guiderecovery.md),
choose a current link under **Active game**. Resolve sign-in in the browser.

## Roll out addresses separately

1. **Start with native links.** Try a bookmark or message in a fresh session, another
   language and a second account. Preserve the authorized destination through
   [sign-in](accounts/sessions.md). Durable shared links omit transient cursors, drafts,
   local layout history and private notes.
2. **Choose the address behavior.** On an approved first-party site, a localized root
   opens the product and keeps its pages there. Only shortcuts redirect to Main.
   They host no workspace. A topic address selects a public Zone by ID and rechecks
   its Home. [Web contract](../apps/web/docs/public-pages.md).
3. **Qualify the complete visit.** Provide local navigation, recovery and help. Confirm
   exact origins, sign-in callbacks, sign-out, uploads, language, installation,
   cross-product return, link previews and withdrawal. Never copy a visitor’s session
   or draft to a sibling host. Keep one [canonical URL](seo.md) per language for the
   same public reading. [Handbook](../apps/handbook/README.md) addresses stay reserved.
4. **Make removal cheap.** Ordinary links must survive alias removal. Plan redirects for
   issued links before moving canonical pages. Never substitute an unrelated search
   for a failed or retired Zone. [Operators](../tools/release/README.md) own provisioning,
   certificates, host registration, release and rollback.

A host label cannot identify an account, Realm, Zone, publication or product.
An allowlisted entrance selects a destination that checks current access. User-owned
domains, wildcard allocation and general hosting need separate operating decisions.

## Decide from observed visits

Compare similar cohorts, changing one variable at a time. Try Home versus a direct
link to the task, then the direct link versus a short address. Separate new and
returning visitors, languages, devices and acquisition channels. Count public citation
visits without requiring an account.

| Decision | Count and denominator | Stop or revise when |
| --- | --- | --- |
| Is entry easier? | First successful task per eligible arrival, plus time to that result and wrong destinations | Faster clicks hide more failed sign-ins, lost work or wrong records |
| Does the workspace earn a return? | People completing another meaningful action within seven days per first completer with seven days of observation | A shortcut works as well as another home, or return requires unrelated navigation |
| Is the shared object useful? | Recipients reaching the intended occurrence, comparing or continuing per admitted shared visit | People only see a title, cannot verify a claim or must recreate the sender's choices |
| Does a name help? | Successful revisits and unaided address recall with the same destination and audience | The name adds no value beyond the route, confuses the audience or increases support work |
| Can the site be maintained? | Time to correct a representative error and remove a withdrawn item across current placements | A new topic requires a fork, stale copies or an unstaffed moderation queue |

Set a useful threshold and observation window before each trial. Report denominators,
uncertainty and failures alongside successes. Try seven days for frequent tasks, one
chapter cycle for serials and recipient success for occasional tools. Exclude private
bodies, search terms, source URLs and clipboard data. Use opt-in research for gaps.
Stop on unintended disclosure, silent loss or wider access.
Assume no adoption, retention or search ranking gain.
