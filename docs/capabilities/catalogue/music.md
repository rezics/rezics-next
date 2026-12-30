# Albums, recordings, places and performances

A track can name a composition or an exact recording. Compare the album’s list with the pressing’s actual
order, then inspect the performer on that recording. These questions can be answered from the index before
audio is available.

[Catalogue guide](README.md) · [Source coverage](sources.md#citation-coverage) · [Correct a credit](relationships.md#add-an-artist-or-correct-a-credit) · [Screen profiles](screen.md)

## Find and deliver open music

The [reader and contributor journey](../../products/guides/music-and-screen.md#find-music-for-a-new-scene)
uses the [shared choice client](../../../packages/client/src/subject-choice.ts). A recording or an
audio asset version can supply the selected [About evidence](../search/conditions.md#search-introductions).
Use the [scene vocabulary](../../../packages/operations/subject-choice.md) for human and agent classification.
A preferred term expands recall. Only the current reader can request a model ordering.

A scene request reads one native window of at most 12 Subjects and resolves that window in one
[hosted music operation](../../../services/kernel/src/content/music/operations.md).
A recording resolves to its current published rendition. A version resolves only to that version.
Enforce loop, tempo and license again on that one result. Collapse duplicate submission IDs
within the page. Preserve the native continuation even if every candidate was withheld.

With no scene criteria the player uses one published queue window of up to 20 entries.
A catalogue reader with listening access resolves one group of up to 20 visible track positions.
Repeated positions retain their own place. A listener explicitly advances to later groups.
Only the chosen file and subsequent playback positions fetch bytes. Stop transfers and release
audio when the document leaves or the reader session changes. Review playback ends with the queue.
For decoded audio up to 160 MiB, the Web Audio source uses the file rate and the exclusive
end frame. Larger tracks and devices without a compatible AudioContext use browser media
playback. Its repeat boundary is approximate. The original frame values remain in the export.
The [command examples](../../../examples/assets/README.md#find-music-for-a-scene) use the same
digest, immutable asset version, license, credit and continuation contracts.

## Trace a scene to an edition

In **Works and parts**, select **Music used**. Compare the supplied time, scene, version,
role and credit on each occurrence. Two cuts can give different answers at the same time.
Open **Citations** on the placement. Liner notes can identify a recording without
confirming its use in a scene. A composition, album or edition leaves the specific recording unresolved.
Open a recording to check its performers and [other uses](#find-another-scene). [Evidence and alternatives](../../research/index/recordings-and-copies.md#from-an-episode-to-a-pressing)

Under **Albums and releases**, album rows describe the work. On an edition row,
**Check edition** rereads the chosen release. Display its identifiers only if the reader,
Context, definitions and admitted forward track statement still match this recording or
composition. An absent, changed or withheld statement leaves the check unavailable.
**Find this track on the edition** follows that exact statement. If the first page has
another occurrence of the same recording, use Next page. Keep checking the selected
statement against the pinned release revision and definitions until found, or until the
reader switches relationships or inspects another track. A changed observation requires a
fresh visit. Use [Copies](../library/copies.md) on the chosen edition for private holdings.
The metadata path needs no audio or media entitlement.

The [scene example](../../../apps/web/src/stories/subjects/music/music-showcase.stories.tsx)
puts a composition and a live recording at 04:12 in different cuts. The closing credits
repeat the take on the second page. One download lists it at positions 1 and 21.
A return to the episode addresses the original cue and window, subject to a fresh read.

## Find another scene

On a Recording overview, **Where this recording is used** shows the first three
visible placements. Expand the page to see all its uses and reach the next page.
Read the scene, cut and time together. **Citations** belongs to this placement.
Only a link to this recording qualifies. A track with the same name or a link to
the composition cannot supply a missing credit. [Comparison and counterexample](../../research/product-visits/scenetrace.md)

Open the work title to find **Selected cue** in **Music used**. Match the work,
statement and recording on the current page. If the occurrence is later, choose
the next page number. A hidden or changed cue can remain unavailable. Never reveal a
spoiler to find a match. Return to the recording to compare another use. The
original scene return survives when both visits fit the bounded Subject address.
Retry an interrupted relation page at the same cursor. Start again for a changed
reading. A successful empty window says only what is visible there.

### Lookup cost

Previously an inverse use opened the work without locating the occurrence. The
[scene list](../../../apps/web/src/features/catalogue/music-scenes.tsx) starts one existing
connection read on a Recording overview with the admitted inverse. Each direction
checks the Subject and definitions and reads a single 12-row, 1 MiB links or relations
window. Cue 13 requires an explicit next read. Compare at most 12 rows per page and
keep at most eight visited addresses. Opening a work starts its own forward stream.
No scans by title, per-row reads or automatic page walks.

Each inverse album or edition listing uses a 20-row links window with eight previous
addresses. Checking a row adds one Subject overview read and keeps at most three checks
open on this page. A fourth replaces the oldest. No sibling editions are prefetched.
Each requested [release window](#music-edition-cost) checks a single holder and statement
against its current rows. The inverse cursor never becomes a forward cursor. Neither
list scans other pages to find a match.

## Keep a cue sheet

Choose **Keep in tab** beside an occurrence in **Music used** or **Where this
recording is used**. Open **Cue sheet** in either list to revisit up to six
credits in selection order. Two uses of one recording stay separate. Read their
times, versions and citations before opening either title. The sheet flags a
shared recording ID and distinguishes different recordings with identical titles.
A composition can stay on the sheet while the recording remains unknown.
Open an identified recording
to [check its releases](#trace-a-scene-to-an-edition). [Worked comparison](../../research/product-visits/cuesheet.md)

Opening the sheet or retrying checks each distinct selected window once, in
sequence. The [per-window bounds](#lookup-cost) apply, with at most six reads
and no automatic continuation. A changed page requires **Use current credit**
for the same holder, statement and target. A missing, hidden or unreadable credit
keeps a removable position without prior details. Retry or return to the list to
choose a different entry. Restart the current list if its own page changed during
review. **Remove** affects only this selection.

Only explicit choices write to tab session storage, scoped by reader or guest,
Context, Realm, language and definitions. The sheet keeps identifiers, direction,
reading, page number and optional cursor. It stores no labels, evidence or
spoiler reveals. If tab storage is blocked the list still works without saving changes.

### Update a saved location

**Retry** checks the saved pages. If a credit has moved, close the sheet and
browse the current list. Choose **Start again** if the list changed. At the
exact credit, open **Update cue** with its sheet number. Check the time, cut,
citation and proposed page. **Cancel** keeps the old location. **Use this page**
changes where that cue opens and keeps its place in the sheet, even at six entries.
Reopen the sheet to follow the credit. [Why the slot matters](../../research/product-visits/creditmove.md)

Confirmation reads only the proposed page once under the current reader and
catalogue scope. Require the same visible holder, statement and target, a unique
match, the displayed reading and an unchanged tab selection. A hidden, ambiguous,
changed or unavailable result leaves the selection alone. A new statement needs
its own choice. No search by time or title and no automatic page walk.

### Export a reader cue sheet

Open **Cue sheet** and choose **Preview text**. The file follows the selection
order, including repeated works and uses. Read each time with its cut.
Each repeated recording refers back to its first included cue.
A changed credit needs **Use current credit** to include its details. A changed
or missing credit otherwise keeps its number with a gap. At least one credit
must be available. **Back to credits** returns to the sources and saved locations.

**Check and download .txt** rechecks the same saved windows once more, within
the [same limits](#lookup-cost). A change to the selection or preview stops
the transfer. Inspect the current sheet and preview it again. If another view
changed the tab selection, **Reload cue sheet** reads the saved order and
checks those credits again. Closing the sheet cancels a pending check.
The browser handles the download.

The [text formatter](../../../apps/web/src/features/catalogue/music-sheet-text.ts)
includes work and music labels and kinds, listed times, scene and version,
position, use and credited name when supplied. Citation groups keep names,
pages and public web hostnames. Other citation details are marked as omitted.
The file contains no catalogue navigation state. It is a reader selection
with no inferred duration, rights information or media. The UTF-8 preview and
download share a 64 KiB limit. A larger selection needs fewer cues.
[Why the review can stop a download](../../research/product-visits/cuepaper.md)

## Imported albums and their editions

Use the [imported profile rules](imports.md#imported-music-and-screen-profiles) to distinguish
provider evidence from a decision to accept a fact.

Type3 imports identify a MusicAlbum. Free-form track notes alone cannot identify a particular release or recording.
An album can directly list known works and recordings through ordered `schema:track` statements.
A release can supply a different sequence. Both use the shared catalogue editor for contributions.
MusicAlbum, MusicRelease and MusicRecording support private physical and digital Copies on the
selected identity. Only a physical MusicRelease copy with explicit support can carry
[separate disc and packaging grades](../library/copies.md#physical-copy-condition).
Listening progress and entry states
remain unavailable. An album overview offers admitted inverse `schema:releaseOf` editions as destinations.
Readers can check up to three editions on the current page without leaving the album. Each check reads only the
chosen edition. Require the same viewer, Context, definition release and visible album statement before presenting
format, date, catalogue number, label or any admitted region. A number beside a duplicate name distinguishes options on this
page only. The edition opens in the same tab with its Context and Realm and a return to the album.
The edition page defaults to the admitted `schema:track` window; listing-occurrence Concepts distinguish repeated recording slots and
medium identity stays unpublished. An ordinary Subject Recording destination
is available when its distinct type and fields are admitted by that subject's pinned immutable definition release.

An album reader can choose an edition before reading the full credits. Each pressing has its own destination.
The edition keeps its format and date beside its album relationship. Album contents and music releases share
[listing rows](../../../apps/web/src/features/catalogue/music-listing-row.tsx). Show supplied positions and slot labels
in native order, including gaps and repeated recordings. Leave an absent position blank. A withheld summary
offers no inspection, identifier or link. One action opens the exact occurrence under its row. Escape returns
to its control. On phones the action wraps below the title. Recording facts keep their own qualified credits
and statement return. Album correction section controls move focus within the mounted editor, preserving
drafts and review state. Opening Global from a public reading keeps the original return link mounted.
Keyboard activation moves focus to that link before the choice disappears. Pointer activation leaves focus alone.

Correction uses the existing album and screen editors: an explicit proposal, native candidate review, and a current
reread of the same subject. Empty, loading, denied, stale and unavailable readings keep useful copy and a bounded retry;
retry never creates. A contributor list previews the credits view.

Admitted public containment is independently readable through the [album contents owner](../../../apps/web/src/features/catalogue/album-track-reader/README.md).

## Compare a recording across pressings

On an album, use **Check edition** on the pressings in hand. **Compare recordings**
opens one edition’s track page. Choose a recording to see its visible positions on
each checked edition. **Change recording** starts another choice. Closing the source
edition or leaving the album page clears the comparison. Each match opens the
[exact listing](#read-a-music-edition) with its citations and a return to the album.
The number is the supplied position in the release. A slot label may quote a printed
disc and track. Verify that claim against the source before identifying the pressing.
[Two examples where identifiers alone fail](../../research/product-visits/pressings.md)

With access to **Your copies of this edition**, follow the selected edition to its
[private inventory](../library/copies.md#open-and-compare-the-right-copies).
Review a holding or add one there. Album, recording and sibling copies stay separate.

### Comparison cost

Choosing a recording checks at most three open editions. Each uses one
[music edition window](#music-edition-cost), retaining at most eight prior addresses
and one current page per edition. Entry 21 requires Next page on that edition.
Match visible recording IDs across at most 60 rows, retaining separate links for
every occurrence. Retry rereads the requested address. A changed revision, definition
or album relationship retires that check. No private inventory is prefetched.

## Compare two track lists

On the album, use **Check edition** and choose **Compare track lists** on
the first pressing. Use **Next page** if needed. Check another pressing and
choose **Compare with**. Each side must be a distinct release. A second
listing of the same release cannot fill the other side.
[Two pressings across a page boundary](../../research/product-visits/twoeditions.md)

Away from the chosen row, use **Show in list** beside the edition to reopen
its position. **Clear selection** drops a single choice. Turning edition
pages keeps the track comparison and its filters. If an edition or its
album statement changes or disappears, check the editions again.

Use **Edition order** to read each list as supplied. In the aligned view the
first appearance of each recording sets its group. New groups from the
second list follow at the end.
**Differences only** keeps repeats and uncertain entries for review.

Match only exact recording IDs. The supplied name (`wdt:P1932`) takes priority
over the recording label. If each list has one otherwise unmatched recording
with the same title and a single appearance, compare them side by side with
the different IDs marked. An unnumbered entry keeps its page label. A link
to a composition leaves the recording open. Follow each occurrence to check
the statement, citation and available correction on its own edition.
[Worked example and alternatives](../../research/product-visits/trackorder.md)

Use **Load more tracks** on either side. Results are provisional until both
visible streams end with current indexes and no known gaps. A count or an
empty list cannot establish what the physical release contains. Retry the
interrupted page in place. Closing either selected edition check, choosing
a recording comparison or leaving the album discards the comparison.

### Find and check a track

In **Compare track lists**, enter a title, a disc label or a position. A phrase
can match the printed title, the target label or the supplied placement.
**Disc 2** and **Track 2** ask different questions. The counts cover direct
matches in the visible data before grouping or filtering differences. A matching
group keeps the other occurrences beside it. Switch to **Edition order** to see
only the matching entries in their own order.

Search further on either edition. Stop at the next page with a match or after
five pages. Repeat while there is more to read. A zero count on a partial
list leaves the question open. A page or row number supplied for navigation
never counts as a position.

Choose **Check** beside one occurrence per edition. Compare the printed
placement and citations with the recording duration. The recording can
appear several times. Only the ID comparison tells you whether the links
refer to the same recording. The duration belongs to that recording and
cannot confirm the length of the track on this pressing.
[Two decisions using the same lists](../../research/product-visits/disctrack.md)

The checks stay in place as you search. **Show in list** returns to the exact
row and clears filters if they hide it. **Hide details** or Escape inside a check
also removes that selection. Escape in a populated search field clears it.
Elsewhere in the list Escape closes the comparison.

### Check a track source and return

Open the title in a checked track or either list. Read the edition number,
placement, source qualifiers and each citation together. **Technical details**
identifies the holder, track statement and target. Use **Back to comparison**
or Escape to return to the title. Both checks, the query, the view and the
pages already read stay in place. Opening a second occurrence to check its
evidence leaves the first selection intact.
[Two appearances on one reissue](../../research/product-visits/trackback.md)

If the evidence read fails, retry that page or return. A readable track may have
no citation. Neither case identifies another occurrence as a substitute. A changed
or withheld listing retires the edition check.

For the full reader, use **Open this track in the edition**. This leaves the
comparison. The edition can open the recording or an available correction.
Its return link starts a fresh album visit. The comparison title keeps that
same exact edition address for copying or opening separately.

### Track list cost

The [edition list](../../../apps/web/src/features/catalogue/music-edition-rows.tsx)
keeps one page of up to 20 memberships. Each of two choices retains its
release and membership IDs, pinned revision and definitions, visible label
and origin with at most eight previous addresses. Returning to a choice
reads its page directly and reopens the matching checks. The album visit
holds these choices in memory. No earlier pages are scanned.

The [comparison](../../../apps/web/src/features/catalogue/music-release-reader/track-comparison.tsx)
requests one [edition window](#music-edition-cost) per side initially and one
on explicit continuation or retry. Keep up to 50 windows of compact occurrence
data per edition (1,000 entries, 4 MiB serialized, plus bounded cursors).
At the limit the result stays partial. The edition link opens its first
uncompared window. Never retain prior response bodies. Recheck the selected album
statement, Context, revision and definitions on every page. Retire a changed
check, duplicate occurrence or cursor cycle. Grouping and title checks use
maps over the loaded entries, linear in their number and text size per render.
Typing a phrase of up to 128 characters makes no request. Explicit further
search reads at most five successive windows on one side, stopping on a hit,
failure, changed query or limit. Retry reads only the interrupted window.

Each [track check](../../../apps/web/src/features/catalogue/music-release-reader/track-check.tsx)
rereads one exact edition window and verifies the disclosed statement, target
and listing. An exact recording adds one [Recording overview](#recording-cost)
under the same reader, Context, Realm and definitions. At most two such checks
stay mounted.

The [source inspector](../../../apps/web/src/features/catalogue/music-release-reader/track-inspector.tsx)
adds at most one active edition window. Opening or retrying it rereads only
the selected cursor and applies the same checks, without a recording lookup.
Closing it makes no request. The comparison stays in memory on the album.
No search text or comparison state enters storage or the edition address.
No duration matching, automatic lookups for every track or inventory reads.

## Read a music edition

The [music release reader](../../../apps/web/src/features/catalogue/music-release-reader/README.md)
requires a released `schema:MusicRelease` or descendant. Labels and provider codes cannot establish
that identity. `MusicReleaseOverview` uses the Subject ID, Context, Realm, locale and reader observation.
As on file pages, pass `viewer` (state and `statementPropose`) alongside native Access `actions`.
Generic facts and correction follow current advice.

Check the album relationship, catalogue number, label, date, duration (`schema:duration`) and
format (`wdt:P437`) against the edition. Distinguish TBA, partial dates, absence and unsupported
fields. The [current definitions](../../../packages/definitions/release/rezics.json) omit region
on this Type. Read ordered `schema:track` compositions and recordings. The `wdt:P642` Concept
identifies a repeated slot. Disc or side membership needs a released `rezics:MusicMedium` and
membership relation. Neither is published.

One disclosure opens the track evidence. Withheld summaries hide labels, destinations and
assertion IDs. Following a track preserves Context, Realm, stream, cursor and row focus on return.

### Music edition cost

One window costs at most four reads for the Subject, active pointer, immutable Release and
one 20-row association page. No target hydration or writes. The
[reader limits](../../../apps/web/src/features/catalogue/music-release-reader/README.md#cost)
cover bytes, retention and invalidation on authority or observation changes.

## Read a Recording

On a `schema:MusicRecording` Subject, check the disclosed duration, version and performer,
composition and release associations against its pinned definitions. Keep direction,
role, time, target and exact statement focus with each association. The Subject address
allows one validated nested `via` return. Unsupported vocabulary retains Facts and correction.
A private Copy of the recording can name a platform independently of album or release Copies.

### Recording cost

Recording facts require the Subject and its immutable definitions. The [edition list](#lookup-cost)
rereads both before its links window. Continue other windows through Relations. No provider or
playback requests are needed.

## Create and correct an album

Choose **Create album** at `/{locale}/catalogue/album` or, on an album reader or compact
work frame, **Contribute → Edit album profile** at `/{locale}/subjects/{id}/{slug}/album`.
Both private, noindex pages target the `schema:MusicAlbum` work. Keep the exact Subject ID
across slug corrections and the full signed-out return address. A different ID stops editing.
A direct Album visit opens Global. A [public entry](#review-corrections-on-the-selected-album)
requires an explicit Global choice.

The active definitions supply controls, metadata language and fallback attribution.
Separate dates and scalar details, relations, classifications and authored text.
Publication date is optional. Names, descriptions and aliases retain their languages.
Use the [terms editor](names.md#multilingual-subject-terms) and check its native writer
availability. A `schema:name` proposal leaves title maps unchanged.

### Confirm the new album

The private BFF returns session identity and Global `subject.create` eligibility separately
from definitions, suggestions and edition disclosure. Distinguish guest, refusal and failed
observation. Preserve drafts through observation failure and allow edits while eligibility is pending. Creating requires current
permission and review of this exact work. Editing or returning to the form retires review.
Discard late responses after viewer, locale, route or editor replacement.

Validate native Subject input before the session BFF sends `POST /v1/subjects`. The command
reauthorizes at execution. Send only entered terms and selected assertions, qualifiers and
citations. Omit ingestion Source metadata and default assertions. After acknowledgement keep
the returned UUID. If reading fails, retry that identity without another write.
[Recover an uncertain command](#create-a-musicalbum-work) with its original key and bytes.

Use shared scalar, target search and relation controls. A `schema:contributor` credit links
a person or organization. Qualifiers can supply credited name, role Concept, position string
and a story arc as the part. A track is ineligible. `wdt:P361` has no order qualifier.
Use the separate series relationship and its position for series membership.

### Track lists and edition links

Use the [part editor](../../../apps/web/src/features/catalogue/catalogue-part-editor.tsx) from the holder
for a [catalogue placement](../../../packages/definitions/docs/works.md#catalogue-parts). Verify the holder
Type, current definition and target before proposing. Order belongs to each placement. Select an
occurrence Concept to distinguish a repeated target. A person with a physical copy can cite the work
and enter the exact source location they checked. A URL is optional. Save a missing identity, choose
it explicitly on return and review the proposed relationship separately. The proposal grants no access
and does not select the assertion publicly.

From a parent, a release or version creation link supplies a suggested parent, child Type and forward
property. Read both descriptors again, check that they share a current release and admit that target,
and present the relationship as an editable initial fact. The contributor can review it before creation.

The initial classification picker is native; correction reuses the shared item-value control for
admitted classification fields, with independent drafts and the ordinary candidate review.
Album classification correction keeps that private holder mounted while a current reading is missing or every
admitted classification field is withdrawn, then recovers compatible drafts and citations under the newly
admitted reading. Withdrawn assertions remain visible for reconciliation; sealed unknown commands keep their
original sender, credentials, key and operands. A hidden reading does not construct a review session.
Creation readback and this correction holder stay independent.

### Plan a track list

On an existing MusicRelease, open **Add track** in Global. Before entering anything, choose **Plan track list**.
This option requires the current track definition and permission to propose on that pressing. Check the
edition name and identifier against your booklet. The worksheet holds up to 32 entries during this visit.

1. Enter a position from 1 to 9999, choose the exact recording or composition, and identify the line or
   page on that edition’s track list. For a repeated track choose a placement Concept even on its first use.
   **Stage track** puts the entry in numerical order. Gaps are fine.
2. Use **Repeat track** on a keyed entry to keep only the target. Supply a fresh position, a different
   placement Concept and the second source location. If the first entry is still a draft without a placement,
   edit it first. A printed number alone cannot distinguish two appearances of the same recording.
3. Choose **Review this change** for one row. Verify the full target and placement identifiers and the
   edition being cited. **Submit proposal** sends only this entry for review. Check the receipt on that row.
   Continue with any other row independently. **Retry confirmation** keeps the original request intact.

The worksheet checks duplicates within the plan and reads the exact candidate slot during review. It does
not survey every position on the release. For an occupied slot inspect the existing relation. For a changed
target edit the choice and review it again. Use **Single track** when there is no unfinished work to return
to the regular editor, including for other kinds of evidence. Leaving the worksheet ends the local plan.

### Review corrections on the selected album

Stage scalar fields together and handle each result separately. Use the qualified relation
editor for credits and the authored-text composer for an original summary with its own
language and licence. Preserve untouched languages, qualifiers and references. A blank
field cannot clear a value. Proposals await review even after aggregate submission.
Follow returned Subject and candidate IDs to the reader or review.

A public entry shows its address and resolved Context before mounting any correction.
Carry one closed origin descriptor of at most 2,048 encoded UTF-8 bytes without an
assertion locator. Only an explicit Global choice starts correction. Offer a fresh
Global visit if the origin is missing or unsupported. Use current FactField or relation
occurrences to identify assertions even when labels and values match. Existing candidate,
evidence and relation windows still apply.

On return reread the original public Subject or Realm. Restore focus only if Subject,
Context, locale, reader observation and released definitions still match.
[Mounted example](../../../apps/web/src/stories/catalogue/albums/album-current-visit.stories.tsx)
· [Entry, occurrence choice and return focus](../../../apps/web/tests/album-current-visit.test.tsx)

### Create a MusicAlbum work

- Touches: one current Global Context `subject.create` observation, independently bounded admitted MusicAlbum
  definitions, and existing target/suggestion readers.
- Bound: retain existing field, statement, qualifier, serialized-command and held-retry caps; no permission request
  per field or suggested identity, history scan or polling.
- Growth check: hold the parent action observation, admitted Type and initial-fact set fixed while unrelated grants,
  identities and history grow; charge native Access preparation for the create observation.

For invalid, denied or conflicting creation keep the command and draft for comparison.
Review a new attempt explicitly. For uncertain delivery replay the original POST with
the same key, bytes, Type and release, even after metadata expires. No new definitions
preflight precedes replay. Leave unknown rights unresolved. Infer no provider text,
covers or permissions.

[Payload cases](../../../apps/web/tests/catalogue-album-profile.test.ts) and
[Catalogue/Albums/Released Album Catalogue Editor](../../../apps/web/src/stories/catalogue/albums/catalogue-album-profile.stories.tsx)
use generated request helpers. The `pages-catalogue-released-album-catalogue-editor--`
stories use fictional responses, recorded definitions and empty `sourceRecords`.
Choose locale, 390 or 1280 width and light or dark theme through globals. Web owns
captures. Visual acceptance and native integration need separate evidence.

### Album fields and draft recovery

Map rejected indices against the submitted command to stable assertion rows and language
controls. Keep unknown addresses inspectable without a correction link. When metadata
expires, freeze private controls and show full assertion snapshots. Refresh restores
admitted fields. Retain withdrawn facts for deliberate removal. Keep uncertain retry and
created-reader recovery independent.

Confirm removal of populated initial facts, including a blank value with citations or
qualifiers. Confirm populated qualifiers separately and preserve selected summaries and
stable control identities. Cancel or Escape restores the trigger. After removal focus a
surviving control, qualifier or **Add qualifier**. Empty scaffolding can go immediately.
Apply current locks even to open confirmations. Sealed rows stay locked.

On correction reload hide current markup and suspend scalar and relation edits. Keep
drafts and unresolved proposals through failure. Resume and reopen review only after a
fresh read of the same Subject and Type. A withdrawn scalar command retains its read-only
assertion and exact per-holder retry with the original native writer. Refusal preserves
sealed intent. Only deliberate recovery moves focus to its result.

Confirm removal of populated or edited unsent corrections by stable draft identity.
Cancel or Escape preserves the assertion and restores focus. After removal focus the
retained source or a surviving correction control. Untouched empty additions may go
immediately under current reading and command locks.

Protect creation terms and added facts on navigation and browser unload. Blank extra
language rows alone stay clean. Correction and relation editors share departure handling.
Protect excluded changes and unresolved commands even during reading failure. **Stay**
keeps the full local state. **Leave** retires local recovery permanently without cancelling
native work. Pristine copies and confirmed results allow departure. Creation success
releases protection before the reader opens. Same-page review retains the editor.

## Read a music place, area, event or instrument

`schema:Place` and `schema:Event` are concrete generic identities; `schema:MusicVenue` and
`schema:MusicEvent` refine them; `schema:AdministrativeArea` is a Place; and Wikidata `wd:Q34379` identifies a
musical instrument. `wdt:P1303` qualifies the exact `schema:performer` statement that records instrument use. Shared
`schema:startDate` and `schema:endDate` live in the core catalogue with source-precision and calendar-preserving time
values. No Schema.org `MusicInstrument` Type is defined.

The dedicated MusicContext reader binds its result to the current admitted Subject, Type, Context, session and
definition release. It reads independently disclosed scalar facts from the public Subject and one selected native
relation page, capped at 20 rows. If the relation component fails after the Subject read succeeds, facts and their
sources remain visible while the selected relation window is marked unavailable and can be retried at the same
Context, stream and cursor. A completed empty page remains distinct from unavailable, denied, missing stream and
preparing. A failed continuation keeps only the previously admitted window for the same current Subject revision;
the failed cursor is retried against that original reader. Hidden endpoint or qualifier summaries omit their values
and links together. Coordinate strings remain unsupported evidence.

### Music Context requests and returns

Each initial visit, stream selection, continuation or retry checks the selected Context first,
including Global. The [music reader](../../../apps/web/src/features/catalogue/music-context-profile/index.ts)
uses one native Context GET. Denial, a mismatched Context or failure stops the operation before the
Subject and relation reads. Pass the returned session token into those reads. Cancellation stops later
stages. Keep the same Context and locale on supported links.

An ordinary visit without a Context uses Global. The reader accepts no Realm selector. Explain the
unsupported selection and offer a separately named fresh Global reading when only Realm intent is
available. Never present the Global result as the requested Realm reading.

Music-context addresses retain only Context, the selected stream and its native cursor, plus one compatible immediate
public return or visit. The full encoded path and query stay within 32,768 UTF-8 bytes. Stream and cursor limits remain
128 and 8,192 characters. Native session tokens and response bodies stay in the in-memory reader lifetime. The existing
eight-entry Previous history stores cursors only and reacquires the selected Context on every visit.
A `returnTo` cannot point back to another music-context route; the single `via` visit carries only its immediate source.

A disclosed related Subject can open this reader with the same Context only when its current released Type is admitted.
Other targets are labeled as general Subject visits; if their destination cannot carry the selected Context, the reader
states that exact target/return is unsupported. Realm-bearing observations do not create target links that imply Realm
continuity. The current Global correction link stays Global-only. Each music-context operation retains one current
Subject read and at most one selected relation read limited by `MUSIC_CONTEXT_PAGE_CAP` (20 rows). The native relation
read uses its existing bounded related-summary batch for disclosed endpoints and item qualifiers; the reader adds no
per-row request, recursive traversal or write. Charge the Context, Subject and selected relation
responses at their native bounds. Retain only the accepted page and the eight cursor addresses.
A correction return carries the selected public stream and native cursor. Keep rows and session
tokens off the address.

## Create a place, event, area or instrument

`/{locale}/catalogue/music-context` creates one released place, music event, administrative area, or instrument. Generic
catalogue creation links to this localized entry. The page reads one successful active immutable release and offers
only actual Types admitted by the existing music-context classifier, including its emitted structural bases. An
unavailable definition read is an error; a release with no admitted Type shows that absence without inventing a
profile or seed.

The selected Type's exact emitted properties, datatypes, qualifiers, target restrictions, and multiplicities drive
initial fact controls. Native editors keep date precision and unknown values, exact relation-target UUIDs, quantities,
qualifiers, and independent reference groups. Untouched scaffolds are omitted. A reference group can be deliberately
reviewed and copied to at most 16 eligible local facts; the copy is independent evidence and grants no rights or
acceptance. Terms and aliases remain multilingual subject terms, separate from statement evidence.

The data language starts unset and must be chosen for each term row; route locale only selects interface wording.
Private term and fact drafts remain distinct by exact Type. A withdrawn fact stays visible until removed, while a
withdrawn Type remains available for deliberate whole-draft discard. The contributor reviews the prepared Type,
terms, facts, targets, ranks, qualifiers, and every evidence part before confirming. A changed release requires a new
review, and nested native feedback returns to its stable holder. The visit returns current Global Context `subject.create`
eligibility through the private BFF, independently of definition success, and consumes that shared observation in the
mounted controls. Guest, confirmed refusal and unavailable observation stay distinct; admitted Types remain readable when
creation is unavailable. A stale allowed observation is not an authorization bypass: fresh submission re-reads current
eligibility, and the native create command remains final. The BFF rechecks current admission and forwards the reviewed
item through ordinary native subject creation with current authority. Unknown delivery retries the same bytes and key;
after acknowledgement, recovery reads only the returned UUID. The ordinary subject reader supplies the exact public
identity. Creating a place, event, area, or instrument proposes no album, performer, venue, occurrence, membership,
personal ownership, Context, or account-setting relation.

Use the [place and event definitions](../../../packages/definitions/docs/relations.md#use-a-place-or-event) to identify the
released Types. The place and event Types include music venues and events. An instrument is a
`wd:Q34379` Subject. The [creator](../../../apps/web/src/features/catalogue/music-context-create.ts)
filters the actual active release, so an older or restricted release can offer fewer choices.
This visit adds no identity suggestion search and leaves the ordinary Subject reader in place.

### Prepare a music-context identity

- Touches: one successful active immutable release, one current Global Context `subject.create` observation, ordinary native subject POST, and one created-identity read.
- Bound: retain existing field, statement, qualifier, serialized-command and held-retry caps; no permission request per field or suggested identity, history scan or polling.
- Growth check: hold one released place, event, area or instrument Type and one parent action observation fixed while unrelated Types, grants and identities grow; charge native authority preparation with Access.
