# Hosted Book reader

Web owns `HostedBookReader` and the shared Book and Column Studio. Content owns hosted structures, manuscript and
Post revisions, publication and disclosure. See the [Web scope](../../../../../docs/areas/web.md#scope).

The production route mounts the retained native adapter and `PostReadingBody`, which owns readable measure, outline,
spoilers, references and admitted media.
Semantic Work, Series and Edition bibliography stays with the [literary catalogue reader](../../features/catalogue/literary-reader/README.md).

The transport-independent state and source interfaces live in [`@rezics/reader`](../../../../../packages/reader/README.md).
The Web host composes the native source, route, document view and Library checkpoint around that package.

The localized `/books/$id/read` route mounts the retained reader. Native public catalogue disclosure and the
prepared session resolve URL release and occurrence selections. Links retain bounded return coordinates.
The reader fetches the page again on browser return. On the public work, Continue reading uses the signed-in reader's exact
checkpoint metadata before browsing current publications. An accessible historical chapter may be absent
from today's catalogue list. A withheld checkpoint leaves any available new start to explicit selection.
For a single interactive edition, Read opens the edition’s Story route. For an ordinary edition it opens
the first disclosed root chapter when possible. Readers choose from the work’s inline Contents when
there are several publications or the first chapter is nested. The standalone Subject discovery link also serves reading schedules.
The reader uses Library's native hosted-reading checkpoint with explicit save, resume, clear and block-level
positions. Opening a book leaves Library and Progress unchanged. Hosts use the declared `books/reader/route.tsx`
composition entry.

## Story route in Contents

The selected publication can advertise a Gamebook entry. On the work’s inline Contents, read the exact
publication alongside its first root page. Offer **Story route** once above that edition’s outline only
when the release and source match. A missing offer leaves the chapter links available. Discovery never
loads the story, a chapter body or the reader’s interactive save.

The hosted reader opens fresh interactive Contents on **Story route**. A specific chapter selection,
part or continuation opens **Chapters**. The reader remembers a root Chapters selection for the same
publication, session and reading language during navigation. The tab keeps the native outline, nested
parts, chapter checkpoint and exact links. A failed route leaves Chapters usable. An online chapter
offers **Interactive reading** by its title. An ordinary edition uses its existing Contents without route controls.

A visit number identifies an exact step, including repeat visits to one passage. The route shows the
latest three steps on the active path. **Earlier steps** expands this window to six. Returning to an
earlier visit keeps the other paths and opens play there. A read-only save allows opening the current
step. The ordinary chapter checkpoint and the [interactive save](../../narrata/README.md) are independent.

**Show spoilers** reveals up to two destinations from the current passage. Other destinations load on
request. Extra choices open in batches of eight. Follow a branch to inspect the next choices or return
to the route. A repeated passage is marked when a branch loops within the last eight previews. Preview
links open the exact native chapter in a new tab without changing play. The diagram never needs a complete publication graph.

The [Contents stories](../../narrata/contents/gamebook.stories.tsx) pair a nested native outline with
first, repeated and read-only visits. The [Storm Ledger](../../narrata/storm-ledger-reader.stories.tsx)
covers the journey between Contents, play and a selected visit.

## Chapters and online reading

A Book, edition or volume can list Chapter Subjects in Contents before any text is published. Chapters opens
these Subjects. Read online opens the separate hosted outline. The native order and `schema:position` come
from the holder’s `rezics:chapter` assertions. The same Chapter can belong to several books or occur more than
once. Its incoming assertion selects the parent and the precise row to focus on return. Previous and Next
require that exact row in the parent’s current forward list. Changing the parent changes both neighbours.

The list reveals eight rows at a time. **Go to chapter** looks up the printed position. A gap shows the
surrounding rows without selecting a substitute. Ties stay in native order. Selecting a row stores the
Chapter ID, statement ID and numeric position (or the unnumbered group) in the parent Contents address.
A cold return reads at that key and strictly before it, up to 24 placements per direction. Each request
rechecks the reader and redacts spoilers before sending labels to the browser. Explicit continuation
can advance through an empty window. Nothing requires a total or the preceding pages.

A Chapter places the parent and reading above Collections and ratings. A missing or withheld incoming
placement leaves the book selector unset and offers no neighbouring chapters. A reader may explicitly
choose another disclosed placement. The Reader return then carries that choice. A placement selected from
[edition comparison](../../features/catalogue/literary-reader/README.md#finding-and-comparing-editions)
uses the same return path and neighbour rules.

Link a reading accepts a public Reader link copied from the exact published chapter. The ordinary correction
workflow proposes the `rezics:hostedChapter` value with that source. Only an accepted statement and matching
disclosed metadata can expose Read on the Chapter. The [placement check](../../../../../packages/composition/src/chapter-discovery.ts)
requires the exact live incoming statement when the reading names a placement. Without a qualifier, a
standalone Chapter or a single placement after the inverse list ends can show the reading. A partial
window cannot establish uniqueness. Retry an inverse list that is still updating or repeats a cursor.
Confirm the selected entry before proposing an ambiguous binding.
Changing parents rechecks links and prevents an earlier confirmation from binding the new placement.

The release, occurrence, language, Post or manuscript, revision and digest must agree. Matching titles or
numbers never create a link. The Reader returns to this Chapter and preserves the selected parent. The
catalogue identity, discussion and collections survive a withheld or replaced text.

See [Dream of the Red Chamber](../../stories/book/works/dream-of-the-red-chamber.stories.tsx) for a 120-row
example with one linked reading. Chapter 2 has the same title as a hosted item and no explicit match.
In [The Lantern Ships](../../stories/book/works/the-lantern-ships.stories.tsx), jump to 1600 of 2000,
switch to the same passage at 16 or an anthology at 2, or advance through both chapters numbered 1601.
In Editions, compare the two Post revisions cited at positions 4 and 6. The opening excerpt is unlinked.
Only the expanded afterword cites a manuscript, even though another Chapter has the same title.

## Finding chapters

Contents keeps the ordinary directory and printed jump in place. **Search chapters** opens one inline panel
for the active source. Opening the panel makes no chapter search. Choosing a chapter type, tag or character
picker requests just that facet, including the other draft conditions. **Search** applies those choices
and the title together. **All chapters** returns to the existing directory and its expanded branches.

Catalogue entries belong to their exact holder. A series groups hits under the ordered volume that contains
them. Read online uses the chosen catalogue, publication and source revisions. Only linked, disclosed Web
entries can match. The ordinary online outline still includes unlinked readings. Previous and Next retain
the narrative order of the selected parent. From a Character's appearances, **Chapters in this book**
starts a fresh search for recorded appearances in the selected work.

The [chapter search](chapter-search.tsx) requests eight placements at a time and independent facet windows
of ten. A type belongs to the placement. Tags and characters must occur on that chapter. Multiple choices
within a dimension match any by default. **Require all** makes each selected tag or each character necessary
within the same chapter. An empty result describes the recorded facts within the current disclosure.

A preparing window can advance automatically twice. Continue searching requests one further window.
Failures offer retry and leave All chapters accessible. A direct trip to a result keeps one bounded return
in the current tab for 30 minutes, tied to the work, reader, context, locale and spoiler setting. It holds
the query, cursor, publication and exact focus coordinates. Labels and reading content come from fresh reads.
The public return address carries the placement and an opaque token. It never carries a search cursor,
private title query or disclosure preference. If the original match is missing, no substitute receives focus.

In [The Lantern Ships](../../stories/book/works/the-lantern-ships.stories.tsx), select Extra, Mira Vale,
Sol Reed and Require all. Only placement 1600 matches. The same passage at 16 is main text. Search the
series for extras across both volumes or try the Memory tag to exercise deferred preparation.

## Hosted visit lifetime

The entry's `hostedBookNavigationForRouter` owns the revealed outline, bounded chooser/focus visit and subscriptions.
File routes supply their existing Router and QueryClient. Search-only loader replacement retains that Router's
visit; successful session replacement and `pagehide` retire its coordinates and pending focus. Moving between Book
reader paths retires chapter/contents coordinates while preserving the independent chooser window. Leaving the Book
reader route removes its session, page and route subscriptions and Router entry, so returning starts empty. Frozen
release, occurrence, contents return and Back/Forward rereads keep their existing meaning.

Opening a saved chapter in the same tab makes the reader exit return to its Library shelf or saved list.
It crosses only that work’s uninterrupted reader visit, including chapter turns and failed chapter admission.
A fresh outline keeps the Subject for later saves and discards the failed selection. Tools keeps the work link.
The Library window and opener live in memory for that exact browser history entry and session. Back or
Forward rereads the original page unless this visit confirmed a save. A save moves the work to the newest
page, so the return starts there and restores the same work only if the fresh rows still disclose it.
A changed account, unrelated destination or direct opening has no such exit. No private cursor or return
address travels with a chapter link.

Existing [reader stories](../../stories/book/reader/hosted-book-reader.stories.tsx) cover `MultipleContentsPages`,
`NestedLevelReturn`, `FailedPreviousRetry` and `RetiredReading`; these states need no additional variants for entry
composition changes. The production route and subscription retirement witnesses remain in
[hosted-book-reader.test.tsx](../../../tests/hosted-book-reader.test.tsx).

## Atlas references

A Blocks chapter or public opening can show an Atlas beside the passage. The reference selects a released
revision or follows the Atlas publication. Its original Post sources are checked separately for this viewer.
Losing a source hides its map while the chapter remains readable. Offline chapters and print retain the
authored fallback. Unknown extension versions keep that fallback in every reader. While focus is in the
map, arrow keys stay with the map. Chapter search skips its interactive controls and private progress.

Chapter conditions use the chapter's one-based place among chapters in the selected release, including
chapters in earlier parts. The first previous-chapter page carries `originChapter` for the exact release.
A sibling position, a title, a checkpoint and the placement in a newer release
cannot establish it. Without a confirmed ordinal the reader can still reveal a spoiler deliberately.
The opening has no chapter number. [Interactive reading](../../narrata/README.md#atlas-blocks-in-a-passage)
uses confirmed options instead.

## Chapter body languages

The reader offers actual published chapter title/body languages and Automatic under Content's
[language-selection contract](../../../../../services/kernel/src/content/hosted-chapters.md#chapter-body-languages).
This control chooses authored chapter content independently of interface locale. It consumes native, currently
readable alternatives; it does not infer translations from labels or text, manufacture bodies, or inspect private
drafts. Direction and language annotations describe the selected body rather than authorizing another selection.

Keep the language preference separate from the exact `BookSelection.body`. When creating a new chapter destination,
use the explicit language, ordered preferred-language keys and declared default through Content's native selection.
Render its selected title. The Reading label describes the body on screen. Mark the selected preference when its
control is visible, including Automatic. An exact body link without a preference leaves every choice unmarked.
Outline, previous/next and browser navigation preserve the preference while admitting the chosen exact address.
Changing the control explicitly selects a new body address; refresh,
preference changes and later publication/draft edits never silently replace a pinned body. A revoked or concealed
pinned alternative is unavailable, and its private language metadata is absent from choices. Missing preferences may
fall back only while creating a new selection, with the actual served language reported.

The chooser uses the existing bounded native page/continuation and current-viewer lifetime. Retire its options and
pending responses when viewer, catalogue, frozen publication or occurrence changes; no per-language body prefetch or
whole-book scan. Saved reading checkpoints retain their exact body identity. Do not carry a block offset into a
different language body. Extend the existing native author-to-reader journey and mounted reader tests to prove
published alternatives, fallback, exact-link preservation and access revocation; source presence alone is not parity.

The optional language port makes one replacing page request of at most 20 native alternatives after explicit opening,
with sparse More, exact failed-page Retry and First page. Selection performs one body-free native metadata choice,
then opens the resulting exact address through the ordinary reader. Prepared viewer and current-publication fences
apply to both operations. Display controls add no body read or language inference. Caller preferences use the shared
`@rezics/definitions/language` grammar and bounded exact-key order. The exact body fields in the
[reader address](#production-admission-and-links) stay separate from `language` and `preferred` for future destinations.
Omission of the language key pins the semantic canonical default, not a guessed tag. Contents, ancestors and
previous/next propagate preference while preserving the current body's exact selector. A different preference
retires revealed outline pages, including across pending route remounts. Content binds each continuation to the
language query. When readers switch preferences, Contents keeps the parent and exact new chapter selection and
opens that parent's first page. With the same preference it keeps the originating page.

A ready online chapter or contents page shows an earlier published version note when its selected release and
the independently observed current release are both known and differ. The heading refers to the note as its
accessible description. On a chapter, **Current publication** groups the separate Contents, open and compare
actions. Closing the disclosure discards comparison results. Contents here and **Open the current publication**
on an earlier contents page start at the first page of root contents for the same Book, resolving the public release on activation. A moved occurrence can have a different body, translation or
parent in that release. The link keeps the reader's language preference and independent work and chooser returns.
It carries no release, occurrence, body selection, chapter position, branch or contents cursor. The original
chapter, language choices and neighbouring chapters stay on the selected release. Browser Back reopens the
earlier address under fresh admission.

On an earlier online chapter, **Open this chapter in the current publication** resolves the same catalogue
and stable occurrence under the prepared viewer and the reader's explicit language preference. Only activation
requests current public metadata for that occurrence and confirms the public head. Both must match the release
and structure observed independently by the page. A match opens a new visit with the exact newly selected
body and the first Contents page of its current parent, retaining the admitted work and chooser returns.
Browser Back returns to the earlier chapter. The action carries no earlier body selector, block, draft or
contents cursor and never searches by title or position. If the chapter disappears, access changes or the
publication moves again, the reader keeps the earlier page and the separate root link. Transient failures
allow retry. A change of viewer or page retires any pending response.

**Compare with the current publication** keeps the earlier chapter open and asks for that same placement
plus one native next slot in the observed current release. The reader compares the exact selected source,
revision, digest and language locally. Different selections can follow from language fallback. The result
describes neither a textual edit nor the reader's progress. Compare successor order only when both releases
provide evidence. A withheld or sparse slot cannot prove an end and never triggers another page.

**Continue to the next chapter in the current publication** rechecks the anchor, the displayed successor
and the public head before opening the exact successor in its own parent. A mismatch keeps the original
chapter open. Closing the comparison discards the result. Ordinary Previous and Next stay on the earlier
release. No body prefetch, checkpoint, notification or subscription participates in this comparison.

## Book opening

An author can share the opening of an original Book before releasing any chapters. Open it from
Studio, a shared link or the **Book opening** action in an admitted chapter or contents page.
The address `/{locale}/books/{catalogueId}/read?view=opening` selects the current published introduction
alone. Browser Back returns to the prior chapter or contents address. An older chapter release can
therefore lead to a newer introduction.

A link from **My reports** adds `openingRevision`. The reader compares it with the current public
revision before displaying text or resolving images. When the two differ, the reader offers a
separate link to the current opening. The Content request always asks for the public head alone.

The route carries only the catalogue identity. The mounted reader requests the
[published opening](../../../../../services/kernel/src/content/manuscript.md#read-a-published-opening)
under the current session, checks the document and its digest, and reads illustrations for that version.
A session or address change retires the read. Opening a Book this way neither saves chapter progress
nor searches downloaded chapters. A withdrawn opening cannot be recovered from a prior visit.

Subject links depend on separate public reads of the author's references, four at a time. An unavailable
reference cannot prevent reading the opening. **Contents** becomes available when the public root has
a disclosed entry or another page, and the current release still identifies the same opening. If the entire
first page is unavailable, readers can still reach the next one. Contents requests fresh cursors for the
actual reader. If the contents request fails, **Retry loading contents** repeats the public read
without replacing the introduction. An opening with no public release needs no contents link.

When a reader opens the introduction from a chapter, the active visit retains a return to that exact
chapter. The contents link preserves the reader's language and catalogue return. Shared opening links,
reports and new tabs start independently. A direct trip to the opening or a chapter reference can
also return to the visible block on the same release, chapter version and language. The browser
keeps that position in memory for one trip. A session change, another destination, an explicit
fragment or reader input cancels the return.

## Chapter references

After an original chapter, the reader shows the licence saved with that version. Expand **Subject references**
to look up the linked entries four at a time. The links belong to the exact release, placement and language
on screen. A later edit to the manuscript or opening leaves those references unchanged. A reference can
identify a character, place or other entry. It never sets the Book’s Library identity or discussion destination.

The reader requests public labels independently and omits inaccessible links. A chapter without references
is still readable. A reused Post keeps its own source, and downloaded copies retain their existing format.

## Production admission and links

`routes/books_.$id.read.tsx` uses the file router's non-nested segment to mount the session-aware reader beside the
public `/books` catalogue. The locale rewrite exposes the same reader URL. The route uses `staleTime: 0`,
`gcTime: 0`, `shouldReload: true` and `sessionReread: 'unless-prepared'`.
The private, no-store server function prepares its own credential for each online visit. A successful
Subject chooser for the same signed-in account needs no second fetch when the shell first observes that
identity. A mounted reader binds a stricter credential lifetime. The first session observation retires a
pending body or contents read and the shell reopens that visit with the observed session. Failures,
anonymous reads and a different account always retain the refresh. Navigation and Retry use fresh disclosure.
The default catalogue visit is the current public publication's root contents. The standalone publication chooser uses
the same route with `view=catalogues` and the Subject ID in the path. It calls the generated
`subjects({id}).hostedCatalogues.get` once with `includeTitle=1`, `limit=20` and the original optional opaque cursor
on initial, continuation and Retry reads.

When the first page contains exactly one publication with a source revision and no continuation, the
installed route replaces discovery with that release’s root Contents. The destination rechecks access.
It retains the first discovery window for Book discussion. Exit takes the admitted work return or the
localized Subject ID route, which resolves the current public slug. This keeps an unnecessary chooser out
of Back history. Existing chapter, language, saved passage and earlier release links bypass discovery.

A later page or a page with a continuation can never establish a sole publication. Keep every choice in
source order, even for repeated titles. The standalone chooser makes one independent Subject preview
lookup for the work name and cover. Its failure leaves the links usable. The cover identifies the work
above the list. Discovery supplies no individual publication artwork. Distinguish discussion and
manuscript origins when both occur. Number ambiguous titles within the page. A missing source revision
cannot open a readable publication. Empty and sparse windows retain More when supplied. Previous uses
retained predecessor evidence, First page restarts the current Subject chooser, and Retry rereads the same URL.
Each choice retains `subject` and the discovery window in subsequent exact chapter and contents links.
A keyboard return focuses the selected publication even when the shell first focuses main.

`readHostedBookVisit` prepares the native Web
session, reads the current publication with the installed generated catalogue operation, resolves any frozen
release and selected occurrence, and produces `NativeHostedBookAdmission` for this visit. An omitted or empty
catalogue title uses the localized Book title; it does not refuse an otherwise readable chapter. Credentials never enter URLs or
loader data. Missing native origin never falls back to Web's development fixtures.

Decision: Subject discovery opts into native list titles independently of point admission. Its strict HTTP decoder
accepts an optional string of at most 512 characters through the generated page type. Validated items omit an
undefined title while preserving every other field, matching the generated exact optional property. Each nonempty admitted title
is ordinary escaped link text describing the current admitted public opening, not a frozen historical title;
an omitted or empty title uses the existing localized numbered publication label. Supplied order, exact destinations
and wrapping link targets stay unchanged. Every explicit page is one list request of at most 20 rows with no per-Book
metadata/body reads, refill or hydration. Native cursors bind the title opt-in; an incompatible cursor keeps changed-state
recovery with its original operands, rather than changing query mode or becoming an empty page.

Decision: the existing current-publication admission GET separately opts into `includeTitle: '1'`. Its strict point
response decoder accepts an optional string of at most 512 characters, matching Content; the private reader input
retains that bound. The admitted label describes the currently public opening even for a frozen historical
selection. Only that admission supplies the display label; omitted or empty labels use the current localized
fallback, with no inference from the URL, draft, chapter body or previous visit. Frozen coordinates, current-access
rechecks, header composition and request counts stay unchanged. Neither receiver infers titles from IDs, a draft,
previous visit, URL or chapter. Occurrence titles are bounded to 256 characters.

URL values are HTTP selections, validated at the boundary in `address.ts`, not admission or expected credentials.
The host always asks for `kind: publication`. A private structure revision cannot turn into a public draft read.
A Subject catalogue can have a null `threadId`. The reader follows the source on each disclosed chapter, including
when a publication combines original writing with deliberately reused Posts. An original target supplies
`catalogueId` and `documentId`. It must belong to the route catalogue and cannot be its opening. A Post target
supplies `threadId` and `postId`. Both carry `revisionId` and `sha256`. Reject mixed targets, hidden sources and
source substitutions even when the revision and digest match. The reader uses published occurrence disclosure for
both kinds. It never asks for a private manuscript or substitutes a current draft.

The exact query carries either `targetDocumentId` or `targetPostId` with `targetRevisionId` and `targetSha256`.
Checkpoint, passage and Progress writes keep that same distinction. Original chapter illustrations use the
catalogue, document, revision and digest together with the admitted release, occurrence and optional body language.
Post illustrations retain their Thread container. Media determines current access independently.

`HostedBookReaderLink`, `hostedBookHref` and `hostedBookAddressHref` are exported by the declared public composition
entry. Catalogue can open current contents with its native catalogue ID; Studio can supply its published release.
For example, these are installed Web links, not hypothetical Content endpoints:

```tsx
import { HostedBookReaderLink } from '../reader/route';
// The existing catalogue/Studio observation supplies this ID and optional published release.
<HostedBookReaderLink catalogueId={catalogue.id} releaseRevisionId={catalogue.publishedRevisionId} />;
```

Canonical links use `/{locale}/books/{catalogueId}/read`. Their bounded search coordinates are:

| Field                                | Meaning                                                                            |
| ------------------------------------ | ---------------------------------------------------------------------------------- |
| `release`                            | Frozen native publication revision; omitted only to select the current publication |
| `occurrence`                         | Stable native placement; exact target is resolved from that frozen publication     |
| `bodyDocument` or `bodyPost`         | Exactly one source ID for a pinned chapter in this release and occurrence          |
| `bodyRevision`, `bodySha256`         | Required revision and digest of that exact source                                  |
| `bodyLanguage`                       | Optional selected language of the pinned body                                      |
| `view`                               | `opening`, `chapter`, `contents` or Subject `catalogues`. Without a view or occurrence the reader opens contents |
| `openingRevision`                    | Optional current revision check. The only field that can accompany `view=opening` |
| `subject`                            | Subject associated with the discovery link; native Library validates every save    |
| `parent`, `cursor`                   | One bounded contents level and its opaque continuation                             |
| `returnParent`, `returnCursor`       | Originating bounded contents position retained by a chapter link                   |
| `catalogueReturn`, `catalogueCursor` | Explicit Subject chooser return marker (`1`) and its exact optional cursor         |

No ordinal, current Post head, semantic relationship or scalar progress creates an occurrence selection. Reused
bodies have different occurrence links even when they share the same exact source revision and digest. A move changes
current ancestors while an old frozen link retains its original body. Modified activation opens an ordinary native
link. Normal activation uses the application Router; Back/Forward restores URL coordinates, prepares admission again
and rereads through the native source. Reader state never stores a previous body or outline rows in browser history.

If a chapter is no longer readable, the reader can open the root contents of that release or choose the
current contents. Either action drops the failed chapter selection and its old page coordinates. The reader
checks the chosen release again before showing any entries. The Books catalogue remains available as an exit.

Both the standalone publication chooser and inline Subject Contents carry the discovery window into the chapter,
including when the only publication opens automatically. Nested branches keep that window separate from their own
contents cursor. The admitted chapter offers **Book discussion** for the associated work, including for original writing
without a Thread. Activating it checks the exact catalogue, publication and structure in that discovery window,
resolves the original literary Subject, and rechecks
current native disclosure of the selected chapter body before navigating. If any proof is unavailable, the reader
stays on the chapter and allows retry. Ordinary chapter loads and chapter navigation never perform these reads.
The discussion request belongs to the active chapter and viewer. Browser Back restores the exact chapter URL,
including its language, selected body and chooser coordinates.

A chapter that explicitly reuses a Post from a current release also offers **Source post**. This works
without a Subject. On activation, the reader rechecks the exact placement and asks the source Thread
for access to the Post. Consent for inclusion in a Book alone cannot open a private conversation.
The destination resolves the Post's position under the reader's session. An original chapter has no
such source conversation.

### Sharing a chapter or opening

In an online chapter, **More actions** offers a link to the exact release, placement, source version,
digest and displayed language. This works for an original chapter and a reused Post. The link omits
the reader's language preferences, place in the contents, linked Subject and return history. A shared
opening link follows the current published introduction. The recipient needs their own access on every
visit. The share sheet uses a generic label so it carries no private title or excerpt.

Signed-in readers can choose **Write a private note** in the same menu when they can write and read
private documents and either create a notebook or choose one they own and read its outline.
The writer chooses a topic and can insert the exact chapter link into the draft. Only the canonical chapter
destination travels to Knowledge. Neither a private bookmark nor the text of the chapter travels with it.

### Reporting an original chapter or opening

A reader can choose **Report this chapter** from More actions after the online reader verifies the published
body. The control requires the configured verification widget and the same signed-in account or anonymous
session as the admitted reader. The widget loads when the dialog opens. Contents rows, offline copies, withheld
bodies and reused Posts do not offer this manuscript action. Post reports stay with their own contribution controls.

The [manuscript report](../../../../../services/kernel/src/content/manuscript-protection.md#report-the-source-a-reader-could-open)
uses the displayed document ID, revision and digest, its catalogue, frozen publication and occurrence, and the
served language when present. A later release, the current contents location and the reader's preferred language
cannot replace that selection. **Report this book opening** uses the displayed opening's catalogue, revision
and digest. A reader can report it even before the first chapter release. A catalogue title alone
cannot establish that selection.

The shared report dialog keeps the submitted evidence, selection and idempotency key together during uncertain
delivery. Replacing the chapter, viewer or credential retires that retry. Content checks the source again on each
submission. The handoff adds no reader fetch or local persistence. Each attempt uses the existing session check
and one report write. Only signed-in reporters can follow the private receipt.

## Source and retirement

`source.ts` defines the typed consumer projection. Each mounted explicit open, scroll request, More, Retry or return makes one
`source.read({ address, locale, limit: 40, ancestorLimit: 24 }, signal)` observation. The route first makes one bounded
host observation: current publication, optionally frozen publication, optionally the selected occurrence. It does
not download contents or descendants. No prefetch, refill, per-row hydration or unrevealed tree index is retained.

A publication identifies native catalogue, frozen source structure and separate publication release. A chapter
selects an occurrence and its exact source, revision and digest. Contents preserves native order and container/body/unavailable
slots. Sparse or empty windows can continue. Expand reveals one immediate branch page in place; More appends one page to that branch. Failure retries its exact original parent/cursor/selection without hiding retained rows or another branch.
Pages separately report current release/structure, bounded ancestors and previous/next. Known ends and unavailable
navigation remain different states. Returning to contents retains the exact selection and focuses its row when
present, otherwise the heading. A moved selection retains its exact chapter return. The current-location control
only opens a branch within the same publication. The [current publication actions](#chapter-body-languages)
stay separate from frozen navigation.

`native-api.ts` calls the generated `KernelClient.hostedCatalogues` catalogue, children, occurrence and navigation
operations, including occurrence metadata. Response types derive from those operations; runtime schemas validate external responses. Canonical
bytes are decoded, digest-checked and passed to the existing Document validator. The [Content owner](../../../../../services/kernel/src/content/hosted-chapters.md)
owns release immutability, unavailable slots, cursor binding, target admission and native limits. Each private BFF
read prepares the real session and checks that it still matches the admitted anonymous/session subject.

Decision: occurrence, contents/navigation and checkpoint metadata receivers accept exact nonnegative safe-integer
positions through `Number.MAX_SAFE_INTEGER`, including 512. Each owner uses Valibot's `safeInteger` without a new
cross-owner codec. Studio's 0–511 full-replacement input bound and the reader's page, occurrence-title, body, exact-selector,
viewer/target, retirement and document-offset bounds stay unchanged. Focused decoder fixtures establish Web
compatibility only; native acceptance runs in the dev verifier. Library's server metadata response uses the same
safe-integer ceiling, independently of Studio's bounded replacement input.

The route supplies a fresh `NativeHostedBookAdmissionSource` for every loader observation; synchronous replacement
retires the former reader. Other hosts must likewise replace their snapshot and notify on publication, current
structure/target or prepared-viewer replacement, including equal-value and A/B/A replacements. Source, session,
route, locale and admission replacement remove body, rows, return state and pending focus. Advisory abort is backed
by visit/connection/request checks before dispatch, completion and focus. A pagehide retires the visit; deliberate
reopen refreshes its native host admission. Explicit source reads check current release/structure and target access;
there is no background access polling or claim of a native cross-request transaction.

Decision: route selection, Contents selection, parents, ancestors and historical currentness use the generated
occurrence metadata operation with strict response decoding and no body fallback. Only an opened chapter calls the
body resolver, once for its frozen exact selection, retaining canonical byte and digest verification. When that
response also proves the current release, it supplies currentness without duplicate occurrence metadata. Historical
and current releases may differ; current admission never replaces the frozen target.

The native mapper observes frozen and current releases, checks occurrence identity against each selected revision,
reads only its bounded ancestor path and at most one neighbour per direction, then rechecks both releases.
For a chapter whose expected current release and structure equal its frozen selection, one fresh current publication
description at each boundary can prove both roles. Content must return that exact catalogue, kind, release and
source structure. A failed or different observation still checks the frozen selection for failure precedence.
Neither the route expectation nor an earlier description grants access. The exact body, target and navigation
checks remain independent. Different expected releases and Contents retain their parallel description reads.
Current context uses the current public release, never a private Studio draft. Children/neighbours use the frozen release. A
current parent absent from the frozen release may be unavailable; no alternative body/tree is substituted.

## Presentation

A chapter or a published opening is a reading destination. The [shell](../../shell/README.md) keeps its session
and appearance providers but omits its header, search, sidebar, drawer, phone tabs and their clearance.
The chooser, Contents and the work remain browsing destinations. Android's hosted WebView uses this same
boundary. Its packaged offline reader already mounts the reading surface directly.

A chapter opens with a compact top bar, the publication and served language when supplied, and a centered
chapter title. Show an identical title once. Keep the article in the shared multilingual renderer with its
measured prose, wide blocks, sections, references and authored anchors. The first passage should be visible
at 360 px. A live saved-list visit returns to Library as described above. **Back to work** retains the admitted
public return, including its window and row. Otherwise the arrow leads back to the publication chooser when
available. A saved link with only a Subject ID leads to that work's overview, where the Subject route checks
access. A visit without any of those origins returns to Books.

When the chapter heading scrolls away, **Chapter context** uses its existing space in the bar to identify the active
chapter and, when space permits, the publication. Opening it discloses the full titles, served language when
known, any confirmed earlier publication and the chapter path and expandable branches. Keep the root and
nearest parent accessible and fold intermediate ancestors on phones or deep paths. **All contents** opens the
publication root with the same language preference. On direct entry **Expand outline** reads its root in place.
Use Enter, Space or direction-aware arrows on branch controls. Containers with a body keep separate Read and
expand actions. Keep the current selection focusable and preserve the precise operands of More and Retry.

**Tools** includes appearance, language, chapter search, named bookmarks and available publication
actions. An online guest can sign in from here and return to this reading address. Native hosts expose
their download list here while reading online.

The single bottom row keeps **Contents**, a quiet chapter position indicator and its percentage together.
**Contents** is the only navigation action there. It returns to the originating window and restores keyboard
focus to the selected occurrence when present. Keep the host's canonical link for modified activation.
A host without a link uses the same exact return through the reader. Chapter context stays in place
when opened and lets readers inspect the publication path without leaving the text.
For a chapter opened without a previous window, use the parent in the admitted publication revision's
chapter metadata. Start on that part's first page. Preserve an explicit root continuation even if the
selected chapter is nested.
Embedded controls, text selection and input methods keep their arrow keys.

The top bar keeps **Save position** and **Continue reading** within reach. The saved title describes Continue
and appears in Contents, on wide screens and in **Saved position** with **Open Library** and Clear.
A confirmed passage save marks that same details button so the bar stays clear of the paragraph.
One work holds one server checkpoint. Show the admitted version and language with the saved chapter, even
when a newer publication repeats its title. Capture the passage before asking about replacement. Ask when the
catalogue or publication changes, the same occurrence resolves to another body, the saved place is withheld,
or a chapter-only save would lose a passage. Render no withheld metadata. Cancel leaves the saved place intact.
Confirmation uses the original selection and observed revision. Keep the explicit device choice separate and
ordinary saves in the same publication immediate.
Keep a chapter-only confirmation explicit when there was no visible passage to save. A failed checkpoint read has
one alert-marked Retry action with the explanation as its accessible description. Keep uncertain or conflicting
writes visible with the original request and last observation. Announce a confirmed save or clear once.
Keep **Book discussion**, **Source post**, share and report after the chapter steps. Library progress appears there
only for an available action or recovery. Starting a session is explicit.

Opening a panel uses the bar's space and leaves reading controls mounted. Escape returns focus to the
disclosure without erasing drafts. Closing Tools suspends chapter search and closes nested panels.
Reopening a bookmark list rechecks its source. Account bookmarks group this chapter separately from other
bookmarks in the edition. Device bookmarks describe this book on this device.

### Reading across a chapter break

On the Web reader, keep scrolling down at the end or up at the beginning. A vertical wheel gesture or
one-finger swipe at that edge asks for just the neighbour supplied by this chapter. Opening a short chapter,
restoring a passage, changing text size and reaching the edge through ordinary document layout do not start
another read. Keep the previous and next links for keyboard focus and for hosts that cannot join chapters.
The downward cue is itself the next chapter link. Direction-aware arrow keys remain available inside the
reading area. A known beginning needs no previous link. Mark the known end and report unknown directions
without guessing a destination.

[Continuous reading](continuous-reading.ts) keeps one active article and at most one incoming chapter.
Require the exact frozen selection and language preference. Read through the same source and check its result
before displaying any adjacent text. Leave the current article in place on failure and offer retry for an
interruption. A refusal cannot fall through to another occurrence, a purchase or a different edition.
Text selection, open panels and pending choices such as a bookmark draft or an unresolved checkpoint pause
scroll turns. Keep the chapter's actions and saved position scoped to the active article. The neighbouring
text is inert until activated. Its heading also opens the chapter directly.

Crossing into that text changes the active title, Contents selection, tools and progress together. Preserve the
visible part of the incoming text and any immersive phone view. Skip automatic checkpoint restoration on that
crossing so backtracking can reach the end of the previous chapter. **Continue reading** can still return to
the saved passage. Only an explicit save updates it.

The installed reader replaces the current history entry on a scroll turn and admits the new canonical address
through the usual route loader. The next mount may take over the body already being read in that same crossing
only for the same target, frozen and current revisions, reader generation and locale. A second navigation,
session retirement or leaving the reader cancels this handoff. No chapter enters history state, persisted
storage, loader data or a reusable cache. Explicit links still navigate normally. Hosts with their own address
controller opt in through `stageTurn` and `arrival`. The offline manifest supplies one exact chapter and
does not establish adjacency.

On touch, a center tap hides the top and bottom bars together. At short viewport heights both bars flow with
the text. Keep exit, Save and Tools within reach when available. Open panels scroll within a bounded height.
Display preferences govern typography only. A downloaded chapter keeps the position indicator without any
online destination or chapter steps.

Use **Installed Reader / Continue Reading** for a saved passage in a long book, and **Hosted Book Reader /
Interrupted Scroll** and **Restricted Scroll** for the same two short chapters. In the latter pair the same
body appears twice with different titles. Check the selected occurrence in Contents after crossing.

Print, EPUB, native download and [interactive reading](../../narrata/README.md) use only their respective offers.
Keep server-supplied links usable during initial rendering. A refused or retired reading drops the offered actions
with the body. A saved offline chapter retains local appearance and find controls without online navigation.

The [December 2 reflow study](../../../../../docs/research/reader-reflow-return-astra.md) records Koodo keeping
the starting location separate from a chapter jump and Soranoha returning to a reflowed passage. Keep both the
originating window and the precise body. Test focus independently of scroll, including after resizing to 320 CSS
pixels. Exercise the [installed journey](../../stories/book/reader/installed-reader.stories.tsx) through the chooser,
two chapters, Contents and the selected chapter again. A withdrawn earlier version must expose no body or tools.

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
Responses remain private and uncached. See [where to generate files](../../../../../docs/architecture.md#where-to-generate-files).

### Chapter contents and publication selection

Book Overview opens a readable saved chapter through **Continue reading** or the first unambiguous chapter
through **Read**. When the reader needs to choose a publication or part, **Contents** selects Read online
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

[ContentsPagination](contents-pagination.tsx) renders Previous, First, More and Retry for the reader outline
and standalone publication chooser. The route supplies links with exact continuation addresses. The reader outline keeps
its requesting-row focus marker. The controls wrap and use a 44-pixel minimum target height on narrow screens.

## Controls and progress

### Passage bookmarks

Open **Tools** at the paragraph to remember. Both bookmark lists use the first visible block
before the panel covers the text. Preview a short excerpt of visible prose in that block, excluding
spoilers, and check the block again on save. Reopening Tools selects the new reading location.
The name goes with the explicit **Save current passage** action. Confirm it against the returned
list. An interrupted account change retains its name and exact request for deliberate retry.
Removing a bookmark requires a separate confirmation naming the bookmark. Escape cancels it.

The signed-in Reader offers separate account and device lists. A reader can save up to 32 account bookmarks
per release, including for a Book without a Subject. The current chapter shows its own passages first.
Other chapters and translations show only the reader's bookmark names. Selecting one rereads the private
entry and checks present access to the exact frozen chapter and language before navigating. The block
position stays in memory for that navigation. An inaccessible bookmark can still be removed by its owner.

The device list stores an explicitly supplied name and exact zero-offset
block address in one bounded browser bucket per account and catalogue. It retains up to 32 bookmarks across
available releases. A saved quotation also carries its selected text offset, length and digest. The device stores
no quoted text. Reopening requires the exact readable body, visible paragraph, and matching text at the saved
offset. Repeated text requires choosing an occurrence before it is saved. Choosing a saved
passage reopens the original release and chapter through normal Content admission. The exact block is focused only after a current reading
matches that address, and the one-time focus intent retires on unrelated navigation or session replacement.

Opening a bookmark dismisses Tools after the destination is checked. For a cross-chapter trip,
keep one originating block in memory if a passage was visible. Show the newly admitted chapter
title with **Return to previous position**. Readmit the origin before restoring its block. Browser
Back can also restore that same entry. A new link to the same address does not inherit the position.
Keep the block, excerpt, name and quotation out of navigation and history payloads. Neither opening
nor returning writes a checkpoint or changes Library progress.

Keyboard navigation focuses the heading while its original focus intent remains. Pointer activation never schedules
a focus transfer. Contents return focuses the selected occurrence where present. Moving focus during a request cancels the transfer. Arrow
navigation stays inside the reading region, mirrors the document direction, and respects text selection, editable
and interactive controls, modifiers, held keys and input methods. Controls wrap at the official control size and keep phone safe
area spacing; the document's language/direction is independent of the interface locale. Eight launch locales cover
controls and recovery: en, zh-Hant, zh-Hans, ja, ko, de, fr and es.

Chapter position measures the visible extent of the current article above the entire bottom row.
A scroll or resize schedules at most one measurement per frame, scoped to the current article. Saved
positions and account reading progress keep their separate controls.

Decision: initial checkpoint observation and successful save/clear readback use the published
`libraryHostedReading.metadata.get` endpoint, one body-free private request per observation. The checkpoint UI never
uses the byte-bearing checkpoint get; opening a chapter keeps its existing Content admission and exact canonical-byte
verification.

`checkpoint.tsx` renders the native Library checkpoint within the admitted page lifetime. It makes one private
metadata request after the chapter or contents is ready, using the prepared session and expected viewer.
Anonymous and catalogue-only visits perform no private read. Subject discovery links supply the Subject; callers
may also pass it to `HostedBookReaderLink`. The native save validates the Subject/catalogue association, publication,
occurrence and exact target, so a URL Subject never creates authority.

Decision: explicit Save records the visible stable `data-block-id` within the admitted chapter article with offset
`0`; native nonzero offsets are preserved on read and resume at their containing block. The shared checkpoint
controls stay available while scrolling, and all eight locales label the block save. No character precision is
inferred from geometry. Exclude concealed anchors and text behind the bottom row. If no visible
anchor exists, Save retains the exact chapter with a null position and confirms a chapter-only save. The shared
renderer keeps authored IDs on code and table defaults or caller-output wrappers, so a code-only chapter can save
and restore its existing block identity together with its authored language and direction.

`checkpoint-position.ts` binds capture and restoration to one current page and its article ref. Save scans that
article once, below the visible checkpoint controls, choosing the innermost block at the viewport's reading edge or
the first visible block below it. It does not scan the global document or retain an anchor index. The initial private
checkpoint observation may restore once, after the renderer mounts, only when the prepared viewer remains current,
resume is available, catalogue, release, occurrence, language, source, revision and digest match the admitted body, and its anchor exists
and is rendered. Restoration scrolls instantly below any pinned checkpoint controls without focusing. User wheel, touch, pointer,
scroll-key input or a changed viewport cancels the pending restoration; ordinary initial navigation focus settles
before the restore frame. Missing/hidden anchors, old null positions and stale exact coordinates leave normal
chapter navigation usable. No observer waits for a missing anchor and later readback never moves the reader.

For a checkpoint saved without a language key, Library resolves the canonical language of that exact
published occurrence. The reader only restores the position in that language, even if another translation
uses identical bytes.

On the currently admitted exact chapter, ordinary Resume can reveal the verified saved block in place.
Keyboard activation focuses the block. A device conflict keeps its explicit comparison. The saved title stays
beside Resume on wide screens when the destination differs from the chapter being read. For another chapter,
language or absent block, ordinary activation reopens the exact link through the mounted Router under normal
Content admission. Modified activations keep the native link. On explicit keyboard Resume, only a verified
position can take focus from the arriving chapter heading, and only while that heading still owns focus.
Tab cancels a pending restore. Reader Resume preserves the originating saved list, work and publication chooser
returns where supplied. Library and Resume links carry only their existing public coordinates.
Private block IDs and offsets never enter a URL,
history or a separate reading store. A withheld resume keeps the exact saved address and clear action without an
actionable resume link. The browser receives availability and title, never the checkpoint operation's extra disclosed
document bytes. The external-response boundary rejects a mismatched occurrence, source kind, ID, revision or digest
before offering a saved chapter.

Save and clear use native CAS revisions, idempotency keys and the installed POST BFF's session/CSRF checks. Each
successful command is followed by one current body-free metadata read before showing the result.

Decision: uncertain save/clear replay retains the original command, CAS, key, viewer, locale, CSRF header, sender and
owning abort signal. Each effect incarnation and request has its own completion fence; even an equal-value replacement
reading cannot inherit its intent. A separate observation never confirms an uncertain command. Acknowledged readback
confirms Save only when the receipt matches the requested address and position and the current read matches
both that address and the receipt's checkpoint revision. A later write of the same position still requires
changed-reading recovery. Clear reads back native none. Replay, failed checkpoint read
retry and explicit current-reading recovery are distinct actions. Original action context and supplied saved chapter
context remain visible beside uncertainty while access permits. A refused replay cannot settle a lost reply.
Denial hides the previous private observation. Platform closure has its own explanation. Rate limits and retryable
refusals keep the same action and honor Retry-After before enabling it, without submitting automatically.

A validated applied effect or a valid receipt followed by unavailable readback offers only current-reading
recovery. A changed revision also requires that fresh visit, even when the saved position looks identical.
New writes stay unavailable until the original outcome is resolved. Recovery adds no polling, persistence or
private snapshot.
Reading retirement aborts private requests and fences completion and controls. Ordinary Library
Progress, page units and Continue remain independent, as owned by [Library](../../../../../services/kernel/src/library/README.md).

Keyboard checkpoint actions focus their result only while the initiating control still owns focus; moving focus or
choosing another control cancels the transfer. Pointer actions retain pointer focus. Read retry preserves the original
observation operands and the existing once-only position restoration. Within a visit the controls keep their live
section through loading/readback, preserving the restore frame's control inset; replacement discards pending result
focus. An unavailable checkpoint observation is labelled separately from Library progress. Clearing affects only the native checkpoint;
Library progress and membership remain unchanged.

The ordinary Web route uses `renderProgress(page, isCurrent)` for the signed-in reader's explicit Library
Progress start. A Subject in navigation is the candidate association. The native create proves that Subject's
current disclosure, the catalogue association and exact published chapter metadata before it writes the new
session. The existing Progress detail owns recording page amounts and completing the session. Only its private
point read can offer a link back to the original publication, occurrence and body language after rechecking
current access. The chapter, checkpoint and device controls have independent lifetimes.

## Reading display and parity

Decision: Book-owned appearance controls change only scoped CSS, retaining the shared renderer and exact admitted
Document object. Text defaults to 18 px serif and supports 12–32 px. Line width, serif/sans, paragraph
indent, CJK spacing and line breaking are explicit local choices. A versioned, bounded, validated browser value
contains display fields only. Storage denial keeps the visit usable and reports that choices cannot persist.
SSR starts with defaults; the client restores once. No account preference, body, position, identity, native request
or theme store is added. Theme remains the shared Shell Appearance control.

Source comparison uses the read-only `../rezics` commit `95167ceab7173dc1c5fb0ee70568c5c95f1dba8d`:
`apps/web/features/units/reader.tsx` supplies nested current-chapter navigation, previous/next, progress, persisted
12–32 px text sizes and a chapter-language choice; `components/book-content-structure-editor.tsx` supplies nested
parts/chapters and moves. The separate `legacy-final` reference at `1ac6ed6e0668` adds size/measure/typeface/indent/
CJK controls in `apps/web/features/work-page/reader.tsx` and `reader-settings.ts`, plus author creation, movement,
private save and explicit saved-text publication in `features/studio/{chapter-list,chapter-editor,publish-dialog}`.
This is a source comparison, not observed legacy runtime or completed mounted parity. The current native frozen
publication supplies body language/direction. The language chooser now selects native published title/body alternatives
through exact addresses; interface locale is independent. Native/mounted execution remains required for parity.

The current implementation improves the older per-chapter publication flow with one selected frozen TOC and exact
body revisions, stable occurrence links after moves, and body-free private checkpoint metadata. Its native/browser
journey source pins private later drafts, exact bytes, moved links and independent checkpoint readback; only actual
execution establishes those outcomes. External comparators inform navigation: [Pressbooks](https://guide.pressbooks.com/chapter/organize/)
keeps parts, chapters and visibility explicit, [GitBook](https://gitbook.com/docs/publish/site-redirects) retains page
references through moves, and [Thorium](https://thorium.edrlab.org/en/docs/400_ressources/402_keyboard-shortcuts/)
distinguishes TOC/current location and reader focus. Those comparisons do not establish frozen historical bodies
or REZICS progress privacy.

## Bounds and evidence

Decision: the Subject catalogue chooser retains eight observed predecessor coordinates plus current/staged
coordinates in the existing route owner, scoped to Subject, locale and viewer/session. Each cursor is at most
4,096 characters. Only successful explicit More traversal creates a predecessor; sparse pages count as pages.
Back/Forward can revisit retained coordinates; direct/evicted positions never invent Previous. First page clears
the frontier after fresh admission. Failed reads retain their exact URL for Retry. Later pages also offer a
restart that omits only the chooser cursor. Selected publications carry an explicit `catalogueReturn=1`
and optional `catalogueCursor` independently of chapter/contents return operands, so ordinary and modified links can return to that same position through one
fresh native discovery read. The marker also distinguishes an admitted first-page origin from a direct Book link.
Chooser memory survives selecting a publication and returning within the Book route, but session/viewer, locale,
Subject replacement, pagehide or leaving that route retires it and pending focus. No catalogue rows, bodies or
private reading positions enter the descriptor or history. The chooser records coordinates only after a visit commits,
so a cancelled navigation preserves the last admitted window. Each explicit page, Retry or return uses one
discovery request without prefetch, refill, per-publication reads or catalogue scan. Keyboard traversal focuses the admitted chooser heading; return
focuses the selected publication when present, otherwise the heading. Pointer traversal does not move focus.

The outline retains occurrence-keyed branch expansion independently of the center chapter. Each visible expanded
branch mounts up to 20 immediate occurrences. Previous and More traverse already loaded windows locally. More at
the retained frontier performs one native continuation read and preserves source order and first-reveal
deduplication. Empty and duplicate-only pages advance the supplied continuation without refill or discarding
visible rows. Collapse retains the branch's records, window, continuation and failure. Each initial expansion or
frontier Retry makes one bounded source read. Retry retains the exact cursor, selection and locale. A failed branch
keeps its visible rows and the chapter and checkpoint active. Keyboard pagination focuses the first new row or the
requesting branch's recovery control while the requester still owns focus. Populated single-page branches keep
the end marker for assistive technology and keyboard focus. Paged branches show it at the end of the
continuation. Pointer pagination scrolls a replacement window into view while preserving focus.

The route-owned contents visit retains revealed rows, branch expansion, first-reveal occurrence origins and cursor
operands, using O(revealed rows + explicitly opened branches) memory. Mounted outline rows scale with the visible
expanded branches, at most 20 per branch. The visit keeps one center chapter in memory.
Each chapter's canonical link and originating contents position use the page which actually revealed that occurrence;
reused body bytes never merge distinct placements. Selected state compares the publication, occurrence and exact
body. A direct chapter entry shows only its admitted current chapter and bounded ancestors until an explicit
**Expand outline** request reveals the root without replacing the body. Ordinary chapter/contents navigation may retain the outline; Back/Forward still prepares admission
and rereads the exact URL. The compatibility coordinate window retains at most eight observed predecessor operands;
it does not drive append or expansion. Failed/withheld admission, chooser entry, source retirement, publication/current release/structure, locale, session,
viewer/credential replacement, pagehide and departure discard all branches, pending reads and focus. A same-address
admission refresh starts a fresh outline. Late completions cannot populate a replacement owner.

Each catalogue host observation makes at most three native operations. Subject discovery makes one, with a
separate optional work preview for the mounted chooser. Each source
observation makes at most 32: chapter `7 + ancestors + changedRelease`, contents
`5 + parentProbe + ancestors + selectedResolves`. Each operation retains Content's own bounds: at most 40 consumer
rows per source page (native maximum 20), 24 ancestors and two neighbours. Body bytes are at most 2 MiB per
resolution. Consumer cursors allow 8,192 characters; native/route cursors allow 4,096. No private checkpoint enters
the retained outline or a public link.

Checkpoint transport costs one body-free metadata request on initial observation and one after each successful
save or clear. A later chapter open still performs its existing exact-body admission and canonical-byte verification.

`illustrative-source.ts` supplies labelled native-format examples through the actual mapper, exclusively for tests
and stories. It is never a production source. Story IDs remain `interfaces-hosted-book-reader` with named states
`nested-contents`, `exact-chapter`, `sparse-continuation`, `failed-page-recovery`, `moved-occurrence`,
`unavailable-navigation` and `retired-reading`. `multiple-contents-pages`, `nested-level-return` and
`failed-previous-retry` cover branch append, independent sibling restoration, frozen chapter return
and exact failed-page recovery; `saved-continue` and `independent-checkpoint-failure` cover checkpoint
presentation independently of the body. Review at 390px/1280px in light/dark and all eight locale globals.
The reading column keeps the shared reading measure, wrapping controls, focus rings and safe area spacing.
`long-contents` supplies 243 chapter occurrences through the same mapper, including multilingual labels, long
titles and unavailable entries. The mounted regression traverses all pages, returns locally and follows the final
chapter back to its exact native cursor.

Review stories opt into two parts and distinct multilingual chapters, including long titles, prose, a table and a
code block through the actual mapper and shared renderer. Regression fixtures retain their original small default.
The saved Continue example opens its exact saved occurrence. The checkpoint-unavailable example keeps an independent
unsaved progress edit under Review reading progress; Retry does not reset that edit. Checkpoint controls are the
same presentation used by the native owner, with explicitly local illustrative state. Main review stories remain
manual and stable; set the Storybook `readerJourney` parameter to `true` to run the retained interaction assertions.

### Storybook section coverage

The [Hosted Book Reader stories](../../stories/book/reader/hosted-book-reader.stories.tsx) use the original
observatory and harbor fiction in [illustrative-source.ts](illustrative-source.ts) and the synthetic exact
translation in [hosted-book-reader-fixtures.ts](../../stories/book/reader/hosted-book-reader-fixtures.ts).

| Section or state                                                                                                                                     | Mounted example                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Publication heading, breadcrumbs, chapter outline, Contents, reading column, chapter find, reading display, reading-position indicator and neighbors | `ReadingChapter` shows the ordinary signed-in opening. `OpeningChapter` shows a short first chapter. `OfflineChapter` renders a fictional download through the offline receiver. `ChapterReadingTools` exercises its controls. `ExactChapter` shows a distinct long multilingual chapter and display changes. `NestedContents`, `SparseContinuation`, `FailedPageRecovery`, `MovedOccurrence` and `UnavailableNavigation` exercise signed-out and unavailable navigation.                      |
| Document headings, concealed text, links, wide content and original-language text                                                                    | The first chapter supplies the outline, spoiler and link examples. The harbor and night chapters supply the table, long prose and code examples in the same renderer. `IndependentToolRecovery` starts with the short first chapter and switches to a separately hashed short French body.                                          |
| Named passage and cross-chapter return | `PassageBookmarks` saves in Dawn, opens from the same text in a different occurrence and returns to a different paragraph. It leaves the list open to repeat the visit. `PassageRecovery` keeps an unconfirmed save available to retry. Both use a simulated account and the installed device store. |
| Reading language, account and device passage bookmarks, saved position, discussion action and progress review                                        | `ChapterReadingTools` mounts the installed Reader controls and keeps drafts through close and reopen. `SavedContinue` opens and closes the saved-position panel and follows its link to the exact repeated chapter. `IndependentToolRecovery` shows a retained, withheld checkpoint and recovers a failed language list without disturbing the chapter. |
| Device download inventory                                                                                                                            | `DownloadedChapterRecovery` mounts the ordinary inventory against the installed host bridge interface with an original exact chapter. An unavailable list recovers on reopen. The ordinary browser Reader omits the inventory when `bridgeForNativeHost()` returns no bridge.                                                       |

The Reader's title and context contract is `BookChapterPage` in [source.ts](../../../../../packages/reader/src/source.ts).
That page carries the exact body, language, publication title and ancestors. It has no contributor, role, contributor URL,
rating or book-description projection. `ChapterReadingTools` and `ExactChapter` show that reading context. Credits and
public Book metadata belong to the Book detail owner. Discussion completion needs the current Subject/catalogue
association and exact body proof in [native-discussion.ts](native-discussion.ts). The fixture mounts the action and
leaves that destination unavailable. EPUB, print and native-download actions also depend on the optional
`epubExportHref`, `printHref` and `downloadHref`/host checks in [route.tsx](route.tsx). The component-level chapter
stories omit those route actions. The installed native offline journey remains the acceptance for actual downloads.

Branch disclosure and append selectors use buttons; exact chapter destinations remain canonical links. Superseded
replacing-page assertions now require retained siblings and rows, while exact-body and retirement assertions stay intact.

`book-checkpoint-recovery.stories.tsx` mounts the actual checkpoint component inside the shared Book reader with
installed native response shapes. Its named states are `saved`, `unknown-save`, `unknown-clear`, `failed-read` and
`replaced-visit`; all use locale globals and wrapping controls. These fixtures and interaction sources do not
claim native save/Continue, keyboard, phone/desktop visual or retirement acceptance; those remain verifier-owned.

`MultipleCataloguePages`, `SparseCatalogueContinuation`, `DirectCatalogueEntry`, `FailedCatalogueRetry` and
`SelectedCatalogueReturn` mount the real chooser/reader route composition with illustrative native-format responses.
Their local HTTP and Router seams retain only the explicit address, abort replaced reads and restore the HTTP seam
on unmount. These named stories add no native acceptance claim. The chooser regression source pins one bounded list
read per explicit traversal/retry/return, sparse Previous, first-page restart, modified links, exact frozen release
and chooser operands, keyboard/pointer focus, browser Back/Forward, failed selected admission and expired direct entry.
Coordinate cases pin the eight-predecessor bound, pending-render stability, scope replacement and 4,096-character URL
limits. Execution, mounted native catalogue-to-reader return, phone/desktop keyboard, theme and locale acceptance
remain verifier-owned; original complete Book acceptance remains open.

`tests/hosted-book-reader.test.tsx` retains original bounds, exact operands, reuse, sparse retry, move, focus,
keyboard/RTL, locale/viewer/session/source retirement and independent progress assertions. Extensions cover native
host observations, public-only selectors, canonical links in eight locales, the actual default file route and
bounded return through browser Back/Forward. The existing sparse Subject discovery case also pins exact title opt-in
operands on initial/continued/retried reads, one list request without point reads, escaped supplied titles,
absent/empty localized fallbacks, the HTTP title bound and unchanged link coordinates and cursor failures.
New assertions pin exact CAS save/get/clear,
withheld resume, response target mismatch, uncertain same-key retry, and retirement of late checkpoint reads.
Block-position assertions cover explicit visible-block save, exact retry/readback, nonzero native offsets, article
scoping, every exact coordinate, null/missing anchors, withheld targets, viewer retirement, user scrolling, once-only
restoration and the unchanged public resume URL. Assertions use explicitly illustrative native-format responses;
source assertions do not establish native admission or growth acceptance.

`tests/hosted-book-checkpoint.test.tsx` adds original-envelope/sender replay, exact CAS/body/position preservation,
separate read and changed-reading recovery, independent observed values, clear scope, focus and late read/write
retirement cases, including equal-value replacement and Strict Mode setup. The retained code-only reader regression
uses the action-specific save replay label; its original exact-anchor and native result assertions remain intact.

Worker source review is formatting/diff inspection. Web typing and runtime acceptance are deferred in this
source-only window. The dev verifier executes Web typing and the owning isolated runner: `bun run --cwd apps/web test tests/hosted-book-reader.test.tsx`.
The checkpoint recovery source has its separate focused command: `bun run --cwd apps/web test tests/hosted-book-checkpoint.test.tsx`. Mounted acceptance remains
deferred for explicit block save, reload and Library/Resume reopening in the exact
chapter, stale revision/digest/publication/occurrence, missing anchor and old null positions, a changed viewer during
the private read or restore frame, a withheld target, and scrolling while that read is pending. Verify that the
containing block is visible, focus stays unchanged during restoration, nonzero offsets survive readback, and no
private position appears in links. No browser, native, Storybook or broad suite runs in this source pass.
Integration then uses the existing Root seeded page-data/capture lane for native nested reading, moved exact links,
draft privacy,
progress/Continue and return. Served revision, native seed and actual phone/desktop light/dark evidence are
unverified here; source, typing, native execution, visual review and promotion remain separate.

Deferred transport acceptance: `hosted-book-reader.test.tsx` must prove zero body requests for Contents (including
selected and moved chapters) and route admission, and one exact body request per opened chapter with unchanged
byte/digest validation. Mounted native, browser, Storybook and broad checks run later in the dev verifier.

## One exact chapter on a native host

The existing `/${locale}/books/${id}/read` route accepts a local chapter only through the installed native bridge
and only with a canonical chapter link. Its query carries `view=chapter`, `release`, `occurrence`, either
`bodyDocument` or `bodyPost`, `bodyRevision`, `bodySha256` and optional `bodyLanguage`, in that order.
The offline offer, desktop admission and print offer use the same parser. The bridge reads `RezicsOfflineBook.readExactChapter({ href })` using the
canonical localized chapter address. It returns `{ state: 'online' }` for the normal Web path, or
`{ state: 'offline', manifest }` for a device read. A missing or incomplete device copy stays unavailable while
offline. The route does not fall back from an online refusal to an old copy.

The V1 manifest covers one original CC0 text chapter and carries explicit retention permission, the exact
Content publication and structure, the canonical document bytes and the owning author. For the isolated
acceptance fixture, its operator records the publisher's opt-in in the server's `NATIVE_OFFLINE_BOOK_OFFER`
binding as a JSON object with the canonical exact chapter `href` and its `authorId`, or as a pair of those objects
for two independently authorized chapters with distinct addresses. The mounted native reader shows Download chapter
for each configured exact address. An explicit click obtains one manifest after a fresh anonymous Content read verifies
the exact body, author and CC0 licence. The reader checks the bytes and digest before it calls
`RezicsOfflineBook.storeExactChapter({ href, manifest })`. An incomplete or failed transfer does not show a
successful download. Ordinary published reads supply no retention opt-in.

The same route supplies the saved document to the existing `HostedBookReader` source. Contents, neighbours, language discovery,
Discussion and server checkpoint writes require their live owners. An installed offline Reader with a current
signed-in session observation can explicitly retain a visible block for the current viewer and exact downloaded chapter.
After reconnect, the signed-in Subject reader compares that device position with the current server checkpoint.
Selecting a position can reveal its admitted block. Saving the device position uses the observed server revision
and the existing replay intent. Confirming the server choice releases only the observed local position revision
and follows the existing exact resume link when the server checkpoint points to a different chapter.
Removing the copy is an explicit native operation. Once confirmed, it retires the visible local source.

The mounted acceptance publishes one original, explicitly permitted fixture through the native Hosted API,
downloads it from the reader, then reopens that exact chapter in the already mounted Web app after disconnect.
This contract covers a warm app instance. A packaged cold launch also requires locally available Web bootstrap
and matching assets, which the native bundle owns.

Electron uses the same packaged bootstrap and inventory in a dedicated offline renderer. Hosted chapter
navigation retains the TanStack route and current Website authority. Desktop binds the library to the
serving origin and the account confirmed by its own persistent Website session. The native download
operation obtains the existing exact offer directly. The offline view serves the retained exact chapter
after checking the same session binding and file integrity. Its library omits damaged records. A confirmed
signed-out session has its own library. Origin and account changes retire access to the previous scope.

The Website supplies Atlas rendering and manuscript Subject reads through `HostedBookReader`. Its
`BookReaderSurface` and the document body in `threads/reading-body.tsx` also run in the packaged reader.
Keep server functions and interactive thread boards in their online callers. The standalone library reads
once on entry. Inside a chapter, opening Downloaded chapters requests the list. Each link names both the
chapter and publication and **More actions** reveals removal for that row. A failed removal leaves the
link available. The exact address remains the sole selection and removal key.
