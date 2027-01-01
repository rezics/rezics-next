# Read across chapters and change presentation

[Hosted Book reader](README.md)

Keep the publication, exact chapter and chosen language stable as the reader
changes layout. Verify scroll and focus separately. A [private checkpoint](progress.md)
and the in-memory return to Contents serve different purposes.

## Presentation

A chapter or a published opening is a reading destination. The [shell](../../shell/README.md) keeps its session
and appearance providers but omits its header, search, sidebar, drawer, phone tabs and their clearance.
The chooser, Contents and the work remain browsing destinations. Android's hosted WebView uses this same
boundary. Its packaged offline reader already mounts the reading surface directly.

A chapter opens with its centered heading and the first passage. It fills the canvas, including a
Storybook preview or narrow phone. Keep the article in the shared multilingual renderer with its
measured prose, wide blocks, sections, references and authored anchors. The optional bottom line shows the
current chapter and its percentage or page number. Tap or click the middle of the text or press Tab to
reach the controls. Turning a page or scrolling the text hides them. Links, selections, media and open
panels keep their own gestures and key bindings.

A live saved-list visit returns to Library. **Back to work** retains the admitted
public return, including its window and row. Otherwise the arrow leads back to the publication chooser when
available. A saved link with only a Subject ID leads to that work's overview, where the Subject route checks
access. For a guest coming from the [public opening](contents.md#book-opening) in this tab, the arrow
returns to **Book opening** on the same release when no other origin applies. Other visits return to Books.

The top bar has a return link, book and chapter titles and controls for **Bookmarks**, **Aa** and **Tools**.
The book title opens its Subject overview independently of the return link. The chapter title and the
current chapter heading open its Chapter overview. **View chapter comments** in **Tools** opens the
same Chapter’s discussion. When both titles cannot fit, move book details to **Tools** first. Keep a
shortened chapter title clickable and include chapter details in the menu if that title also overflows.

[Resolve the Chapter](chapter-record.ts) only on activation. Validate the exact released text and the
accepted reading against the live placement, keeping that placement for the return to Contents.
Printed numbers help seek candidates. Titles and numbers alone never establish a match. If the return
or printed position misses, [look up the exact occurrence](../../../../../services/kernel/src/semantic/chapter-discovery.md)
in its holder, release and language. Follow up to 128 fresh cursors per activation while visible and
online. Stop checking to stay here. A future activation can resume at the last cursor. The title and
discussion actions share that position on retry. Only an exhausted search proves absence. Explain it in
place and keep the current passage open.
In both reading modes the only **Contents** button sits by the chapter slider. The other footer
controls step between chapters in scrolling mode and turn pages in paged mode.

**Contents** opens a [full-height drawer](reading-contents.tsx) over the article. Expand the path
to the active chapter and center its highlighted occurrence. **Locate current chapter** restores
that view after browsing or a search. Reading a title opens the exact chapter. Choosing the current
one closes the drawer and leaves the passage in place. Keep canonical links for modified activation.
If a volume also has text, give it separate expand and read actions.

The [tree](reading-tree.ts) flattens the expanded branches into one scroll area. Measure wrapped
titles and render only the viewport plus nearby rows. Seek each ancestor and the active chapter
by occurrence in the selected release. Load earlier and later windows at the edges, preserving the
visible occurrence when rows are prepended. [Title search](../../../../../packages/reader/src/title-search.ts)
uses an index when available and walks sibling metadata otherwise. Both directions automatically
cross empty batches and offer an explicit step at the edge of existing results. Keep partial results through an interruption. **Retry** resumes at the failed window.
Search again after a visit expires. The standalone
[contents visit](contents.md) keeps its own return position and cursor history.

**Tools** has a single menu. Find, language, progress, downloads and publication details use secondary
views when available. Marking the chapter, opening its source or discussion, sharing and reporting
stay directly accessible. A guest can sign in and return to this chapter.

**Bookmarks** groups the saved position, named passages and quotation sync settings. Show one list
and let the reader filter it by account or device when both are available. **Add current position**
previews the passage and lets the reader choose its destination. Keep the saved title, resume action,
Library link, clear action and save receipt in this panel.
One work holds one server checkpoint. Show the admitted version and language with the saved chapter, even
when a newer publication repeats its title. Capture the passage before asking about replacement. Ask when the
catalogue or publication changes, the same occurrence resolves to another body, the saved place is withheld,
a chapter-only save would lose a passage, or a [reread](progress.md#reread-without-moving-a-saved-passage)
would replace a passage. Render no withheld metadata. Cancel leaves the saved place intact.
Confirmation uses the original selection and observed revision, including the revision of an empty position
after a clear. A delayed save based on an older empty position conflicts. Repeating a committed command
returns its receipt and the reader checks the current position independently. Keep the explicit device choice separate and
ordinary saves in the same publication immediate.
Keep a chapter-only confirmation explicit when there was no visible passage to save. A failed checkpoint read has
one alert-marked Retry action with the explanation as its accessible description. Keep uncertain or conflicting
writes visible with the original request and last observation. Announce a confirmed save or clear once.
Show Library progress only for an available action or recovery. Starting a session is explicit.

Bookmarks, display settings and Tools open below the bar. Only the panel scrolls. Escape returns focus
to its trigger without erasing drafts. Closing Tools suspends chapter search and closes secondary
views. Shorten the panel when needed to keep a match or quotation visible. Recheck bookmark sources
when the reader opens the list.

### Ask about a passage

Select up to 240 UTF-16 units in one visible paragraph of an online chapter. Choose **Ask assistant**
beside **Add quote**. Check the selected words and version, then ask for an explanation, a reminder
or a comparison within those words. If you need an earlier detail, select the passage containing it.

The [personal request](reader-handoff.tsx) gives the assistant your question, the exact text and
its place in the published chapter. The last selected word sets the reading limit. The
[request format](../../../../../packages/operations/src/agent-handoff-reader.ts) identifies the
catalogue, publication revision, occurrence, body language, target and revision with its digest.
It uses the visible passage number and zero-based UTF-16 offsets within the block, with an exclusive
end. Titles, block IDs, neighbouring words, later text, reading history and notes stay out of the
request. Check what you wrote in your question before sharing it.

Review the numbered words in context. The reader verifies one to four exact citations and their order.
Check the assistant’s interpretation yourself. Editing or revoking the question retires the ticket.
Copies already sent to your assistant remain there. Closing returns to the selected words while
the location is current. If access or the passage changes, start again from an available selection.

With memo creation access, **Use in a memo** opens a private draft. Edit the title and the answer.
**Undo** returns to the proposal. **Save as private memo** keeps the edited text and numbered
chapter links. If the result is uncertain, retry the same save. **Open in Notes** is available
with read access. Use a numbered **Open in Reader** control there to select the cited words in
the exact chapter. **Back to memos** returns to Notes. The memo stores the position and a text
digest in each reference. Its public URL carries only the chapter address. Editing a reference
removes its exact jump. This workflow leaves bookmarks and progress unchanged.

### Find in chapter

**Tools → Find in chapter** searches the active article in its current publication, occurrence and language.
In a saved [reading report memo](../../../../../docs/capabilities/library/passage-notebook.md#reading-report),
choose a numbered **Open in Reader** button to focus the passage. **Back to memos**
returns to Notes. Moving around before the body loads cancels the jump.

For a chapter link or a text report, open the linked chapter and leave the text search empty.
If the report says **Visible passage 11 / 19**, check that
the total is 19, enter **11** and choose **Go**. Count visible text blocks in document order,
including headings. Reader and Library use [one numbering rule](visible-passages.ts).
Concealed text and alternate story branches stay outside this count even after disclosure.
**Back to reading** restores your earlier line. A jump changes no checkpoint.

Type a literal phrase. Case, canonical Unicode composition and runs of whitespace can differ. Accents and
punctuation matter. Matches are non-overlapping. Inline emphasis can divide a match and ruby readings are
skipped. A concealed spoiler breaks a phrase. Revealing it updates the results. Controls, footnotes, hidden
text and the inactive neighbouring chapter stay outside the search.

Choose a context row or use Up and Down, then Enter. Earlier and later groups each show up to six matches.
Enter in the search field steps forward and Shift+Enter steps back. Both wrap. The list button reopens the
contexts around a selected match. A browser supporting custom highlights marks the chosen text without
changing selection. Other hosts outline its block.

**Back to reading** closes Tools and restores the line from before the detour, even after several jumps
or a corrected query. Use the original scroll position when a text anchor is unavailable. Escape or Close
ends the search in place and focuses Find. Closing Tools alone suspends the search. A new occurrence,
language, body or reader lifetime drops the query and return. These controls perform no Save, bookmark,
chapter navigation or request. See the [search comparison](../../../../../docs/research/product-visits/readingfind.md).

### Reading across a chapter break

[Continuous reading](continuous-reading.ts) uses the same exact chapter addresses for both layouts.
The bottom slider seeks within the active chapter without changing a saved position. The arrows move
between chapters in continuous scroll and between pages in paged mode.

- In continuous scroll, prepare both directions as the viewport approaches an edge. Insert adjacent
  headings and text into the document. Compensate for the height of earlier sections when inserting
  or retiring them. Crossing a heading in either direction takes no extra gesture.
- In paged mode, reflow into viewport-height columns. On wide screens the reader can turn two pages
  at once. Tap the outer thirds, swipe horizontally, or use the arrow or Page Up and Page Down keys.
  At a boundary open the first spread of the next chapter or the last spread of the previous one.
  Respect text direction and reduced motion.
- [Keep a text range](page-position.ts) near the reading line through changes in layout, font or
  viewport. Find and saved passages reveal their containing spread.

Keep the active chapter and up to three neighbours per side to cover consecutive short chapters.
Require the exact frozen selection and language preference. Read through the same source and check its result
before displaying adjacent text. Leave the current article in place on failure and offer retry for an
interruption. A refusal cannot fall through to another occurrence, a purchase or a different edition.
Text selection, open panels and pending choices such as a bookmark draft or an unresolved checkpoint pause
automatic turns. Only the active article owns actions, anchors and saved position.

Crossing into that text changes the active title, Contents selection, tools and progress together. Preserve the
visible part of the incoming text and any immersive phone view. Skip automatic checkpoint restoration on that
crossing so backtracking can reach the end of the previous chapter. **Continue reading** can still return to
the saved passage. Only an explicit save updates it. For an ordinary chapter the
[temporary tab return](progress.md#return-in-the-same-tab) can reopen the visible passage after
a trip to the work.

The installed reader replaces the current history entry on a continuous turn and admits the new canonical address
through the usual route loader. The next mount may take over the body already being read in that same crossing
only for the same target, frozen and current revisions, reader generation and locale. A second navigation,
session retirement or leaving the reader cancels this handoff. No chapter enters history state, persisted
storage, loader data or a reusable cache. Explicit links still navigate normally. Hosts with their own address
controller opt in through `stageTurn` and `arrival`. The offline manifest supplies one exact chapter and
does not establish adjacency.

Use [Dream of the Red Chamber](../../stories/book/works/dream-of-the-red-chamber.stories.tsx) for full
canvas comparison. Each layout example supplies an isolated starting mode. Open the saved book to
try the browser settings. The [generated samples](../../kernel/fixtures/book-reading-samples.ts) include
short consecutive chapters, illustrations, verse and a 50,000-character chapter. These are sample texts.
Open panels scroll within a bounded height. A downloaded chapter retains the position indicator without
online destinations.

Use **Installed Reader / Continue Reading** for a saved passage in a long book, and **Hosted Book Reader /
Interrupted Scroll** and **Restricted Scroll** for the same two short chapters. In the latter pair the same
body appears twice with different titles. Check the selected occurrence in Contents after crossing.

Print, EPUB, native download and [interactive reading](../../narrata/README.md) use only their respective offers.
Keep server-supplied links usable during initial rendering. A refused or retired reading drops the offered actions
with the body. A saved offline chapter retains local appearance and find controls without online navigation.

Preserve the originating window and the precise body through reflow. Check
focus independently of scroll after resizing to 320 CSS pixels. Exercise the
[installed journey](../../stories/book/reader/installed-reader.stories.tsx) through the chooser,
two chapters, Contents and the selected chapter again. A withdrawn version
must expose no body or tools.

### EPUB delivery

The [reader action](epub-download.tsx) keeps a direct download link. An ordinary click starts a
dedicated [worker](epub.worker.ts) that requests the authorized text publication, renders XHTML and
compresses the EPUB locally. A retired visit cancels the worker. If local delivery fails the user
can retry through the direct link. External readers and OPDS receive an EPUB by default.

[Export admission](epub.server.ts) requires the configured author, current release, optional Edition
association and that author's CC0 chapters. Both representations use the same checks, including a
closing read before delivery. Only this author may receive the Text snapshots as export inputs.
A reader's right to a finished file alone cannot enable source delivery. Printing keeps its separate
pinned chapter, disclosure checks and print-specific treatment of hidden passages.

One complete outline may contain up to eight chapters, read two at a time in publication order.
Each source is limited to 256 KiB. The [shared packager](../../../../../packages/document/src/epub-publication.ts)
checks the 4 MiB stored archive budget including headers, even when the browser compresses the file.
OPDS verifies renderability and size without writing a ZIP. One server isolate may reuse one set of
rendered files or its archive for up to a minute, only under the same renderer, offer and exact outline
including chapter digests and language selections. Each request still verifies the bodies and rights.
Responses remain private and uncached. See [where to generate files](../../../../../docs/architecture/scale.md#where-to-generate-files).

### Chapter contents and publication selection

Book Overview opens a readable saved chapter through **Continue reading** or the first unambiguous chapter
through **Read**. On Overview and in an expanded Edition, [Continue reading](saved-chapter-link.tsx)
shows the chapter title and any known body language from that Subject’s saved release. Keep the
Edition’s own details with the action. A matching title or language cannot identify a different
Edition’s save. A resolved canonical language never adds a selector to the saved address.

When the reader needs to choose a publication or part, **Contents** selects Read online
in the book’s Contents tab. A plain Book with an empty native outline shows its hosted list directly. Where both formats are
available, Parts and Web switch between them.

The work route accepts `?open=read` by itself. Resolve it only on activation, including a native
new tab. [The destination](reading-destination.ts) uses the same checkpoint and publication selection
as Overview, replaces the intent in history and keeps the private redirect out of shared caches.
If a checkpoint read fails, require a choice before starting a different chapter. Without an available
reading option, show the work. Plain `/contents#book-contents` locates the regular Contents selector.
Use `#book-contents-chapters` for the online chooser. A shared work address carries neither private
position nor the intent.

The reader outline and the Subject Contents tab share [ChapterContentsList](chapter-contents-list.tsx).
In the Subject tab, opening a part reveals its children beneath its title. Parents and siblings stay visible.
Several parts can stay open. The disclosure keeps focus on its trigger. Enter and Space toggle it. The forward
and back arrow keys expand and collapse it according to text direction. Closing a part cancels its outstanding
reads and removes its descendants. A closed part makes no child requests.

Each hosted list in the Subject tab starts with up to eight entries. [Show more](contents-disclosure.tsx)
reveals up to eight more in order, using already loaded rows first. A step reads at most one continuation.
**Show less** returns just that list to its first eight entries. A failed continuation leaves readable rows
in place for retry. An access refusal or changed publication retires those rows. Each chapter and publication
retains the cursor of its original native page, even when a batch spans two pages.

| Priority | Reader task and production caller                                                             | Current contract and coverage                                                                                                                                                                                                                                                                                                                                                                                   |
| -------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | Find a chapter in `BookOutlineView` at `/books/$id/read`                                      | Keep the reader's selected occurrence, local windows, exact continuation and requester focus. [Hosted Book Reader stories](../../stories/book/reader/hosted-book-reader.stories.tsx) use the same reader.                                                                                                                                                                                                       |
| 1        | Browse Web chapters or expand Chapters under a published volume using `HostedSubjectContents` | `BookContentsFormats` routes Book, BookSeries and Manga to this component. Literary and Manga volume rows also reach it through `VolumeContents`. Each request reads up to 20 rows for batches of eight. Depth stays bounded at 16. [The Meridian Register](../../stories/book/works/the-meridian-register.stories.tsx) covers a 1,000-chapter series, an inline published volume and its standalone Book page. |
| 2        | Choose a hosted publication from the reader route or inline on a Subject                      | [BookPublicationsList](book-publications-list.tsx) renders both discovery windows in source order. The reader route supplies canonical links and an exact chooser return. Inline choices expose their pressed state and load one root branch. A sole publication on an exhaustive first page opens Contents automatically in either host. Empty and sparse discovery windows still follow the supplied cursor.                   |
| Retain   | Select a chapter language or reopen a saved position                                          | The reader's bounded language selector and exact Library checkpoint own separate actions. Changing language mints an exact body address. Resuming uses the saved publication, occurrence, body and private block position.                                                                                                                                                                                      |
| Retain   | Discover a bibliographic edition or open a purchased fixed document                           | The [literary catalogue](../../features/catalogue/literary-reader/README.md) owns semantic Editions windows and comparison. [ContentEditionReader](../../content-editions/edition-view.tsx) serves the exact protected document and Commerce return from `/editions/$id`. Its [Storybook states](../../stories/content/editions/content-edition.stories.tsx) use the same reader.                               |

Inline chapter links carry the immutable publication, occurrence, exact source revision and digest plus the originating
branch parent and cursor. A chapter shared across a series and a volume keeps two occurrence IDs. The volume's
standalone and nested Contents callers use the same volume placement. The reader's Contents action returns to the
exact branch window. Browser Back returns to the Subject page. For an explicit Back to work link, the book’s
primary action, `BookContentsFormats` and `VolumeContents` supply the admitted public visit address as `workReturn`.
An admitted online reader visit validates the address through the existing Subject
return grammar and retains the originating locale, cursor and row focus across interface language changes. That
address travels independently of `returnParent`, `returnCursor` and chooser return. The Subject route checks access
again on return. An invalid work return is discarded and the exact chapter can still open. Studio supplies exact
public release links from its publication surface. The reader owns its outline and uses the installed Library checkpoint port.

[ContentsPagination](contents-pagination.tsx) numbers the windows of up to 20 rows already revealed in one
outline branch. A page number, Page Up or Page Down within its controls, or a jump through an ellipsis
revisits those rows locally. **More in this level** at the end reads the next native continuation, which
can be empty. Retry repeats the exact failed read. The reader keeps each chapter’s original return cursor.

The publication chooser uses [visited page links](../../search/visited-page-navigation.tsx) with exact
addresses. From a shared continuation whose number is unknown, use First page to restart or follow
the offered next link. See [chooser bounds and return](verification.md#bounds-and-evidence).

## Reading display preferences

Open **Aa** while reading a chapter. Choose continuous scroll or page turns, one or two pages,
paper color, ink contrast, font weight, margins, progress visibility and page animation. These
[device choices](reading-layout.ts) are shared locally across chapters and separate from account settings.
Two pages require at least 60 rem of width. The default paper follows Shell Appearance.

Adjust text size (12–32 px), line width, typeface, paragraph indent, line and paragraph spacing,
CJK text spacing and line breaking. **Reset display choices** restores 18 px serif and the other
standard typography settings for the active layout.

Choose **Second layout** to keep another set of display choices in this browser.
It starts with the standard settings. The tab remembers which layout to use, including
across chapter changes. Two tabs can select different layouts. Tabs using the same
browser layout share its changes. The [two browser records](display-values.ts) use the
same eight fields. Tab storage holds only the choice of layout. Neither stores a book
identifier, passage or account detail. If storage is blocked the visit can still switch.

Choose **Main layout** to return to the original choices and the account controls.
When signed in, each setting uses this account’s choice if available.
The remaining settings [keep this browser’s appearance](../../../../../docs/research/product-visits/accountreading.md).
For example, if you use 17 px serif on a phone and only set a narrow width
in your account, the phone keeps 17 px serif at the narrower width.

**Reader display** syncs account settings by default. A change to one
control saves that setting for this account. Signing in alone never copies
the browser layout. To use it elsewhere, choose **Use this browser’s layout**,
review the listed differences and choose **Copy to account**. Cancel leaves the
choices alone. The second layout never participates in copying, inheritance or sync.

Stopping sync here switches to the browser layout. You can inspect any
account settings saved on this device. Changes to the browser layout stay
here, even when you resume sync. Guest reading, offline downloads and
interactive story visits use the browser layout.

The [account layout](display-account.tsx) keeps each choice separately.
If the phone changes size to 22 offline and desktop changes the width, both
edits can travel on reconnect. If desktop also chooses 19, **Review changes**
shows both sizes in Reader and in Settings so you can choose which to keep. The [adapter](display-sync.ts) accepts one of eight
known fields per record. The shared [sync controls](../../account-sync/index.tsx)
handle stopping and clearing the account copy. The browser copy and each
account’s local copy remain separate.

[Apple Books](https://support.apple.com/guide/iphone/read-books-iphc1af7c57/ios)
keeps size and reset beside the book. Keep the text in view when adjusting it.
[KOReader](https://koreader.rocks/user_guide/#L1-formattingyourbook) distinguishes
a default for newly opened books from choices retained by previously opened
books. Here the distinction is between layouts for different devices. There
is no per-book override. [Display attributes](display-settings.tsx) change
scoped CSS without changing the admitted document or saving a position.
Server rendering starts with defaults. Storage denial keeps the controls
usable for the visit and reports the loss of persistence.

The frozen body supplies language and direction. Interface locale is independent.
Use the [language selector](contents.md#chapter-body-languages) to switch published
alternatives. Compare moved chapter links and private checkpoint metadata through
the [author and reader journey](../../studio/README.md#hosted-book-author-to-reader-witness).
