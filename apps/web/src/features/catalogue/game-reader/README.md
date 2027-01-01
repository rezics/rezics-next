# Game works

`GameWork` places the title above a wide, shared image and video gallery. Its scrolling filmstrip selects
the current item. The artwork inspector supports zoom, image navigation, credits, suitability, retry and focus
return. Video playback requires a deliberate choice. The desktop navigation keeps its usual expanded
or collapsed state. Size the columns from the available page width after navigation.
Keep the optional one-sentence Summary with the title. With a gallery, group the cover, studio,
public score, Description, tags, form, platforms and first release date in the narrow column.
Keep the gallery and public Library status counts together in the wider column. On narrow screens this media
group follows the title and Summary.
Without a gallery, place the Description beside the cover and its actions where space permits. Let
it use the full width when there is no cover. Link the Details heading to the complete facts.
Keep the [Description](../../../../../../docs/capabilities/catalogue/sources.md#choose-a-supplied-work-synopsis)
and its language choices, expansion and retry independent of the Summary and About. A selected
About article never displaces the Description. Skip missing text without repeating another field.
Use one [Collections control](../../../library/subject-collection-journey.md#placement-on-subject-pages)
for playing state and lists. Show the saved state on that control.
The common review section owns personal ratings and the invitation to write a review.

A game classified as a visual novel keeps its `schema:VideoGame` identity. A selected `schema:genre` statement
points to the reviewed Visual novel Concept. A work can have several genres. Its Subject ID, game fields,
progress and destinations remain independent of changes to those genres.
The ordinary Subject overview admits game works through the current immutable Release.
It reuses Game field grouping, selected ranks and released labels, preserving every selected statement's qualifiers,
references and accepting digest. Explicit unknown, no-value, TBA and partial dates remain distinct. An absent admitted
date is named absent. Missing platform, engine, language or status configuration is unsupported, with existing Details
and Edit facts links; a source code never supplies a new concept or an inferred status.

The Releases directory reaches each game release through a disclosed inverse `schema:exampleOfWork`
assertion whose holder, statement, target and summary identities agree. Only the released Game Release type and its subtypes get
release navigation. Add-ons remain separate; platform/language combinations create no release, version or copy.
The explicit inverse `schema:exampleOfWork` window includes the current disclosed assertion even when it has no
qualifiers; navigation never depends on adding an incidental qualifier or relaxing target disclosure.
Release-specific facts remain on that release's ordinary Subject and existing `/release` companion. Existing
finite Relations and Credits views, generic facts and Game correction retain their owners.

Read genre tags from the Subject's pinned catalogue metadata and disclosed Concept labels. Show visible
developer credits near the title, falling back to the author when no developer is visible.

Follow Subjects and release companions in the current tab. Return to the admitted work or Contents page
with its Realm, holder, statement and optional native cursor. Reread that window before focusing the visible
membership. Keep spoiler consent out of the address. External play, download, store and evidence links keep
their hosts and open separately.

The mounted work page observes the existing session and exposure caches without starting another session read.
Decision: initial unknown session to signed-out or the source's matching reader, and undefined to the first prepared
spoiler setting, preserve the same work reading, optional-section state and pending release request. Until preferences
prepare, spoiler disclosure uses zero; closed spoiler gates unmount their evidence. The route's session serialization
is not a Game descriptor: the existing browser observation owns account and credential incarnation changes.
After preparation, observation replacement (including equal successful credentials), exposure loss/replacement,
source, reader, locale, Context, Realm, Type or deliberate spoiler-setting replacement retires current facts, cursors, pending results,
reveal consent and focus intent. The same retired source cannot revive after an authority transition. A replacement
source establishes a new observation. Refresh removes the prior reading; continuation removes its release window
before fetching but retains work facts on transport failure. Withheld readings remove both sections. Failed reads
retry their exact address and traversal intent. Native cursor refusal or a forward cycle offers an explicit
first-window restart. Opening Releases, Contents, package requirements or a selected comparison follows
up to three empty continuations under the same admission. Preserve explicit return addresses, the page
number and the previous useful address. Each read waits while hidden or offline. Previous rereads a successful address and restores its cycle checkpoint. More can then
revisit that page's successor. An absent next token never supplies a catalogue total. No edit, candidate selection, provider
login or private Library action occurs.

## Playing and getting a game

[External games](../../../../../../docs/capabilities/launcher/player-services.md) use three independent, multivalued URL facts.
Editors choose **Browser play URL** (`rezics:gamePlayUrl`), **Download URL** (`schema:downloadUrl`) or
**Store URL** (`rezics:gameStoreUrl`) when creating a game, or propose them through Edit facts.
A work holds links for the work. Put edition-specific links and the published `schema:softwareVersion` on the
exact game release (`wd:Q20631656`). Cite the relevant source on the statement and use ordinary candidate review.

In Contents, show the default external host beside the action before activation, including a single
download with no chooser. Keep same-host paths and ordinals visible when needed. The exact release
also shows its own default host. The catalogue supplies no price or purchase entitlement.

The [Subject Buy control](../../pages/overview.md#subject-purchase-entry-slot) lists admitted Store URLs with
the neutral Store label and their actual hosts. A matching structured channel keeps its Platform name and
the Store statement's source links. Standalone details and the release companion retain direct Store links.
Play and Download stay separate from Buy.

On the work, Contents presents Buy alongside Play and Download. The first admitted Play destination
is the default. Its menu shows all play channels including that default, their hosts and sources. Download
has a separate list. A work without a Contents destination keeps these actions in its overview body.
An exact release keeps its own version and download choices together. Correction retains the signed-in
release companion and its curated installation review. Each release reads only its own statements.
Show the destination host and any distinct HTTPS source hosts in the chooser. When an action has multiple choices on one host,
show their paths. Number identical paths in reading order, keeping queries and fragments out of the label.
Reading a public URL does not hydrate another edition, probe a network destination, execute software or change access.

Select the preferred rank before checking eligibility. Only unspoiled concrete statements accepted under
the holder’s own definition release can supply these actions. Independently require the reading’s catalogue
to admit the Type, property and datatype. An unrelated activation does not repin a holder. Keep historical or gated
values in the ordinary evidence path. Neither identity URLs, homepages, descriptions, gallery videos, nor a
work membership can supply a play, download or store action. Validate HTTPS again before rendering, keep the
parsed host and href together, and open the exact URL in a separate tab without an opener, referrer or appended
Realm. Source and reader replacement retire the controls with the mounted reading.

## Packages for one release

[Release choice](../../../../../../docs/capabilities/catalogue/games.md#choose-a-release-for-a-language-or-patch)
uses the overview’s existing release lifetime and pinned definitions. The first ambiguous case is two
same-title Windows releases with different listed languages. A package for the older release must
never contribute a language or a download to either row. In the routed Ferryman example, June lists
English. Open its separate Traditional Chinese pack 3.1 and check its 1.0 prerequisite. August lists
Traditional Chinese directly and has a font patch instead. Harbour Lights shows a controller patch and
a separate mod with no stated version constraint.

Opening the disclosure adds one native inverse `rezics:requires` read for the exact release and Context.
Only an admitted Package or PackageRelease holder with matching statement, target and labelled summary
can appear. Omit deprecated or gated statements and qualifiers other than literal
`rezics:versionConstraint` strings. Show the cited HTTPS hosts separately for the published game version
and each dependency. The unselected list reads no individual package records or story content.

Choose a second package beyond the first 20 results. Hold at most two distinct package IDs, their
exact dependency statements and page cursors. Each selection, successful page replacement with a
selection, or pair return checks each chosen occurrence again on its own inverse page. Only then
read that holder under the same Context. Match its type and accepted definition digest. If the
dependency appears in the forward preview, check its target and literal version constraints. If it
is absent, reject a known complete preview. An omitted total or a longer list leaves the
forward assertion unknown. Keep the exact disclosed inverse occurrence and current holder
available for comparison without citing that dependency or deciding its version. The result
carries only a label, requirement, public kind, language,
package version, visible direct prerequisite preview and their admitted citations. Omit qualified
scalar claims and leave missing values unknown. Only a current forward assertion can supply the
selected dependency’s citation. An older inverse source cannot replace a withdrawn citation.

Use [distribution’s external requirement](../../../../../../packages/distribution/SOLVER.md#selection-rules)
only for one cited constraint on that exact base, a single resolved and cited published game version
and caught-up pages. Show a version result for resolution or a definite version mismatch. Other
outcomes stay unknown. The comparison has no candidate pool or installed state and never follows
additional prerequisites automatically. Open and close cited rows independently across both holders.
When both previews are caught up, show the other holder’s citation beside each matching literal language tag.
A shared tag says nothing about platform support, translation coverage or compatibility.

**Also requires.** Keep the exact public target from the selected holder’s direct
`rezics:requires` preview. Only a labelled, admitted related record with no redirect can supply
the link. The literal constraint and its citations still belong to the originating statement.
Show a local availability notice if the public requirement has lost its target. Compare visible
names across both selections and show short references only for distinct targets with the same
name. No title lookup, recursive expansion or extra target requests. The ordinary Subject route
checks access when opened.

**Cost.** Each explicit list page costs one inverse read of at most 20 rows, 128 KiB each and
20 × 128 KiB + 64 KiB per response. Empty pages can advance. With both choices, at most four more
reads recheck the two inverse pages and two Subjects (2 MiB each). Each comparison result is capped
at 128 KiB. Projection is linear in the bounded input and output, independent of page depth.
Shortening references compares each colliding name’s targets with one another, at worst quadratic
in the number of same-name prerequisites within the two bounded previews.
Keep one list, two projections and eight previous addresses beside the current one. Each holds at most
one 4,096-character cursor and one [cycle checkpoint](../../../search/visited-pages.ts) of the same size.
Failure retires the page and permits retry. Forward cycles offer a fresh start.
Closing the list discards the mounted selection. Keep only the identities of open rows in opening
order. Recheck them against each current projection. Either package title carries the most recently
opened row that is still open and matches. The game return fragment can carry one distinct peer
slot and one optional statement address on either holder. It carries statement identity and
revision without text, language preference or source URLs. A source return reopens the current
cited statement. A prerequisite visit adds its target UUID and records the same locator on the
source history entry for ordinary Back. On return require the same holder, dependency occurrence,
statement, revision and current target before focusing its link. A changed or missing match
focuses a notice. Removing a holder clears only its rows. A failed choice can be retried or
removed independently.

## Subject preparation handoffs

Decision: Subject supplies undefined to Game for both absent preferences and the shared `defaultReader` sentinel;
the first actual zero or nonzero setting prepares the existing reading. Equal actual values retain it; a later
different value retires it. Mounted Subject regressions own this caller boundary as well as pending native windows,
selected edition inspection and disclosure.

Album facts use the same Subject page's installed immutable definitions immediately. The overview does not reread
the album profile. Its independent native Edition request retains current Subject, definitions and inverse
`schema:releaseOf` admission, and explicit Retry repeats that address. Undefined Edition data means preparing;
failure, unsupported configuration, an admitted empty window and rows remain distinct. Neither pending nor failed
Editions suppresses composed facts or supplies a catalogue total. Source, viewer, locale, Context or installed
definitions replacement retires the observation and its late results; a fresh page source establishes a new reading.
Track reading remains independent. Existing Album and Game stories remain the visual review surfaces.

`tests/subject-prepared-profile-mounts.test.tsx` reuses the typed Album/Game fixtures and the mounted Game harness
to pin these Subject handoffs, pending replies, exact Edition retry and observation retirement. Existing assertions in
`tests/game-reader-view.test.tsx` and `tests/subject-reading-composition.test.tsx` retain their behavior. Execution of
these integrated cases, typing, native admission and keyboard/disclosure review is deferred to the verifier.

Game dates consume shared time presentation plus release-fidelity's explicit TBA meaning. Only an absent calendar
uses the native Gregorian default; explicit non-Gregorian calendars stay unsupported. Signed years, precision,
timezone and uncertainty are shown even when the shared helper intentionally omits a structured date.

## Edition inspection and recovery

The edition list and its inspection keep the native inverse `schema:exampleOfWork` association separate from the
game release Subject. The panel identifies the holder, statement, property, work target and Game Release
type, and preserves the assertion's rank, qualifier values, references and historical marker. A missing assertion is
unavailable, not an empty set of qualifiers; a missing summary never supplies a title or destination. Repeated release
labels do not select another assertion. Inspection uses the exact admitted row object, and page replacement removes
it even when an equal response or the same row object returns. Spoiler hiding also hides its inspection.

The **Releases** disclosure and the full Releases view share one native finder per list. Title search
updates immediately. **Filters** opens a draft with platform and language first. Short groups offer
a quiet **All** choice and show a check on each restriction. A longer group uses a selector.
**Apply** commits the draft. Dismissal leaves the previous criteria in place. Remove one named choice
from the summary or open its overflow count to edit the full selection. **Clear** keeps the title
text. The title field also has its own clear action.

The finder applies the same criteria to each deliberate page turn, Previous and a retry in the same
reading. Its count covers the current page. A zero match and an empty page both keep their supplied
continuation. A deliberate **Filters** visit in the full directory also reads up to four later windows
in sequence. **Check more releases** continues by cursor. Only a compact block of choices survives.
A jump to a match must read that page again. Keep the page count, scope and incomplete evidence visible. A hidden membership
contributes no filter values. An absent related target keeps its selected ID with a page-local absence
message until a new card supplies its label. Changing the committed criteria or replacing the page closes
inspection and comparison.

Use the native inverse window for this workflow. The holder, membership statement, rank, qualifiers,
references and disclosure of missing fields belong to that window. A Search hit alone cannot supply them.
The compact Feed card puts the software release title beside its cover, platform and languages.
The full list shows publication facts below it. The menu puts the date first among the facts for
same-title releases. **Copy link** uses the release's public address without the originating
page or its criteria. Global releases can offer the shared save and share actions. **Inspect release
facts and corrections** opens the release companion in its disclosed Context. Only a visible,
identified release with a matching membership can offer this menu.

Back or the companion's source link can restore a same-tab inspection. The reader must still own the
same Work, Context, Realm, locale, reading and stream. Wait for reader preferences before requesting
the exact previous cursor. Recheck the holder and statement against the newly admitted rows. If the
statement has gone away, become gated or ceased to match, discard the saved criteria. Open the containing
disclosures and focus the currently visible title only while focus remains available. Copied links keep
their ordinary return address and carry no filter values.
Keep each admitted release title with its platform, language and date at the
supplied precision. Comparison exposes the release fields and names each field's evidence control.
Long labels and evidence wrap within the available column. The association opener toggles the adjacent
panel for that exact membership. Keep the same evidence disclosure mounted so its citations stay
open when the inspection closes. Keep comparison independent.
Expanding or inspecting adds no native reads. Browser review uses Enter and Space on the native summaries.
Storybook checks tab order and native click activation because synthetic key events omit that browser action.

[Page numbers](../../../../../../docs/design/lists.md#moving-through-a-list) reopen retained addresses
or follow the supplied continuation. Keep a copied cursor unnumbered when its rank is unknown.
The full list keeps the relation stream's sixteen most recent addresses, including the current one.
Choosing an earlier number reopens that address through the Subject route. Page one needs no token.
In the embedded disclosure, keyboard turns return focus to its summary unless the reader has moved on.

The embedded reader keeps at most eight accepted prior addresses, evicting the oldest first. A successful forward
read pushes an address. A successful earlier read trims the trail to that position. Pending and failed navigation do neither. Start requests
the first window and clears traversal metadata only after accepted success. Pending and failed addresses are named
separately from an accepted window. Retained work facts during continuation failure remain evidence of the live work
admission, not proof that the requested edition window succeeded. No former release row remains navigable.

After retirement, recovery reruns the installed current-Subject route loader without restoring transient
edition selection or reveal consent.

Decision: Game edition and evidence values render through the catalogue-owned `WorkReadingPort`. Page composition (`work-reading-binding.tsx`) binds the live `CandidateValue` adapter; the detail page does not import `pages/data`. Edition inspection, comparison and recovery are module-local render adapters over the existing window application.

`GameOverview` consumes that recovery through `router.invalidate({ sync: true })`; the installed Subject loader
fetches its stale-time-zero Subject query and supplies a new source. A matching result or repeated click cannot reset
the retired lease. While recovery fails or yields no new source, only safe unlabelled current Subject/Details routes
and an explicit reload remain. These preserve Realm and locale and confer no correction authority. Live admission
failures also retain deliberate Start and safe navigation. No query parameter claims URL/reload restoration.

Closing inspection restores its connected keyboard opener only from current panel interaction. New-tab return and
pending navigation completion respect later focus, key and pointer interaction. Replacement retires old destination
return intent; current keyboard navigation can still finish at the detail heading.

## HTTP admission and comparison recovery

The default Subject extension reuses its already planned inverse release window through `gameOverviewInitial`.
Composition and deliberate continuation share `gameReaderEditionPage` and its row, byte, identity and cursor bounds.
A malformed successful external response such as `{}`, a null row or an assertion missing its property/value
objects is unavailable, never an empty release catalogue. The shared HTTP receiver admits row and nested assertion
objects before reading their identities, so both composition and the dedicated detail page use the existing failure mapping.
Decision: admit the optional comparison's installed closed union at that HTTP seam; malformed or oversized comparison
facts become comparison-unavailable while independently valid work facts and release memberships remain usable.
Admission checks all native card fields, statement/evidence shapes and summary/cover credits without rewriting values,
and matches each card's Subject, Type and membership to its ordered admitted row. Native unavailable, available-empty,
missing, withheld and unsupported meanings stay distinct. The comparison Retry explicitly rereads that same native
page, including its cursor, through the existing window request fence; replacement retires pending results.
Retrying an accepted page is a revisit: it neither hits the forward cursor-cycle refusal nor pushes Previous again.
An unaccepted navigation failure keeps its original traversal intent when retried.
Admission costs O(N + K) for at most 20 memberships and the supplied facts within the comparison's 2 MiB cap, with
native field limits of 32 statements, 64 qualifiers, 32 references, 64 parts per reference and 64 KiB per field statement.
It adds no request, hydration or retained response history; membership assertions keep their existing row byte bound.
An initially unavailable release section retains admitted work facts and retries the first native window explicitly;
withheld or invalid admission still removes both sections. No former release destinations survive a failed retry.

## Cost

One deliberate window performs at most four generated native reads: Subject, active definitions pointer, its immutable
Release and one inverse links page limited to 20 rows. There is no target hydration, source adapter, search, automatic
refill or write. Release admission uses the existing definition reader's 4 MiB/1,024-Type limits; the Subject is bounded
to 2 MiB, each association to 128 KiB and the page to 20 × 128 KiB + 64 KiB. Oversized responses are unavailable,
not truncated into a different assertion. Cursors are opaque, at most 4,096 characters and cannot repeat themselves.
Duplicate or mismatched association identities are refused. Retention is one Subject, one immutable definition
observation, one 20-row window, eight previous addresses and one pending address, independent of
catalogue size. Each accepted address retains its bounded work address, an optional 4,096-character
cursor and at most one checkpoint cursor of the same size. Page turns preserve addresses and
discard retired rows. There is one accepted native edition page and one in-flight request.
An empty native page with a following token still offers **Next page**. Its count covers only that page. The server response is private/no-store.

The finder reads five fields per admitted row, sorts their distinct choices and uses the current
namesake group to shorten ambiguous IDs. One facet request retains up to four extra pages of scalar descriptors. Native page and field
limits apply separately to each read. The call stops on a cycle, loss of authorization or a failed page.
A title has at most 256 input characters. The return URL identifies the exact release and membership on the original cursor. A copied
return reopens that public window. If the release disappears, offer the list again and focus the
notice. A cached list can remount when the current projection arrives. Keep the handoff through that
refresh until another input or navigation. The router can hold one same-document return with its history
keys, scalar scope, membership IDs, the reader's bounded cursor history and chosen criteria.
A full-list Previous uses the same slot for its single route replacement. The new route must settle
under the original reader before it can apply those criteria. It retains no former labels, rows,
authority or disclosure consent. A return after in-place paging can add one read of the exact saved window under the
existing admission. A new reader or document starts fresh.

Examples use the actual bundled vocabulary and typed native response shapes, independently of native acceptance.
The wrapping, theme-token layout and existing controls apply at phone390/desktop1280, both themes and all locales.

## Routed product visit

`pages-library-games--main` shows the identity, gallery, synopsis and actions through ordinary application
routes. `pages-library-games--series` opens the three linked works on the North Quay series page.
`pages-library-games--game-release` opens an exact release with download destinations. The separate
`pages-catalogue-game-facts--work-facts` and adjacent examples isolate typed detail states.
`pages-library-visual-novel-detail--main` mounts the ordinary game route for The Ferryman’s Letters.
Its genre tags show Visual novel and Narrative adventure. Place **Choose a release** with Characters under the title when the work has a usable
release or an unresolved window. Hide a known empty release list. On Global entries, offer a package
lookup and a local Library chooser. Only Library knows which exact copies are present.
Browser Back restores the corresponding link unless the reader has moved on. The work shares the North Quay
setting, has an author and download, and makes no claim about a work platform. Contents retains admitted
downloads even without any authored parts. Omit the empty first stream when it is complete and the work
already supplies access. Failures and sparse pages still own recovery.

Use Releases to compare software distributions. Keep platform and language first and the full supported
date in each row, including its accessible link name. Format, year and publisher remain independent filters
when they distinguish rows. In a paged visit, a choice available on only one page can still help find a
release elsewhere. In `pages-library-games--release-pages`, choose Windows and Traditional Chinese and
type “reissue”. Move from zero matches to the reissue, inspect it and return. Continue through the sparse
page to reach the final two releases. Select page two to skip directly back to the reissue with the same criteria. Only admitted fields on each page determine the count.
A missing language does not inherit the work's languages. The two Windows releases of
The Ferryman’s Letters have the same title in the same year. Only the August release lists Traditional Chinese.
The Linux release leaves language unspecified. Keep platforms and languages together, visually separate
from the date, format and publisher. Only a native missing language field supplies the unspecified option.
When there is no match but unspecified releases satisfy the other filters, let the reader explicitly switch
the language filter to that option. Keep the platform and other selections. Do not treat a withheld field,
an unreadable release card or a hidden language as evidence of missing data. The two Windows releases can
be compared directly in `pages-library-visual-novel-detail--windows-releases`. Choose Traditional Chinese
to narrow the list to August. **Show all languages** keeps Windows selected and restores focus to
**Filters**. Open June in the same tab. Its source link leads back to both Windows releases and
focuses the June title.

The following stories share the `pages-library-visual-novel-detail` prefix and mount the real Subject route.

| Story suffix | Decision |
| --- | --- |
| `--language-pack` | Follow the separate translation to its package release and return to the exact requirement. |
| `--exact` | Check August’s translator and the font patch’s stated version range. |
| `--cartridge` | Inspect an empty page without making a claim about other releases. |
| `--package-pages` | Advance past 20 Linux mods, retry the failed page for Vollkorn and return to the first 20. |

See [Work characters](../../pages/work-readers.md#work-characters) for the other path.
An appearance establishes a character in a work. It cannot supply a playable route, branch or ending.
Harbour Lights, its people, six game releases, story acts, characters, related games, reviews and collections are explicitly synthetic.
Game identities and media use a UUID namespace distinct from the other routed fixture families.
The [Storybook image table](../../../../.storybook/images.ts) identifies the original CC0 cover variants on R2.
All installed tabs remain reachable. Native references use the reserved `north-quay.example` catalogue address.

## Release decisions

Use the [comparison and access contracts](../../../../../../docs/capabilities/catalogue/game-releases.md#compare-editions-and-add-ons).
The directory filters keep a block of up to four more native windows, projected to compact facets
after a deliberate action. A further block replaces the previous one. Opening a match restores
the native cursor and rereads the current row before navigation. Check compatible languages on
one platform statement, preserving the distinction between interface, audio and subtitles.

In Contents, the comparison keeps at most four selected addresses. For each selected product
read its disclosed membership page, the active definition pointer and Release, one distribution
page and, where applicable, one included-work page and one selected distribution Subject. Use
the existing bounded page and Subject readers. A private Wallet disclosure has its own current
viewer and admission. Results and selections expire with the enclosing Contents reading.

## Browse and contribute game contents

Keep ordered `rezics:gamePart` Subjects independently readable. A route, ending, level, quest or chapter can be read,
discussed and linked before there is playable material. Apply spoiler preferences to each relationship.
The overview previews three rows from each available list. Open Contents to read the individual pages,
including add-ons after the first twenty. Show the page size alongside the total only when the native
response is caught up and the count is exact.

On Contents, present editions, bundles and add-ons under the product comparison, then game parts and other Subject lists. Name quests and levels
from disclosed part types. Use **Story arcs** only for an inverse `wdt:P361` page of disclosed
`wd:Q2620972` items. Keep the relation heading for mixed or gated lists. An arc visit keeps its stream
address and identifies the exact holder and statement on return, with the independent add-on cursor.
The shortcut at the start jumps to the single action group below the catalogue when a channel or
Buy control is visible. Both in-page jumps keep the current list pages mounted.

| List | Statement on the item | What opens |
| --- | --- | --- |
| Editions | `rezics:editionOfGame` | The edition Subject |
| Bundles | `rezics:bundleOfGame` | The bundle Subject |
| Additional content | `wdt:P8646` | The add-on Subject |
| Releases | `schema:exampleOfWork` | A game release and its distribution details |

Read the first three lists through inverse links. Each **Included works** disclosure requests only the
selected edition or bundle’s own forward `rezics:includedWork` page. Every included work needs its own
statement, including the base game. A related expansion never implies inclusion. Work links, disclosure
state and loading failures are independent of the play, purchase and download controls below.

On a Global game, **Create edition** and **Create bundle** open the standard Subject form.
The editor checks the proposed parent and the released relation before prefilling the editable draft.
**Create add-on** opens the existing add-on form for this work. Existing Subjects use their own forward
relation editor. Membership follows the reviewed catalogue selection.

The [long introduction](../../../../../../docs/capabilities/catalogue/text.md#long-introductions) follows the preview.
A narrow sidebar to the right of the preview repeats selected facts from Details and links to the full directories.

The full Releases, Credits, Relations, Requirements and Details views retain their routes. In page tools the
association inspector, release comparison and exact requirements links share the live release window.
Current-assertion return exposes the matching work fact directly. Standalone fact examples show the same
values immediately.

Facts use a two-column rhythm where space permits and retain released property and related-Subject labels. Ordinary
Gregorian dates use natural language at the supplied year/month/day precision; uncertainty, unsupported calendars and
long signed years retain native presentation. Evidence retains the unchanged native date, accepting digest, statement,
rank, qualifier and reference parts. A missing released evidence label retains its native property ID as code inside
the disclosure.
Comparison groups with an available value omit redundant missing/unsupported alternative properties;
withheld and unavailable alternatives remain explicit. Comparison failure and its exact native retry belong inside
Releases, as does release-window failure when work facts survive. Neither opens that disclosure automatically.
Deliberate Releases disclosure survives native continuation/retry while its replaced rows, inspection and spoiler
consent retire; source/reader replacement retires the whole visit.

Named entries are `pages-library-games--exact-release-return`, `--sparse`, `--release-section-failure` and
`--reviews-section-failure` (each uses the same prefix). They stay at their named state, without automatic tab or
history traversal. Theme, viewport and locale remain Storybook globals. Interaction examples remain separately linked
from the canonical story documentation. Preview navigation uses the application router. Open a release, follow its work and return
using the same controls as a direct visit.

Design sources: [reading-first Overview](../../../../../../docs/capabilities/catalogue/overview.md#reading-first-overview),
[page composition](../../pages/overview.md#reading-first-overview), this reader's admission/recovery contract and
[Storybook ownership](../../../../docs/storybook.md#game-product-review).

Malformed edition data is repaired at the shared HTTP receiver. Regression source in `tests/game-showcase.test.ts`
pins shared HTTP and comparison-envelope admission, retained work facts and release-section failure through
`gameOverviewInitial`, and natural date precision. `tests/game-reader-view.test.tsx` pins useful initial reading,
closed optional sections, deliberate evidence and native comparison recovery, exact return focus and retirement.
Source-only delivery defers test, typing, build, native and browser/capture acceptance to the integrated verifier.
Earlier checks do not establish acceptance of later promoted source; source completion is not a runtime pass.

### Mounted Game showcase

[Game Work Page](../../../../src/stories/subjects/games/game-showcase.stories.tsx) exercises the ordinary subject,
Gallery, Requirements and release routes with the original Harbour Lights fixture. The admitted screenshot chooser, per-image credit and independent edition actions use the same native projections
for signed-in and signed-out visits. Eleven synthetic screenshots, one external video, six game releases, 58 related add-ons,
eleven languages, 4,257 ratings and 128 reviews exercise bounded previews and their full destinations.
The PC requirements example covers minimum and recommended tiers. The Switch example exercises missing
requirements. Summary only, Sparse and Artwork Consent cover missing text, artwork and permissions.
Retry Description recovers a missing document while its separately selected About article stays open.

**Exact Release Return** exercises the ordinary companion, its base work link and evidence. **Release Section Failure**
and **Withheld Release Evidence** retain operation-specific recovery and withheld states. Launcher package selection
continues to require an admitted package and release pair. Store purchasing, bundles and ownership have independent
contracts.

Lifetime design sources: this README's lifetime, recovery and routed-visit sections, the Pages retained-readings
contract, `tests/game-reader-recovery.test.tsx`, `tests/game-reader-view.test.tsx`,
`tests/subject-community-current-retirement.test.tsx`, the [session observation contract](../../../session/README.md)
and its `reader/lifetime/observation.ts` implementation. The main checkout's `.reference/INDEX.md` was consulted;
this local repair needs no external code or new admission policy. The named mounted regressions cover initial
preparation, spoiler disclosure, account/credential/exposure retirement, late release responses and fresh-source recovery.
