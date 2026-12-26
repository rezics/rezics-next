# Resolve a reading address and retire old content

[Hosted Book reader](README.md)

Resolve the signed-in reader and public Content disclosure independently.
Selections identify the exact chapter an address requests. Only a successful
read can establish what the current viewer may receive.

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

### Choose a publication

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

### Request titles and exact metadata

`readHostedBookVisit` prepares the native Web
session, reads the current publication with the installed generated catalogue operation, resolves any frozen
release and selected occurrence, and produces `NativeHostedBookAdmission` for this visit. An omitted or empty
catalogue title uses the localized Book title; it does not refuse an otherwise readable chapter. Credentials never enter URLs or
loader data. Missing native origin never falls back to Web's development fixtures.

Subject discovery opts into native list titles independently of point admission. Its strict HTTP decoder
accepts an optional string of at most 512 characters through the generated page type. Validated items omit an
undefined title while preserving every other field, matching the generated exact optional property. Each nonempty admitted title
is ordinary escaped link text describing the current admitted public opening, not a frozen historical title;
an omitted or empty title uses the existing localized numbered publication label. Supplied order, exact destinations
and wrapping link targets stay unchanged. Every explicit page is one list request of at most 20 rows with no per-Book
metadata/body reads, refill or hydration. Native cursors bind the title opt-in; an incompatible cursor keeps changed-state
recovery with its original operands, rather than changing query mode or becoming an empty page.

The existing current-publication admission GET separately opts into `includeTitle: '1'`. Its strict point
response decoder accepts an optional string of at most 512 characters, matching Content; the private reader input
retains that bound. The admitted label describes the currently public opening even for a frozen historical
selection. Only that admission supplies the display label; omitted or empty labels use the current localized
fallback, with no inference from the URL, draft, chapter body or previous visit. Frozen coordinates, current-access
rechecks, header composition and request counts stay unchanged. Neither receiver infers titles from IDs, a draft,
previous visit, URL or chapter. Occurrence titles are bounded to 256 characters.

### Parse a chapter link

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

### Handle a retired or moved chapter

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

## Source and retirement

`source.ts` defines the typed consumer projection. Each mounted explicit open, scroll request, More, Retry or return makes one
`source.read({ address, locale, limit: 40, ancestorLimit: 24 }, signal)` observation. The route first makes one bounded
host observation: current publication, optionally frozen publication, optionally the selected occurrence. It does
not download contents or descendants. No prefetch, refill, per-row hydration or unrevealed tree index is retained.

A publication identifies native catalogue, frozen source structure and separate publication release. A chapter
selects an occurrence and its exact source, revision and digest. Contents preserves native order and container/body/unavailable
slots. Sparse or empty windows can continue. Expand reveals one immediate branch page in place; More appends
one page to that branch. Failure retries its exact original parent/cursor/selection without hiding retained
rows or another branch.
Pages separately report current release/structure, bounded ancestors and previous/next. Known ends and unavailable
navigation remain different states. Returning to contents retains the exact selection and focuses its row when
present, otherwise the heading. A moved selection retains its exact chapter return. The current-location control
only opens a branch within the same publication. The [current publication actions](contents.md#chapter-body-languages)
stay separate from frozen navigation.

`native-api.ts` calls the generated `KernelClient.hostedCatalogues` catalogue, children, occurrence and navigation
operations, including occurrence metadata. Response types derive from those operations; runtime schemas validate external responses. Canonical
bytes are decoded, digest-checked and passed to the existing Document validator. The [Content owner](../../../../../services/kernel/src/content/hosted-chapters.md)
owns release immutability, unavailable slots, cursor binding, target admission and native limits. Each private BFF
read prepares the real session and checks that it still matches the admitted anonymous/session subject.

Occurrence, Contents, navigation and checkpoint metadata accept exact nonnegative
safe-integer positions through `Number.MAX_SAFE_INTEGER`, including 512.
[Studio’s full outline](../../studio/book-structure.md) limits replacement input
to 0–511. Keep that write bound separate from a reader’s position or document
offset. Each decoder verifies its own input. Check native admission independently
of decoder fixtures.

The route supplies a fresh `NativeHostedBookAdmissionSource` for every loader observation; synchronous replacement
retires the former reader. Other hosts must likewise replace their snapshot and notify on publication, current
structure/target or prepared-viewer replacement, including equal-value and A/B/A replacements. Source, session,
route, locale and admission replacement remove body, rows, return state and pending focus. Advisory abort is backed
by visit/connection/request checks before dispatch, completion and focus. A pagehide retires the visit; deliberate
reopen refreshes its native host admission. Explicit source reads check current release/structure and target access;
there is no background access polling or claim of a native cross-request transaction.

Route selection, Contents selection, parents, ancestors and historical currentness use the generated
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
