# Product entry plan

**Support nine direct workspaces.** Bookmark a task, result or site.
See [Products](../apps/web/src/routes/products.tsx) (`/products`), [first visits](products/applications/web.md), [owners](product-model.md) and [alternatives](research/index/product-entries.md).
[Release scope](scope.md) separates planned addresses, host approval and release.

## Pick a starting point

| Workspace and path | Start | Return or export |
| --- | --- | --- |
| [Notes](products/personal/knowledge.md) `/knowledge` | Start without a title or account. Keep a file for import after sign-in | Find by text, date, pin or tag. Review revisions, export or combine passages |
| [Studio](products/creation/studio.md) `/studio` | Sign in to start a private Book | Resume a chapter, review a disputed save or arrange a proof |
| [Dialogue](products/personal/conversations.md) `/studio/conversations` | Select messages locally. In **Review TXT**, [find names that survived replacement](research/product-visits/residual.md) | Guests can export. Sign in to save privately, preview publication or cite a reply. Withdrawal keeps the draft |
| [Research](knowledge/references.md) `/knowledge/research` | Check passages against a claim | Share sources or review findings and their private notebook destination |
| [Compare](products/knowledge/analytics.md) `/catalogue/compare` | Find by title, ID or link | Reopen the ordered pair, trace differences or export values |
| [Cite](products/knowledge/cite.md) `/cite` | Add pages or times to editions or recordings | Reorder, reopen a project or send CSL-JSON to a reference manager |
| [Lists](products/personal/collections.md) `/collections` | Follow an order or create a private guide in My lists | Return to an occurrence. Preview edits and inspect the saved guide |
| [Rank](products/community/boards.md) `/rank` | Build a board or reorder a copy | Save locally, exchange files or images, compare orders or draft a discussion |
| [Worlds](products/knowledge/atlas.md) `/atlases` | Explore or make a private story map | Revisit a sheet, preview edits or share a released place at its story time |

Each localized Main path can also live at a name like `notes.example.test`.
Shortcuts reopen it. Explain how long boards, drafts and downloads last.

## Investment order

1. **Daily writing.** Recover a save or reuse an import in Notes and Studio.
2. **Sharing.** Send a Dialogue branch, Research passage, Compare pair or Cite source.
   Protect private reasoning and drafts.
3. **Participation.** Follow an order in Lists, debate it in Rank or explore Worlds.
   Authors control sharing.

Measure first use, recovery and return.

## Choose the right owner

| Need | What the visitor gets | Where changes belong |
| --- | --- | --- |
| Repeat a task | First action, recent work, help and empty state | Workspace, access and recovery |
| Answer a question | A reusable result with editable inputs | Operation and evidence owner |
| Curate a topic | Pages, navigation, language, appearance and sources | A configured [Zone](zones.md) |
| Recommend an order | A note per occurrence | A [Collection](library/collections.md), optionally in a Zone |
| Govern participation | Membership, rules and moderation | A [Realm](products/community/realms.md) |
| Name a person, group or resource | Stable destination | Record owner and [Paths](paths.md) |

A workspace needs a task, audience and reason to return. Addresses grant no
ownership, subscription, editorial power or access. A separate [application or service](product-model.md#applications-and-services)
needs a purpose such as offline work.

## Books is a Zone

Use the [Books discovery design](https://storybook.rezics.com/?path=/story/zones-books--home) as a Zone theme. Editors arrange shared blocks.
[Subject](products/knowledge/catalogue.md) owns book, edition and character facts and identity. [Wiki](products/knowledge/wiki.md) owns corrections.
Keep names, summaries and sources with each entry across sites.

Books and games sites can vary pages, copy, languages, definitions and admitted
lists on one starter. Names, themes and guest navigation never select an engine.

1. **Plain guide.** Write Home and directions. Copy the second link.
   Check both as a guest after audience changes. Withdrawal stops old links.
2. **Different sites.** Try permitted editions here and games elsewhere.
   Reuse readers and navigation. Return from a Subject to the same Context,
   Zone, page, list, choice and occurrence. Even empty pages can offer Next.
3. **Wrong shortcut.** Point Books at the guide. Never fetch chapters, progress
   or catalogue there. Other lists keep working with their filters.
4. **Missing site.** Only unbound optional shortcuts may use declared fallbacks.
   Retry failed bindings where possible. Never widen search. Check ISBN access separately.

Keep [title, edition, identifier and chapter rules](book-discovery.md) with their owners, [progress](products/personal/progress.md) with readers
and structure with Zone. Share actions and directories. Avoid apps, roles,
routes, stores or deployments per topic.

The first release allows [static Zone pages](zones.md#public-exposure-boundary). Search, scoped catalogue rows, mounted
Collections and their data need separate admission.

## Portfolio decisions

Keep forty distinct jobs. Reordering a public notebook must preserve lists,
author feeds and reading positions.

In [Products](../apps/web/src/routes/products.tsx), [search by task](research/product-visits/findtool.md) or browse workspaces, **Writing**, **Reading**,
**Community** and **Topic guides**. Filter **Imports** by source or format.
Receiving tools check files and access. Products reads no shelves, drafts or subscriptions.

[Compare clients and shared products](research/index/product-visits.md). [Challenge each decision](research/product-visits/replacement.md).
Owner guides set availability. Examples cannot establish demand or release readiness.

### Keep and reuse personal knowledge

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Topic notes](products/personal/knowledge.md#bring-a-markdown-folder-into-a-notebook) | Resume with the Markdown folder and private transfer record. [Compare a changed file](research/product-visits/folderchanges.md) against its saved page. Paste there to preserve links | Same unshared notebook. Up to 32 pages per batch including folders and links. Ambiguous links stay text. Check history if both changed |
| [Quick capture](products/personal/knowledge.md#try-notes-before-signing-in) | Keep visitor JSON before sign-in clears the draft. Import it or [flomo HTML](../apps/web/src/knowledge/memo-import.md#bring-flomo-entries-across). [Find tags by prefix](knowledge/objects.md#private-memos) and [retag up to 20 memos](products/personal/knowledge.md#tag-several-memos) | flomo omits media and uses the import date. Exact tag changes save separately |
| [Journal](../apps/web/src/knowledge/writing.md#journal-in-notes) | Open `/knowledge?view=journal` for local days and [weekly review](products/personal/knowledge.md#write-a-weekly-note). At `/knowledge?view=templates`, [repeat a field report](products/personal/knowledge.md#repeat-a-field-report) with blank answers | Sign in with list and search access. Weekly notes need read and create. Templates need create |
| [Web clipping](products/applications/connect.md#start-a-notebook-note) | In Connect, [find a phrase](../apps/browser-extension/README.md#find-text) and [compare saved copies](../apps/browser-extension/README.md#compare-saved-copies). Copy the right occurrence. In **Copy highlights**, [recheck a changed note](research/product-visits/freshhighlight.md). [Collect up to 32 highlights](research/product-visits/highlightset.md) in **Reading note** | Choose URLs and notes separately. **New notebook note** sends no text. Check the Subject before pasting into an unshared notebook |
| [Highlight review](../apps/web/src/library/continue/parallel-reading.md) | Advance account bookmarks independently and [save a pair](../apps/web/src/library/continue/parallel-reading.md#keep-an-observation). In a [reading report](library/passage-notebook.md#reading-report) of up to ten singles or pairs, [restore an entry with its comment](research/product-visits/reportdraft.md) before leaving | Up to 128 local pairs. [Move pairs](../apps/web/src/library/continue/parallel-reading.md#take-pairs-to-another-browser) by private file within one account. Reports carry references and chosen comments. Prose stays in Reader |
| [Read later](products/applications/connect.md#resume-an-article-offline) | In Connect, save your place at a word, visit a highlight and return. [Back up one set](products/applications/connect.md#move-saved-clips) to restore order elsewhere | Finish drafts first. The unencrypted file keeps positions, addresses and notes for up to 32 clips. [Passage files](../apps/browser-extension/README.md#read-later) keep part number and address |
| [Research](../apps/web/src/knowledge/public-reading.md#research-a-claim) | Check up to four citations, share selected public sources and preview findings. [Resume private reasoning](research/product-visits/researchresume.md) from a file with all reasons | Writing needs access. Recheck even matching IDs. Conclusions require all sources |
| [Conversation archive](conversations.md#find-an-exchange-across-branches) | Search by phrase and local date. Guests can [compare two chats](conversations.md#compare-separate-exports) in one import. Sign in to [find a reply](products/personal/conversations.md#find-a-saved-reply) across branches | Three drafts per page. Results omit spoilers. Excerpts keep whole turns. Check prompts. Replacements match case |
| [Study cards](../apps/web/src/library/continue/study.md#choose-cards) | Choose cards across releases. [Hold a question](research/product-visits/studydefer.md) for this visit. Enable [review log](../apps/web/src/library/continue/study.md#review-log), grade due cards and practice last week’s misses | Practice preserves due dates. This browser keeps 256 grades. [Deck transfers](../apps/web/src/library/continue/study.md#transfer-cards) carry counts and schedules within one account. Answers need access |
| [Team knowledge](knowledge/access.md#before-the-notebook-owner-leaves) | After conflicting saves, [choose edits](research/product-visits/parallelnotes.md) to titles or plain paragraphs. Give an approved manual to a direct editor before leaving | Test-only pilot. Both need access. Comparison needs permission. Reconcile moves manually. Copies omit children, history and grants |

In signed-in Notes, [filter by task status](research/product-visits/checklist.md), exact [tag](products/personal/knowledge.md#find-a-thought-again), pin, phrase and dates.
[Import supported Memos checklists](research/product-visits/tasktransfer.md). Open children count even under checked parents.
Literal examples stay text. [Choose a repeated match](research/product-visits/nextmatch.md) before editing.

[Pause one draft](products/personal/knowledge.md#check-another-memo-while-writing) and **Switch drafts**. Save both before leaving or reloading.
For a lost reply, [keep the text](products/personal/knowledge.md#keep-a-copy-when-a-memo-wont-save) and retry the same save.
[Link to another saved memo](research/product-visits/memolinks.md) to follow revisions. Exports omit links.

[Browser backups](../apps/web/src/knowledge/memo-import.md#keep-browser-notes-separate) keep memos separate. [Export up to 100 memos](products/personal/knowledge.md#move-selected-writing)
as Notes JSON, ten per file. Text imports one per file.
[Resume](../apps/web/src/knowledge/memo-import.md#leave-and-resume-later) with the source and latest private progress file.

In [your unshared notebook](knowledge/access.md#check-whether-a-notebook-is-shared), [start from a memo](research/product-visits/passmemo.md) or [write first](research/product-visits/firstpassage.md).
[Append reviewed passages](research/product-visits/assemble.md) until the first save. Undo removes the last addition.
**Back to saved memo** opens the original.

[Find saved text](knowledge/outline.md#find-text-in-saved-pages), [move a task](editor.md#move-one-step-in-a-notebook-page) or [copy a section to a child page](knowledge/objects.md#copy-a-saved-passage-to-a-child-page).
For next week’s briefing, [choose prompts for a blank outline](research/product-visits/blankoutline.md).
Check headings for names. Tasks start unchecked. Link the child in a separate save.

[Cite an exact paragraph](research/product-visits/chooseblock.md) and [check backlinks](knowledge/references.md#check-and-repair-a-passage) to private or public revisions.
[Find live links](research/product-visits/liveuses.md) separately in one notebook you own, 20 sources per page.
**Return to draft** keeps edits.

[Export up to eight saved pages](products/personal/knowledge.md#take-selected-notebook-pages-with-you) from an unshared notebook. Select children individually.
Keep the ZIP or copy numbered files from **View Markdown**. Only links between
matching pages survive. Import creates pages. Keep a [native backup](knowledge/references.md#restore-authoring-files).

[Recover a paragraph](../apps/web/src/knowledge/history-recovery.md#recover-one-paragraph) from history. If Save stalls, [download changes](../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing).
The owner can recover eligible plain text on a clean note.
The unencrypted file cannot confirm a save.

### Find, read and discuss a work

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Books](book-discovery.md) | On a Work, [keep up to three editions](../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions) across pages in one tab. Compare translator, ISBN and **Reading options** | Continue past empty pages. Access varies by printing |
| [Edition comparison](products/knowledge/analytics.md#compare-two-entries) | In **Chapters**, [select up to four entries per edition](../apps/web/src/features/catalogue/README.md#following-a-split-chapter). Switch between two numbered 3 and check access | Save the active pair in a [reading plan](products/personal/collections.md#pick-up-a-story-in-your-edition) before leaving. Numbers alone cannot locate a passage |
| [Citations](products/knowledge/cite.md#choose-the-printing-and-passage) | Match [Zotero CSL-JSON](products/knowledge/cite.md#bring-books-back-from-zotero) or [RIS](products/knowledge/cite.md#check-a-library-ris-export) to a printing. [Combine up to 12 passages](products/knowledge/cite.md#add-passages-from-another-project) for [Chicago notes](products/knowledge/cite.md#paste-a-chicago-book-note) or [Pandoc citations](products/knowledge/cite.md#write-with-pandoc-and-biblatex) | An ISBN can match several printings. One byline per record. Keep chapter credits separately |
| [Personal shelves](library/loans.md#taking-due-dates-to-a-personal-calendar) | [Find an ISBN](library/copies.md#check-a-book-by-isbn) and [check binding and Copy ID](library/copies.md#check-a-shelf). [Find open loans by name](research/product-visits/counterreturn.md) across pages and [verify the lender](library/loans.md#installed-web-journey) before each return | Count up to 20 shelf pages. Recheck changes. Leaving clears marks. Export up to 100 dates. Update events yourself |
| [Continue reading](../apps/web/src/books/reader/progress.md#reread-without-moving-a-saved-passage) | [Find a repeated phrase](../apps/web/src/books/reader/reading.md#find-in-chapter) and go **Back to reading**. Try a new release or [catch up](../apps/web/src/library/continue/chapter-queue.md). [mark the chapter read](research/product-visits/readmark.md) without moving your place | Find covers visible text. Closing stays at the match. Marks belong to this browser, account and exact text |
| [Reading guides](products/personal/collections.md) | Adapt up to ten readings including repeats. [Review changes](library/collections.md#select-from-another-public-collection) and save a new guide | The source must stay public. Recreated readings lose notes tied to old occurrences |
| [Ranking](products/community/boards.md) | Choose this browser’s **Saved boards** or [open a file](products/community/boards.md#keep-an-editable-copy). [Compare orders](products/community/boards.md#revisit-a-ranking-after-reading-more) or [up to 16 answer files](products/community/boards.md#compare-a-groups-answers) | Adding a book can shift every rank without reversing a pair. Skips differ from ties. Files cannot identify voters |
| [Reading clubs](library/collections.md#a-calendar-for-selected-readings) | Clear guide filters. Export up to twelve dates. [Save progress and a question](library/collections.md#preparing-for-one-reading) or [take one meeting’s notes](research/product-visits/clubcopy.md) to another browser | This browser exposes up to twelve readings across guides. Recheck assignments. Questions are optional in files and absent from calendars. Update events yourself |
| [Questions](catalogue/community.md#subject-discussion-and-questions) | Compare an edition’s **Accepted answer** with the current reply. Return to Questions | New places disable [acceptance](products/community/posts.md#accept-a-reply) by default. Where enabled, authors or moderators choose. Readers need access |
| [Corrections](products/knowledge/wiki.md#follow-up-on-a-helpful-reply) | On a public reply, choose **Propose a Wiki correction**. [Compare both printings](research/product-visits/printingpair.md) in **Edition details** and cite the relevant reply version | Sign in to propose supported changes. Answer acceptance, Wiki review and display are separate |

In **Books → Discover**, filter by topic and **Continue** a chapter.
[Back to Books](../apps/web/src/books/catalogue/README.md#discovery-and-reading) restores same-tab choices. Shared chapter links omit filters and position.
A [mixed Zone list](book-discovery.md#choosing-a-printing-in-a-zone) can restore an occurrence. Check printing and chapter on multi-edition follows.

In Cite, [reuse checked wording](research/product-visits/repeatcite.md) per edition within one preview.
Check full and short notes separately. Update pasted citations by hand.

[Export up to 100 shelf entries](../apps/web/src/library/shelf/README.md#download-a-shelf-inventory) after checking IDs and private columns.
CSV omits ratings and history. [Goodreads transfer](library/README.md#ownership-and-behavior-contracts) is planned.
Where enabled, [resume with current CSV and private JSON](library/import-goodreads.md#save-and-resume) on the same account.
Reconfirm up to eight statuses per batch.

From Goals or Reading Insights, [review missing finish dates](research/product-visits/missingfinish.md) across years.
Enter just the year if you cannot recall the month.

When [writing a review](../apps/web/src/threads/authoring.md#writing-a-work-review), **Change destination** switches publication place.
**Other ratings** finds another Realm’s scores. **Show in review** reveals private scores too.

In **Library → My ratings**, [choose up to twelve ratings and reviews](products/community/reviews.md#take-a-copy).
**Your reviews** includes unrated work. Check private answers, protected reviews
and quoted scores before download or **Select all text**. Both omit replies and marked spoilers.

Removing a favorite deletes its note. [Review a changed note](research/product-visits/safenote.md) before confirming.

With individual approval, [find a sender’s words](research/product-visits/speakerfind.md)
in **Messages → Find in conversation → From**. Only loaded messages count.

### Write, publish and follow

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Long-form writing](products/creation/studio.md#check-another-chapter-while-writing) | Read a saved chapter in **Reference**. Before a serial correction, [compare outlines](../apps/web/src/studio/release.md#compare-outlines), check translations and open the exact occurrence | Drafts can differ from both outlines. Corrections keep published order and title. Reordering needs whole-Book preparation |
| [Branching stories](../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection) | Replay a private report after editing. Try an unplayed route in **Choice coverage**, then **Return to original** | Reports hold 128 moves. Sampling can miss paths. Matching choices and endings can hide prose edits |
| [Worlds](../apps/web/src/atlas/studio.md#follow-one-subject) | Follow a Subject across sheets. [Compare views](../apps/web/src/atlas/studio.md#compare-reader-views) with and without chapter five. [Recheck the same pair](research/product-visits/rehearse.md) after editing | Closing clears the pair. Event notes can betray hidden markers. Omit secrets |
| [Public notebooks](knowledge/public-notebooks.md#choose-the-reading-order) | [Search the reading order](research/product-visits/seriesfind.md) for a [repeated passage](knowledge/public-notebooks.md#read-and-cite-one-note). Share one note or **Include notebook order** for two to four | Missing notes leave gaps. The wider link reveals every choice. Reshare corrected versions |
| [Guide sites](zones/configuration.md#rename-or-remove-a-path) | Correct a grid label without changing its address. After conflicting edits, [review pages](research/product-visits/guideconflict.md). Save and [check public or unlisted sites as a guest](zones/configuration.md#check-a-whole-guide) | Choose whole pages across languages. Reconcile paths manually. Check 16 paths per step including aliases. Review print and other sites separately |
| [Author letters](feeds.md#author-updates) | Save an opening, read ahead and return | Only a new save moves it. Subscriptions send no email |
| [Author pages](../apps/web/src/accounts/public-profile/README.md#follow-a-book-credit-to-a-profile) | Follow a byline to a verified profile and **Book credits**. Feature [a public note by exact citation](research/product-visits/onepublication.md) or a [reading order](../apps/web/src/settings/profile.md#recommend-a-public-notebook) | Direct credits may omit translators. Links and credits cannot prove authorship. Replace links for corrections |
| [Tables and boards](knowledge/research-table.md) | [Map Notes JSON answers](research/product-visits/memosheet.md) to counts. [Trace totals](knowledge/research-table.md#reconcile-totals) to rows. [Send checked rows](research/product-visits/checkedrows.md) after confirming hidden ones | 200 local rows. Reimports add copies. [CSV](knowledge/research-table.md#send-selected-columns) omits notebook links. Keep editable JSON |
| [Forums](research/communities/forum-replacement.md) | Choose a Realm section and opening Subject. Ask when [nothing matches](realm-classification.md#start-from-an-empty-selection) or [after reading matches](research/product-visits/askhere.md). Return to the filters | Retry incomplete reads. Public filters need an enabled directory. [Protected filters](realm-classification.md#change-a-classification) need access. Recheck filing and posting |
| [Feeds](feeds.md#reading-queue) | [Search up to 16 subscriptions](feeds.md#search-subscribed-posts) by phrase. [Read the match in context](research/product-visits/queuecontext.md). Find a [starred letter](feeds.md#starred-posts) by author and unordered headline words | Phrases stop at spoilers and paragraph breaks. Continue past empty pages. Missing authors leave gaps. Stars and read marks leave your saved place alone |

[Append CSV rows](knowledge/research-table.md#bring-in-a-spreadsheet) for a new log. For revisions, [match corrections](knowledge/research-table.md#compare-a-revised-spreadsheet) by unique code.
Blanks preserve counts. Zero replaces them. Review rows before [changing statuses](knowledge/research-table.md#change-several-statuses).

The [Zone directory](zones.md#public-directory) opens a site or section. Site language cannot guarantee a translation.
With individual Geography access, [page around a map center](research/product-visits/moreplaces.md).
Device location gives one page per request.

In a blank Studio **New book** or **New chapter**, choose [**From file**](../apps/web/src/studio/manuscript-workspace.md#start-from-a-file).
Check both ends of the Markdown or text passage. Apply, then save.
The source stays local.

[Back up a chapter](research/product-visits/chapterrescue.md) privately before switching devices.
The unencrypted file restores title and supported prose for the same author, chapter and language.
A newer save allows comparison only.

For an [EPUB proof](../apps/web/src/studio/manuscript-contract.md#read-an-epub-proof), [reuse a selection](../apps/web/src/studio/manuscript-contract.md#reuse-a-selection). Changed chapters start unchecked.
Custom order omits part headings and preserves the Book. [Review returned edits](../apps/web/src/studio/manuscript-contract.md#review-a-returned-chapter)
against the saved chapter.

Reopen a [profile draft](../apps/web/src/settings/profile.md#keep-a-private-alternative) with the same account. It carries saved links and up to five proposals. A public note needs guest access and one slot. Old copies retain the earlier link.

For an [automated digest](products/platform/automated-accounts.md#create-a-bot-identity), sign in as a person. Check handle and public operator
in REZICS Account. Publishing rights stay separate.

### Follow the evidence across media

Start [Reading plan](products/personal/collections.md#pick-up-a-story-in-your-edition) at `/collections?view=plan`, Contents or the episode picker.
Follow a character to an appearance or pair, or stop for a recap. Lists remembers
placements. Check guide changes without overwriting a private copy.

[Find a story for me](products/knowledge/analytics.md#check-a-story-without-opening-the-ending) (`/catalogue/compare?story=find`) and
[Routes and endings](catalogue/games.md#follow-a-walkthrough) (`/catalogue/compare?story=routes`) use selected titles and cited guides.
Keep evidence per ending. Choose titles for Rank separately from private rules.
Guide checklists leave game saves alone.

| Direction | First useful visit | What stays separate |
| --- | --- | --- |
| [Anime and manga](../apps/web/src/features/catalogue/manga-reader/README.md#after-the-anime) | In an editable session, [save up to 25 consecutive pages as JSON](research/product-visits/episodefile.md), [compare a REZICS episode file](library/episode-progress.md#compare-episode-marks) or pair Bangumi JSON by hand. [Find the next gap](library/episode-progress.md#return-to-an-unmarked-episode) | Only listed episodes qualify. Check cited overlap in **After the anime** |
| [Film journal](library/consumption-diary.md#transfer-a-letterboxd-diary-row) | Sign in with History and journal access. Confirm each Letterboxd screening by cut and date if known. [Review remaining drafts](research/product-visits/screenexit.md) before leaving | Resume with CSV and private progress file. Recheck uncertain saves. Log dates cannot date viewings. Ratings, tags and reviews stay behind |
| [Scene music](catalogue/music.md#trace-a-scene-to-an-edition) | [Keep up to six credits](catalogue/music.md#keep-a-cue-sheet) from scenes or recordings per tab. Check cuts and times. If a cue moved, [update its page](research/product-visits/creditmove.md) | Confirm the same statement. Composition alone cannot identify a performance |
| [Record collections](research/index/recordings-and-copies.md) | Compare [two track lists](catalogue/music.md#compare-two-track-lists) by recording ID and edition order. [Check repeats](catalogue/music.md#find-and-check-a-track) against the insert | Per side, 50 pages, 1,000 entries and 4 MiB. Recording length cannot prove track time |
| [Games](catalogue/games.md) | [Shortlist two tracked releases](catalogue/games.md#plan-the-next-session) across shelf pages. Compare planned and free time. [Choose Launcher runs](research/product-visits/runreview.md) for private import. Correct a play in [Time played](catalogue/games.md#review-time-played) by UTC month | Check device access. Platform filters omit unspecified plays. Time edits leave progress alone |
| [Software alternatives](../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file) | Keep four releases per tab. Check licence, system and CPU. Choose one file. [Review it again](research/product-visits/repick.md) after changes | Non-book Search defaults off. Platform filters need Advanced Search. A digest cannot prove compatibility |
| [Model reports](research/index/model-reports.md) | Compare two releases on [up to five requirements](benchmarks.md#decision-sheet). [Copy and change B](research/product-visits/modelsheets.md) to try another. **Export decision** has an optional note | Four local sheets per account or guest. Recheck changed reports. Gaps stay unknown. No model runs here. Release undecided |
| [Visual novels](catalogue/games.md#choose-a-release-for-a-language-or-patch) | Compare two translation packages for one release. Check required version and language citations | Recheck changed claims. Verify installed build, region and translations separately |
| [Paper trails](products/personal/knowledge.md#follow-the-evidence) | Check DOI or versioned arXiv externally. Paste a public note link or search by Subject with access. Follow a reference to **Compare citation** | External IDs cannot select a revision. Newer results cannot establish retraction |
| [Recipes](catalogue/recipes.md#shop-for-several-dishes) | [Combine exact amounts](catalogue/recipes.md#review-a-shopping-total) in one unit for up to eight dishes per tab. Count garnish separately. [Save a step](catalogue/recipes.md#follow-the-method) per dish. [Resume](research/product-visits/cookreturn.md) with servings and checks | Amounts cover whole dishes. Rescaling clears affected checks. Changed recipes need fresh choices |

Compare a [selected film credit](catalogue/screen.md#screen-correction-visit-and-return) and source with Global before proposing a correction.
For a [manga volume](catalogue/book-editing.md#manga-correction-public-origin), identify the credit yourself. Global grants no editing rights.

### Choose a client

Use [Desktop](products/applications/desktop.md#return-from-windows) for Windows shortcuts. In [Browser](products/applications/browser.md), [find saved tabs](../apps/browser/README.md#find-saved-tabs) across layouts.
Review up to 16 background destinations. For unsaved work, [open its layout](../browser/docs/layouts.md#review-what-to-open)
and **Switch to tab**.

In Browser’s **Notes**, [resume a new note](research/product-visits/localdraft.md) in its original workspace
and tab. Save before leaving or reloading. [Distinguish saved links](research/product-visits/referencefolder.md) by folder or code.

In Scripts, [cancel a draft switch](research/product-visits/draftreset.md) to keep your selection. If a version is taken,
[compare release headers](research/product-visits/savetrouble.md) before retrying. Save before closing.

In Vault, [search for the Item reference](research/product-visits/finditem.md).
Check type and folder. Hosted access needs beta approval.

In [Local Editor](products/applications/local-editor.md#move-a-section), move a scene and subheadings under the same parent.
[Jump history](products/applications/local-editor.md#return-to-an-earlier-place) keeps 50 Source or Preview places per open manuscript.
[Read a linked file](research/product-visits/linkedfile.md) without losing your selection. Verify folders when names repeat.

[Rename a character](products/applications/local-editor.md#replace-a-name-across-chapters) in up to 1,000 selected matches. [Mira](research/product-visits/replacepass.md) shows which to skip.
Undo moves or renames in one step. Save separately.

After a conflicting save, [compare both drafts with the last save](products/applications/local-editor.md#when-another-program-changed-the-file). **Go to Source**, then
[resume the comparison](research/product-visits/reviewreturn.md) if the draft, last save and disk are unchanged.
Apply to the draft. Use **Save a Copy** for a new name.

On Android builds with offline reading, [Mobile](products/applications/mobile.md#if-a-chapter-fails-to-load) can reopen an exact download
after a failed read. Readers share up to eight CC0 chapters per site.
[Switch downloads](products/applications/mobile.md#switch-chapters-offline) by language and version. **Go to saved place** needs a confirmed
account and local position for that chapter. Reconnect for reading order.

[Check the copy before removal](research/product-visits/keepdownload.md). Android removes all local positions in that copy.
Desktop libraries depend on site and account. Online progress survives.

Windows x64 clients in development include [Launcher](products/applications/launcher.md) for one installation
and [Overlay](products/applications/overlay.md#open-the-panel) to return to a supported game. If the focused Atlas revision changes,
[choose the map again](research/product-visits/changedatlas.md). If Launcher [cannot open a guide](research/product-visits/guiderecovery.md), try **Active game**.
Sign in through the browser.

## Roll out addresses separately

1. **Native links.** Try bookmarks and messages in a fresh session, language and account.
   Keep authorized destinations through [sign-in](accounts/sessions.md). Omit cursors, drafts, layout history
   and private notes from shared links.
2. **Addresses.** Localized roots keep pages on approved first-party sites.
   Shortcuts redirect to Main. Topic addresses select a public Zone by ID and
   recheck Home. See the [Web contract](../apps/web/docs/public-pages.md).
3. **Readiness.** Provide navigation, help and recovery. Check origins, sign-in
   callbacks, sign-out, uploads, language, installation, return, previews and withdrawal.
   Never copy sessions or drafts between hosts. Keep one [canonical URL](seo.md) per language per
   public reading. Reserve [Handbook](../apps/handbook/README.md) addresses.
4. **Removal.** Preserve ordinary links without aliases. Plan redirects before moves.
   Never send failed Zones to unrelated search. [Operators](../tools/release/README.md) own provisioning, certificates,
   registration, release and rollback.

Host labels grant no identity or access. User domains, wildcards and general
hosting need separate decisions.

## Decide from observed visits

Compare Home, a task link and a short address in turn. Group new and repeat visits
by language, device and channel. Count public citations without sign-in.

| Decision | Measure | Stop or revise when |
| --- | --- | --- |
| Easier entry? | First success per eligible visit, elapsed time, wrong destinations | Faster clicks hide sign-in failures, lost work or wrong records |
| Worth returning? | Share completing another task among people observed seven days after success | A shortcut works as well or return needs a detour |
| Useful to recipients? | Exact occurrences reached, compared or continued per admitted visit | Only a title opens, evidence is missing or choices need rebuilding |
| Memorable name? | Return rate and unaided recall for the same audience and task | No gain, confusion or more support work |
| Maintainable? | Time to correct or withdraw across placements | New topics need forks or leave stale copies or unstaffed moderation |

Set thresholds and windows first. Try seven days for frequent tasks, a chapter
cycle for serials or recipient success for occasional tools. Report denominators,
uncertainty and failures. Exclude private bodies, queries, source URLs and clipboard
data. Use opt-in research for gaps. Stop on unintended disclosure, silent loss
or wider access. Assume no adoption, retention or ranking gain.
