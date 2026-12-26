# Subject pages

A subject page is the hub for one subject: a work, edition, episode, character, person, organization, concept,
recipe or any other admitted type. This document is the single authority for what a subject page shows and how its
views are organised. Mechanisms live with their owners: covers in [Cover](../packages/ui/README.md#cover) and
[content covers](../services/kernel/src/content/README.md#covers), relations in
[semantic relations](../services/kernel/src/semantic/README.md#relations), ratings in
[ratings](../services/kernel/src/rating/README.md), templates in
[composition](../packages/composition/README.md#subject-views).

This page spans those modules because a reader experiences one page; splitting its rules across owners would let
each owner ship a correct part and the page still fail.

Decision: Configured Subject page composition owns profile selection, slot assembly and visit descriptor orchestration
through the page-owned contract in `features/pages/semantic-render-port.ts` and application in
`features/pages/subject-page-application.tsx`. The Semantic catalogue binding in
`features/catalogue/page-render-binding.tsx` installs the current readers and descriptors at the Web route
composition root; the page application owns the installed operation and its disclosure, continuation, receipt and
work-budget semantics.

## Works and their parts

Apply the [work check](README.md#a-simple-check-for-every-work). A table of contents, track list or
playlist lets a person open a Subject inside REZICS even if no file is available. Keep play and read
actions separate from the title. Opening the title preserves the origin and the exact entry where
known. Keep external access choices and sources out of the internal path. Check the actual destination
before using an external-link indicator.

Readers can contribute a missing chapter or track from the parent. Search existing Subjects first.
A new identity needs a Type and a name in its own language. Choose a composition when the work is
known and a recording when a particular performance is identified. Confirm the relationship to the
parent separately. Preserve the supplied order and repeated placements. A book's table of contents
can differ by edition. Never create a hosted manuscript or grant playback by adding a catalogue part.

Open a chapter, composition or recording to discuss it, collect it and add a quotation with a source.
A quotation from a printed edition can identify a page without a digital passage. An audio timestamp
belongs to the identified recording. Later delivery and withdrawal preserve existing Subject links.

### Follow a work in either direction

Use the [released catalogue relations](../packages/definitions/README.md#catalogue-parts). The
**Works and parts** section offers the relevant outgoing and incoming lists.
Prefer the work's contents, its versions or an identified use of a recording. The dedicated book,
screen, gallery, game and music readers keep their own primary lists. A missing list entry can be
added from the holder. An inverse release list can start a child draft with the parent selected.

On a book, open **Relations** to browse the full **Related works** directory, twelve works at
a time. Follow a reason or use **Browse by relationship** to inspect the original directed list.
Keep those lists and the **Works and parts** selector and contributions available when the combined
read fails. Keep navigation through sparse pages, recovery and explicit returns. Books without a
directory keep their native previews and a path to the full selector.

Keep the title as a same-tab internal destination. A second appearance keeps its own order, source,
role, time and spoiler gate. A hidden placement reveals no destination until the reader chooses to
show it. A return to `#work-parts?` restores the stream and bounded page history through the existing
connection window, then rechecks the reading and exact holder and statement before focusing the row.
Changed evidence requires a fresh window. The URL carries no private choice to reveal anything.

A soundtrack album and the recording used in one scene can both be known. List each at the grain
supported by the credits. A concert programme can lead to a session, the performance, its ordered
songs and a recording. A release can lead to a plug-in, its manual or its change notes. From a file,
show the associated edition or asset independently of any delivery address. A recipe can name a
separately discussed step before it has a published method.

## Reading-first Overview

Show what the subject is, why it matters and what the visitor can do. Use a single title, admitted
artwork, linked contributors and a few identifying facts. Omit a visible About heading before the synopsis.
Offer an optional one-sentence Summary beside every title or name in the catalogue editor. Each language
has its own `description` term of up to 250 characters. Select it independently of the title using the same
language preferences. Show that sentence once with the identity, in its actual language, including when a
longer synopsis or an official About post exists. Omit a missing Summary. Keep language and version choices,
spoiler controls and unavailable-document recovery with the longer passage.
Expand long text in place. A short tag or credit list uses More and Less at its end. When the complete list
needs grouping, filtering or continuation, More opens the corresponding dedicated view. Keep structured
classification, corrections, sources, activity history and private purchase records reachable from the page.

When there are several panels, Overview comes first. Follow it with the available Contents, Works or
Appearances view, Categories for works and the admitted Relations view. Reviews has its own address,
linked from the score and review section.
Keep the title and actions mounted across local tab changes. Each visited panel retains its reading position
and controls. A background refresh leaves the last successful panel visible within the same visit. Retire
private state when its subject, reader or context changes.

Only offer actions with a real destination or an admitted command. Preserve facts and unrelated controls
during a partial failure. Keep the retry with the affected section. Never create a play, install, streaming
or purchase destination from the type alone.

Use the area immediately below the tags for the work's extent and form. Put its first publication, release
or broadcast date on the next line, preserving the precision of the source. Use a release's own date on
a specific edition. Show words for books, chapters for manga, runtime for films and episodes, episode
counts for television series and seasons, and disclosed membership counts for series. Omit missing values.
Keep the byline and rating together and avoid repeating these facts above the synopsis.

Group the [Library actions](../apps/web/src/library/subject-collection-journey.md#placement-on-subject-pages)
with the work. Show the saved audience in the status menu. Choosing a different private status saves it.
A public choice opens the status editor and requires explicit confirmation. The visibility row opens
that same editor to change either the status or its audience. On status, rating, Collections and Like
buttons, a long press, the context menu key, right-click or Shift+F10 opens the corresponding choices.
Releasing the press never submits a choice. The status menu also links directly to the reader’s private
[management page](../apps/web/src/library/README.md#manage-one-subjects-status). Keep personal status
history, export and removal there. Public Subject tabs describe the work.

On a global work with Library states, place the two [public status counts](library/README.md#public-statuses-on-a-work)
after the publication and details links, or directly below a game's gallery. Keep them side by side.
Show up to three overlapping account portraits per group, above the count on narrow screens. A visitor
can open either group and page through the public profiles. Each person has a linked name, their own
status on this exact Subject and a Follow action when the account has an available target.

For signed-in visitors, show followed people first in the preview. **Following** narrows the open list
and keeps the public total. The first filtered page also offers a separate sample of
[other public statuses from people you follow](library/README.md#public-statuses-from-people-you-follow).
If both counts are zero, show only that sample when available. Keep the selection, identities and cursor
out of shared page responses and addresses. Back from a profile rereads the same window and returns to
the name when available. Closing the list returns to the group. Omit an unavailable preview.

- **Book.** On wide screens the cover and primary REZICS actions stay visible in the left column while the title,
  contributor credits, rating, synopsis, editions and other leading facts scroll with the document in the right
  column. The sticky column ends with the two-column region. Both columns then leave the viewport as the full-width
  view navigation arrives. About the author presents the first admitted author in the native author order below
  the navigation. The title byline and Credits view retain the other admitted credits. Related works and community
  content remain below the navigation. On narrow screens, align the cover beside the title, byline and score.
  Place the action area below that pair, followed by the synopsis, tags and publication facts.
  Group [reading](#read-a-literary-work), the Library state selector and progress shortcut together.
  Give Collections and personal rating separate rows at both widths. Keep edition and relation links with
  the bibliography.
- **Film, television and animation.** Present production credits, release facts, synopsis and any admitted
  media beside the cover. Keep cast, seasons and episodes easy to scan. A clip is identified as a clip.
- **Games and visual novels.** Below the title, put the cover, studio, public score, short description, tags
  and publication facts in the narrow left column. Pair Library state with progress above Collections.
  Put the mixed gallery on the right, with playing and want-to-play counts in one strip directly beneath it.
  Preserve the reader's desktop navigation setting. Keep personal ratings and the invitation to write a
  review in the shared community section. Below the tabs, preview the contents and show the long introduction
  with platform, language and player facts on the right. Contents owns Play, Buy and Download.
- **Manga, series and story arcs.** Lead from the work to its volumes, chapters or members in native order.
  Keep the parent series and the return to an exact volume or chapter available.
- **Music.** Show artists, album artwork, publication facts, editions and track order. A recording keeps its
  own occurrence details. A venue, concert or instrument shows the relevant dates, locations and connections.
- **People, characters and organizations.** Keep identity, biography and distinguishing facts together.
  Put credited works, productions, appearances and relationships before discussion. Use Follow when available.
- **Software, modifications and files.** Lead with the project or release, its genuine actions, media and
  key version facts. Keep dependencies, rights, file integrity, supporting assertions and corrections reachable.
  Automated accounts retain their account presentation.
- **Reference subjects.** Use a concise title and description when there is no cover. Show dates and locations
  for events, geography for places, taxonomy links for concepts and ingredients alongside instructions for
  recipes. Platforms and other products reuse the shared layout with the fields their type supplies.

Principal contributor groups can show multiple independently linked people or organizations, with admitted roles and
native ordering. Keep Book bibliography, editions and series, Game platforms and releases, and Screen seasons,
episodes and progress with their existing destination owners. Detailed relations retain canonical links when their
previews fit. Use only supplied facts, counts, media and action availability.

Dense facts use compact label and value rows with separators between rows. Keep the list flush with its section
and omit the surrounding card frame. A row with a fuller destination has a link with a
trailing chevron. Individual values may keep independent links. A row whose values are complete has no navigation
indicator unless it has a destination. In-place reading expansion uses visible action text such as Read more and
Show less, with a keyboard-accessible control and an intact rich body. Leading arrow or triangle markers do not
serve as disclosure controls.

A standalone content preview with its own heading and destination can use a separate surface color.
A parental guide preview is one example.

The order beside Reviews defaults to recent activity. Newest first and Oldest first use publication time.
Choosing an order on Overview opens full Reviews. Changing order starts a fresh window in the same place
with the same text, rating criterion and score range. Filters retain the selected order. Scoped Discussion
uses the same native control when it reads Subject threads.

The mounted review section owns the overview's review preview and full Reviews destination. When the template
omits that section, community navigation can still expose an admitted Reviews view. Subject review rows place
[reviewer identity](https://storybook.rezics.com/?path=/story/community-reviews-review-section--reviewer)
beside the content on desktop and above it on phone. Stack the portrait, name, available totals and a text
Follow button on desktop. On phone, put totals below the name and Follow beside it. Drop the second total
and then the shortcut when space runs out. The link still opens the profile. The [interactive preview](../apps/web/src/threads/README.md#post-reading-rhythm)
shares the same Follow dialog. Author credits open a preview of the credited Subject with its own public biography,
artwork and available counts. Keep the current reading context on the destination link.
Score and date precede the title and
excerpt. Long excerpts expand in place. The native review menu follows the reaction controls when the row admits
it. Discussion and Lists keep their own navigation on either overview.

Keep community links compact even when a Subject has no activity. Give Discussion, Lists and available
Questions distinct small icons. Link the first named thread from the initial window below its destination.
Keep later pages in the full view. Show only supplied counts or counts from a current initial window.
A terminal discussion window gives an exact count, a continuation gives a lower bound and a failed read
gives neither. Back restores the same link in place while the reader and destination still match.

An editor can select critics in the optional inline review summary. Name the selector in the prose and link each
reviewer's name to the exact cited review revision. Admission applies to each source. Keep publication details on
the ordinary Post and its history. Editorial selection, account identity and Realm roles establish no professional
credential. Do not turn a selection into a separate score or require a second summary.

Signed-in readers can switch to **Accounts I follow** in the Reviews region on either page. The selection applies to
the same Subject and place, including unscored reviews unless the reader requests a rating filter. It combines with
review search and order. Keep the rating chart stable. Do not publish a count, theme breakdown or average for a
reader's follows. A single review could identify a private follow. Following implies neither friendship nor a
library state. Keep the choice and continuation out of shared addresses and caches. Back repeats the private read
for the same session and restores the review when still available. Switching off restores the ordinary window.

The page projection uses already planned composition slots and preserves native reads, ids, order within a stream,
counts, Context, historical evidence and bounded return addresses. Game and Screen link to existing secondary credit
and relation destinations where available. Tags, names, editorial controls, Sources and Context tools stay reachable
after primary reading. Keep currentness, permission and unknown-command-outcome warnings beside their affected actions.
Attribution remains available with its media or evidence. Loading, absent, denied and retry states keep their existing
section owners.

Supplied display labels and language tags are preserved. A missing shelf Type label uses localized shelf guidance,
never a compact Type identifier or an invented name; the exact Type stays in its existing destination address and
inspectable evidence. This adds no label read or per-row hydration. Complete-page examples use contract-shaped
synthetic responses and do not establish provider, native or published acceptance. Overview renders supported
Gregorian dates in natural language at their supplied year, month or day precision. The shared time reader still
owns validation, calendar, uncertainty and structured-date admission; the full native form remains inspectable.
Unsupported calendars, uncertain times and long signed years retain that native presentation.

Character, Person and Organization overviews retain their distinct native readers. Read identity and supplied
portrait first, then the supplied short description, admitted biography and populated domain facts, bounded works
and relationships, and discussion. The family reader alone presents its biography; the ordinary Summary projection
does not repeat that document. Sparse profiles omit empty optional fact groups from primary reading. Follow
sits beside the name. Where an audience choice is available, the reader confirms it before following.
Person and Character place Names and aliases beside Details. One Details disclosure owns identifiers,
measurements, editorial tools and the link to a populated full record. A visit from a literary byline or
qualified Person credit keeps its validated return above the name. Directed relationships, qualifiers,
partial dates, citations, withheld targets and native continuation/currentness rules remain unchanged.

Overview previews, summaries, scores, sources, connections and People profile readers use the shared
[`OverviewSection`](../apps/web/src/features/pages/overview-section.tsx). Each region takes its accessible name
from its visible heading. Counts retain native exactness or a lower bound and stay omitted when unknown.
When the section opens a full view, link its title and directional chevron as one target. Keep the
count beside it. Leave a complete bounded list or unavailable destination plain. Keep role filters,
other destinations and actions such as retry separate from the title. Let long headings and actions wrap. A supplied heading retains its language,
including during recovery. Each reader owns its data, destinations, retry and focus restoration.

## Details and editions

Overview gives a reader enough information to identify the Subject. Place direct links to Details and the
admitted Editions or Releases destination by the facts they expand. Group the links in one row with each count
beside its label and chevron. Let long labels wrap when needed. Leave the lower divider to the next section.
Use the same destination admission, locale,
Context, return address and count as the view directory. Preserve the family’s existing inline destinations
when they already cover this journey. A work, an individual edition and an adaptation retain separate identities.

Keep up to three qualifiers beside their fact. For longer sets, offer a count and expand them in place.
Use the available width inside the value column to decide when the qualifier and its label need separate
lines. Preserve each exact figure and each independently actionable source.

### Read a Subject in depth

The canonical `/details` page assembles a readable reference entry from the current Subject observation.
For the standard Details templates, combine the named statements and the remaining facts once, followed by
the template’s Sources section. Custom layouts keep their placements. Accounts keep their own profiles.

Group the selected facts by topic. For example, a Book places authors next to creation background and the first
publication date next to publication history. A Movie groups directors and production background under Production,
cast under Cast and crew, and release dates and history together. People, games, music, recipes and other Types
reuse the same reader with their own applicable headings. Fall back to datatype groups and finally Other details
for new properties. Keep native order within a field, the supplied date precision, unknown and no-value states,
and each statement’s own qualifiers. Show an explicitly unresolved field as unresolved. Keep review in the contribution tools.
Never borrow an edition’s language, translator, ISBN or page count for its work.

Show only populated sections. Two or more sections get a linked outline, sticky on wide screens and collapsible
on narrow screens. Omit the outline for a single topic. A sparse page can still offer an admitted contribution.
Link to other available views at the relevant section or after the entry. Keep large lists, such as all editions,
characters, credits and gallery items, at their own destinations.

Read background, history and cultural impact as independent authored fields alongside their structured facts.
Use the page’s selected document candidate for each property and language. Keep the synopsis independent.
For credits, use the original sequence and the same qualifier labels as Credits. Omit the position and an
alias identical to the displayed name. Keep a distinct credited name, role, character, scope and language
with the relevant contributor. Preserve the original qualifiers for inspection.

Keep the fact rows and topic headings for reading. Omit repeated inspectors, reference counts, explanation
links and contribution prompts. Preserve links to the named people, works and other destinations. Use the
shared [Sources section](#selected-fact-sources) for citations, notes, reading lists, external links and credits.
Place each source-only value once in that section. Preserve unknown and no-value states in the reader.

Open the field chooser from the Subject’s Contribute menu. [Authored contributions](catalogue-editing.md)
can return to the current section. Editorial actions require the Subject’s exact released Type and field.
Mount private candidate comparison in Global Details only on an explicit review visit from Sources or
the Subject tools. Signing in alone leaves the reading layout unchanged. CreativeAsset and AssetVersion
retain their existing fields within the 104-property limit and use the same structured reader.

Apply the [shared spoiler controls](../packages/ui/README.md#spoilers) once per fact or tag above the
reader’s threshold. Blur the value and qualifiers together. Keep references, actions and original media
out of the concealed tree. A local reveal shows the value and qualifiers only. Keep its hidden citations
out of the combined bibliography. A change of reader, statement or applicable threshold resets the reveal. Keep each separate
occurrence independent, including repeated contributions by the same person.

Grouping and the outline operate on the planned Subject read and released metadata. The existing document
selection bound of fifteen applies to the entire observation. The reader does no additional per-fact lookup.

### Find and compare editions

On an inverse edition list, filter the current page by title and by distinguishing, disclosed language,
format, platform, year or publisher values. Only the matching membership’s current release card can provide
these values. Keep filtered and total counts scoped to this page, preserve native order and let readers clear
the filters. A missing or stale card leaves the membership readable. A filter never scans a continuation.
Software release history keeps its dedicated reader.

On the literary list, show the editions under one visible heading. Keep page filters in a disclosure with
the matching count, and keep original assertion inspection with the row’s sources when available.
Select two or three distinct literary editions from the visible list to compare. Fetch exact edition facts
only after the reader requests comparison. Keep the edition identity and available language, format, date,
publisher, translator, ISBN and page count in each column. Changing the filter retires the comparison.
The game work page keeps its existing release comparison. The [literary window](#read-a-literary-work) still
owns continuation and return to an individual edition.

## Reader Type display

Reader labels, cover proportions and explicit Schema.org hints come from the shared Web Type-directory
adapter's exact descriptors for the Types actually present, including Types in other active Releases. The native
descriptor selects the label using the existing language fallback; Web uppercases its first Unicode character
in the selected language and preserves the remainder. Effective cover inheritance is already compiled into that
single descriptor. Web validates cover ratios and explicit `https://schema.org/Term` hints, reads no ancestors,
and never infers visibility, authority or Schema.org metadata from a parent.

Decision: deduplicate within each finite caller page, allow four concurrent exact reads, and retain no descriptor
cache between calls; missing, retired or unavailable Types omit optional display metadata and can recover on the
next read. This also clears a previously attached Type label when current metadata is unavailable.

For N supplied subject/Type slots, U distinct Types require at most U descriptor requests, U ≤ N; there are no
registry, release or ancestor reads. Existing page limits bound N (for example Space's 12 publication slots or
the shelf chooser's 20 Type slots); a subject frame needs one descriptor. Each descriptor retains the native
1,024-Type/4 MiB Release bounds and at most 104 property points. Whole-release consumers and historical pinned
readers keep their existing contracts, as do subject access, session/no-store handling, rendering and links.

Decision: the anonymous whole-release display cache shared by Search's released controls and Subject relation labels
retains at most 16 validated definitions, 16 concurrent definition reads, and 16 immutable release results per Web
worker. Its identity includes the native origin and exact digest; active pointers remain fresh for 60 seconds, and
explicit refresh clears and rereads the pointer from native.

## Imported music and live-action profiles

An ordinary imported `schema:MusicAlbum`, `schema:Movie` or `schema:TVSeries` overview groups admitted scalar facts,
qualified credits and related work with human field labels from the current immutable release. Source records stay
source provenance, distinct from editorial acceptance. Relation pages that return a following `next` token are the
loaded page only; they never imply a complete tracklist or episode list.

Type3 imports identify a MusicAlbum. Free-form track notes alone cannot identify a particular release or recording.
An album can directly list known works and recordings through ordered `schema:track` statements.
A release can supply a different sequence. Both use the shared catalogue editor for contributions. MusicAlbum, MusicRelease and MusicRecording
support private physical and digital Copies on the selected identity. Listening progress and entry states remain unavailable. An album overview offers admitted inverse `schema:releaseOf` editions as destinations.
Readers can check up to three editions on the current page without leaving the album. Each check reads only the
chosen edition. Require the same viewer, Context, definition release and visible album statement before presenting
format, date, catalogue number, label or region. A number beside a duplicate name distinguishes options on this
page only. The edition opens in the same tab with its Context and Realm and a return to the album.
The edition page defaults to the admitted `schema:track` window; listing-occurrence Concepts distinguish repeated recording slots and
medium identity stays unpublished. An ordinary Subject Recording destination
is available when its distinct type and fields are admitted by that subject's pinned immutable definition release. Type6 maps pinned movie platforms to
Movie and pinned TV-template platforms to TVSeries; unknown platform codes stay ignored. Movie and TVSeries expose the
existing `anime.film` and `anime.series` Library controls. Opening an admitted `schema:TVSeason` or `schema:Episode`
subject uses that grain's released fields and Library pin; Bangumi episode family bootstrap stays unpublished on the
series page. A Screen work reader can still browse already-admitted TVSeason and Episode members from the released
work-parts relation; this does not create an episode family or imply personal completion.

An album reader can choose an edition before reading the full credits. The
[Discogs review](research/subject-page-ia-deep.md) showed why a particular pressing needs its own destination.
The edition keeps its format and date beside its album relationship. Album contents and music releases share
[listing rows](../apps/web/src/features/catalogue/music-listing-row.tsx). Show supplied positions and slot labels
in native order, including gaps and repeated recordings. Leave an absent position blank. A withheld summary
offers no inspection, identifier or link. One action opens the exact occurrence under its row. Escape returns
to its control. On phones the action wraps below the title. Recording facts keep their own qualified credits
and statement return. Album correction section controls move focus within the mounted editor, preserving
drafts and review state. Opening Global from a public reading keeps the original return link mounted.
Keyboard activation moves focus to that link before the choice disappears. Pointer activation leaves focus alone.

Correction uses the existing album and screen editors: an explicit proposal, native candidate review, and a current
reread of the same subject. Empty, loading, denied, stale and unavailable readings keep useful copy and a bounded retry;
retry never creates. A contributor list previews the credits view.

TVSeries and TVSeason episode browsing uses only the released inverse `schema:isPartOf` link window. It preserves the
native response order and displays `schema:position` only when that exact membership assertion discloses the admitted
string qualifier. It never derives a number or episode kind from a title, position or array offset; extra episode facts
open the exact Episode or Season page. If the assertion projection is withheld, its title, link and evidence stay hidden.

Decision: preserve native episode link order and position strings; an absent released episode-kind fact stays unknown.

Decision: anime Movies, TVSeries, TVSeason, Episode and `rezics:AnimeRelease` publications remain separate Subject identities; only TVSeries and TVSeason browse episodes through the released inverse `schema:isPartOf` window.

Decision: Screen profile and episode continuation construct through one Semantic reading application. Navigation descriptors stay dependency-free values; Search binds page values, spoiler gates, `subjectHref` and visit return at `OverviewRoot` and `ScreenReadingBoundary`. Fewest tests pin that seam; existing episode and current-visit assertions stay. No new stories.

### Screen episode reader Cost

One screen profile read and one inverse link page suffice for a visit; the reader requests `WORK_PARTS_PAGE_CAP` (20)
rows from the current `/links` endpoint, whose input accepts 1–100. The public link response has no aggregate UTF-8
ceiling. Before retaining evidence, the adapter measures the complete decoded page and refuses it above 1 MiB without
dropping qualifiers or references. Native statement admission bounds one statement to 16 qualifiers, 16 references
and 16 parts per reference. This retained-page budget does not claim a native query or wire-byte bound; the adapter
does not enumerate unrelated subjects, hydrate members or read historical membership versions.

Admitted public containment is independently readable through the [album contents owner](../apps/web/src/features/catalogue/album-track-reader/README.md).

## Browse a distribution platform

An ordinary `rezics:Platform` Overview uses the current Subject read and its matching released catalogue
metadata. The native page projection includes the platform’s operator property and incoming listing and client
relations. After the title and available description, show the publicly readable operator as a link in
the selected Context. Omit withheld operators and skip the platform section when the release pin differs.
Keep the two public destinations together before Details and community navigation. Give browsing the catalogue
the primary action and keep client software separate.

**Browse catalogue listings** opens Search with `rezics:distributedOn` set to this platform’s Subject ID.
**Client apps** uses `rezics:clientOf`. Each link opens an independent catalogue search with its own pagination,
empty results and recovery. A listing describes availability and makes no ownership claim.

After hydration, show a separate Library row to signed-in viewers with `copy.list` access. They can open
all their copies for this `platformId` or limit the view to `status=owned`. The Overview reads no copies,
account labels or inventory counts. The current session and operation admission control these links across
account changes. Library authorizes the destination independently.

On Back, restore the exact surviving link in the original history entry. A private return also requires the
same viewer and current admission. Keep the earlier directory opener and let a focus move or scroll during
loading take priority.

## Follow a gallery link

Opening Gallery from a game filmstrip, screen work or asset preview carries the selected statement in
`#media-{statementId}`. Copy link in a public Gallery uses the localized Subject gallery path and that
fragment alone. The link identifies the current statement, not a fixed snapshot of the image or video.
Keep provider URLs, return paths, disclosure choices and playback state out of it.

Resolve the selection inside the recipient’s admitted gallery after filtering and deduplication.
If the statement is absent, explain that the item is unavailable and let the reader choose another.
Never substitute another entry silently. The recipient controls artwork reveal and playback.
With artwork enabled, the full Gallery opens on the selected image with its credit. Only visible
thumbnails can request a derivative. A reader who requires disclosure gets a Show artwork control
for each image and no thumbnail reads. Browser Back restores the overview opener and its position.
The Subject heading returns to the active selection when the overview contains that entry.
Returning never restores a reveal decision.

Propose correction opens the selected public statement. Sign-in preserves that edit address.
Compare the current image and the draft using the same reader's Subject preview. Reserve a place for
the original statement even past the first seven choices. Keep the current caption, citation and Gallery
return when that image cannot load. Retrying the preview keeps the draft. With disclosure required,
Show artwork reveals one image without choosing a replacement. A spoiler outside the preview policy
stays unavailable. An edited caption or image remains a proposal until accepted.

## Discover and reuse a creative asset

An asset, an exact revision, a package, a package release and an in-game element have separate Subject
pages. The [asset Overview](../apps/web/src/features/pages/asset-overview.tsx) uses the selected Context
and the release pinned to that Subject. Its gallery shares image selection, credits, video playback and
spoiler handling with the ordinary Gallery. Cover and preview rights apply to that artwork alone.

Creative assets, versions, packages and releases use the Subject's own Reviews and Discussion destinations.
The Overview links to the admitted community pages and shows current thread previews. A global discussion also opens
Questions for that exact Subject. Open a question to read the thread, reply or see the current accepted answer
where the Board supports one. The selected Board governs authoring and moderation. A parent work's reviews
and answers stay on its own page. The Ratings section uses the common work controls and disclosure thresholds.
An operator may select a press Realm with `WORK_RATING_SOURCES.press.asset`. Followed Realm figures remain
separate from the audience figure.

The signed-in Library controls can add or remove a [private wish](library/labels.md#private-wish-list) and
record a Copy independently. [Personal assets](library/README.md#personal-asset-library) brings
those items together across releases.

Read the version, declared format and cited licence on the exact page before following a content or
licensing link. A format attached to a particular URL stays with that link. Parent assets, included
files and other revisions confer no rights on this Subject. Details retains statements and sources.
Follow a direct relation to its Subject, or use an inverse Search link to find versions, representations,
uses and packages. Each Search starts from a released facet and may return no results.

Technical details show the [reported facts](../packages/definitions/README.md#technical-asset-facts)
for this Subject. A code or an exact measurement opens the corresponding Search across assets and
versions in the same scope. Intervals stay as displayed evidence. For a supported format or kind,
open a [local preview](../apps/web/src/features/asset-tools/README.md) to inspect a sample or a file
you choose. The player can start from disclosed particle or sprite settings. The file, changes to
the controls and exported images stay out of the Subject and its search index.

A package lists direct requirements with any version expressions preserved as written. In Global,
expansion requests two outgoing levels of required dependencies. The graph supplies no additional
version constraints. Optional dependencies, conflicts, compatibility and package contents remain distinct.

Run the [package planner](../apps/web/src/features/pages/package-plan.tsx) on demand to evaluate
the visible release declarations. Confirm available works and their versions, pin a candidate,
choose optional dependencies or allow replacements. The [solver](../packages/distribution/README.md)
explains the selected versions, missing prerequisites, conflicts, cycles and skipped alternatives.
A successful plan offers an exact version lock. The page never installs a file.

[Compare versions](../apps/web/src/features/pages/asset-version-comparison.md) on an asset or
revision to inspect changes in reported formats, terms and technical details. Direct file locations
show the host and any declared digest and length. Open a linked file for its own evidence. The local
verification control computes a selected file's digest on the device. A match alone grants no rights.

The [public projection](../apps/web/src/features/pages/asset-publication.ts) uses the same disclosed facts
for Global JSON-LD, including the exact type, public video destinations and content encodings. It omits
constrained relations that would lose their meaning when flattened. Only the public card supplies an
image URL. The Harbour Lights stories illustrate a reusable lantern revision and a lighting kit with
a model, effect, UI and runtime dependency.

## Long introductions

Keep the description short enough for the lead and linked previews. The synopsis stays with the work.
A separate About article can introduce a novel’s world, show how software works or illustrate gameplay.
Book puts it below the tabs before the author section. Game uses its introduction beside the work facts.
Other supported Subject overviews place it at the start of the detail panel.

The released `rezics:aboutPost` statement selects one published Post revision for one article language.
Its value holds a canonical language tag and the path `/posts/{postId}/revisions/{revisionId}`. Only a
[reviewed catalogue selection](catalogue-editing.md#select-an-introduction) on the existing Subject in the
current Context can place it. A mention, proposal, acceptance alone or later Post edit leaves the current
selection unchanged. Each translation has its own selection. The normal Context rules apply to inheritance,
suppression and replacement of the whole property. Realm presentation is a separate decision.

Read the selected statements from the current Subject and matching catalogue release. Ignore deprecated
history. Resolve the language once using the ordinary locale and original-language preferences. An explicit
Book language choice requires an exact match. Follow the chosen revision even when the discussion has a
newer head. On every visit the exact Post reader checks disclosure for that reader, publication and the
Subject link. Show the complete Post at the width of the Subject column. Keep the large About title and
place the same question-mark button used for review summaries beside it. Put the date, licence, exact
**Post and credits** link and available references there. The recorded Post owns attribution. Omit the
byline, language badge and independent language picker on the Subject. Preserve inline links and media credits.

With two or more disclosed headings, show **Outline** below the title. Preview the first three and let the
reader expand or collapse a longer outline in place. Keep the article open. A section moves focus to its
heading below the sticky navigation. The return action there focuses the same outline entry. These headings
belong to the article and are independent of the work’s contents.

Keep the ordinary introduction while loading. Keep it when no translation matches, the selection is
ambiguous, the slot is cleared or suppressed, or the revision has been withdrawn. A temporary failure
offers retry for the same revision. Changing reader, selection, language or Context retires the old read.

### Browse and narrow reviews

Use one [Review Section](../apps/web/src/features/pages/review-section.tsx) for any Subject type.
Place `ReviewList` in the document. The [page binding](../apps/web/src/features/pages/README.md)
uses the first review node for the work's score and invitation, and the requested node on continuation.
A second list keeps its own rows and return address. Without a review list a work can still show
[ratings](#scores-on-pages). Keep the personal vote with the Subject actions.

Compare the [Game Overview](https://storybook.rezics.com/?path=/story/community-reviews-review-section--overview)
and [full Book Reviews](https://storybook.rezics.com/?path=/story/community-reviews-review-section--page).
Give the heading one admitted **Write a review** link. It opens the [composer](../apps/web/src/threads/README.md#writing-a-work-review)
for that work and place, through sign-in for guests. Keep a denied action or failed advice by the list.
A missing personal rating control leaves the invitation available. A failed review read leaves an
independently published score readable. On the [filtered page](https://storybook.rezics.com/?path=/story/community-reviews-review-section--recovery),
retry keeps the request. Let the reader remove a filter even if the failure withheld its name. Wait
for current creation advice before showing the writing link.

Give the score and distribution, counted themes and summary separate full-width rows in that order.
On a phone, keep the standard score beside the ten bars. In a very narrow column let the complete
axis wrap below the score to preserve the targets. Show two themes initially and let **Show more**
reveal the others. Omit each absent row and its spacing independently. Place order and **Accounts I follow**
where the results begin, after the summary. Switching back to all reviews keeps the focused control visible
as the article returns. The private subset keeps an active theme removable and omits public theme counts.
The public vote distribution stays the same.

On full Reviews, use the header search for review text. Offer up to two leading themes on focus. A condition
change there submits the current text in the same place and order from the first window. Keep active themes,
score ranges and rating questions removable even with no matches. Use the chart bars to choose or clear a range.
Offer score ranges under **Filters** only when the chart cannot filter. Otherwise **Rating question** opens
the available criteria. Restore keyboard focus to the corresponding control after a change. Omit ordering
when there is only one possible result and no explicit order. A first visit with no reviews and no continuation
needs no list search or filters. Keep any admitted writing invitation.

### Review themes

On any Subject with a Reviews section, show the leading [review themes](../services/kernel/src/content/README.md#review-themes)
and their review counts on Overview and full Reviews when supplied. Keep these separate from the optional
editorial Post and the distribution of ratings. A theme opens full Reviews for the same Subject and place,
starting at the first window and retaining the review order, text, question and score range. Opening a review
and going Back restores that filtered window. Clear the selected theme independently, even when its current
name or the matching list is unavailable. On continuation retain the choice without repeating old counts.

When writing or editing a review, the author can choose up to five Concepts or clear their selection.
Show automatic themes from the saved opening separately. Removing an embedded public Concept preview
and saving withdraws its automatic contribution. Either source can keep a theme counted. Neither
source implies a judgment about the work.

### Editorial review summaries

A contributor can publish an independent Post about public reviews. Identify the coverage and date,
link the exact public review revisions in the article and credit any assistance. Keep the article independently
publishable in its own right, including every historical version. Never import private material, transcribe
protected sources or derive prose from ratings, search matches or review reads. Links grant no access.

Every Subject with a Reviews region can show a summary on its main overview and on the first
unfiltered window of full Reviews. The first ReviewList in the composition owns the single placement,
before the review controls. Skip boards, searches, filtered windows and continuations. A summary has
no bearing on ratings, counts, search or ordering. Themes and the summary are independent. Render each
only when it has content, with its own heading and spacing. Without a selection, skip the Post read.

Show the complete Post and its inline links at the full width of the summary column. Place one question-mark
button beside the heading. It reveals the revision date, licence, **Post and credits**, history and available
reading tools together in place. Escape closes the innermost panel and returns focus to its opener.
**Post and credits** opens the exact revision with attribution and provenance. Revision history opens in
place and can show a newer version without changing the selection. Keep social bylines on the individual
reviews. Back from the Post or a cited review returns to the Reviews region. If the selection or read is
absent, ambiguous, unavailable or withdrawn, leave Reviews alone. AI assistance belongs to the independent
publishing workflow. The reader neither generates text nor infers AI authorship from a placement.

### Choose the Post for this community

A moderator who can pin discussions in the current place can choose a summary in Reviews. Copy a
Post link from a discussion in that place, open **Choose a summary** and preview it. A link to
the discussion itself previews its opening Post. A recorded revision link also leads to the
**current** text for confirmation. Check the author and community before choosing **Use this Post**.
Future published changes by the author will appear here. If the preview or selection changes before
confirmation, check it again. **Manage summary** can replace the Post or remove the selection,
even after the source becomes unreadable. The Post itself stays intact.

One [Content selection](../services/kernel/src/content/README.md#living-review-summaries) belongs to
the canonical Subject and the actual Global or Realm review population. Two Realms using the same
catalogue Context can choose different Posts. Only an explicit new decision can follow future edits.
An approved citation remains exact. Introductions and Book chapters keep their own editorial choices.
An interface language change never hides an otherwise readable original.

## Read a game work and its editions

Decision: Comparison cards retain the native inverse-link order of the current bounded release page.

Decision: Game edition/evidence and Manga evidence values use the catalogue-owned WorkReadingPort; the Subject page binds CandidateValue at composition and the readers do not import pages/data.

The ordinary Game and Visual Novel overview uses the [game work layout](../apps/web/src/features/catalogue/game-reader/README.md).
It groups admitted work facts, classifications, qualified credits and relations using the active immutable Release.
Work, software release and independently referable add-on remain separate identities. Missing platform, engine,
language or status configuration stays unsupported, with existing generic Details and Edit facts paths. Unknown
source codes remain provenance; no platform/language product creates releases and no public fact establishes
ownership, private progress or provider authentication. Existing Game correction, personal import and scoring stay
with their current owners.

Contents (`/contents`) groups content editions, bundles, add-ons and authored parts. A content edition
defines the included material, such as the base game with an extra chapter. A bundle groups independently
identified items. A software release identifies a particular distribution, such as a Switch game card.
Its version string describes that release. Preserve these distinct identities even when the names coincide.
The Releases directory (`/editions`) and release comparison retain the distribution records.

Open the internal edition, bundle or add-on from its title. Show only explicitly included works.
The actual software release carries platform and distribution facts. Offer play, purchase and
download separately. A missing provider, price or file leaves the contents and their discussion usable.

Only the current disclosed, bounded inverse work-link window offers actual software-release destinations. Its exact
holder, assertion, work target and summary must agree; no per-target hydration occurs. Qualifiers, references,
accepting meaning and partial/TBA/unknown dates remain intact. Existing ordinary release reading and the `/release`
companion own edition details and correction.

Game destinations open in the same tab. Return to the originating contents or release entry after
checking its current disclosure. Retire expired results, cursors, reveals and focus intent.

Decision: a failed release continuation retires release destinations while retaining the work reading; native cursor
refusal, a repeated accepted cursor or 64 accepted windows requires an explicit fresh reading, never an exhaustion claim.
Refresh retires the whole prior reading. A withheld reading removes both work and release facts. An empty window with
continuation still offers More; an absent continuation does not establish a catalogue total. Game dates use the shared
time presentation and release-fidelity TBA interpretation, retain the native absent-calendar Gregorian interpretation,
and name explicit non-Gregorian calendars unsupported. Precision, signed years and uncertainty remain visible even
when a date cannot be emitted as a structured date.

**Cost:** At most four native reads per explicit window (Subject, active pointer, immutable Release, one 20-row links
page), no target hydration or writes. The [reader Cost](../apps/web/src/features/catalogue/game-reader/README.md#cost)
bounds bytes, cursors and retained windows. Shared Subject wiring adds no View enum or route ownership.

## Read a literary work

Identify an Edition above its title. Keep its disclosed language, format, ISBN and publication date with
the byline and supplied Work relation before saving and buying. When both titles match, mark the shared
title beside Open Work and keep the full title in the accessible name.
Keep withheld or missing context explicit. Keep the original statement and its Realm when following the link. Titles
and covers can coincide, so neither determines the parent. Keep inverse edition lists in Details.

Show **Related works** once after the introduction and author, before commentary. Let readers browse up
to twelve titled works in one horizontal shelf by touch, keyboard or scroll controls. Show each title with
its cover or the shared fallback and the opening sentence of its localized description. When the description
is missing or repeats the title, give the released relation in the reader’s direction. Keep the heading
linked to the start of Relations even when every work fits. Omit an empty preview and keep a failure local
to the section. A side story identifies its disclosed parent by the byline and can omit that parent from
its preview.

Prefer explicit predecessors, successors, sources and independent spin-offs and side stories.
Reserve space for other disclosed reasons before filling from one group. A shared series alone
proves no sequel. A catalogue association gives no evidence of readership. Collapse works by
authorized identity before paging. Keep all disclosed reasons, holders and statement identities
in Relations. Chapters, episodes, editions, tracks, people and scenes keep their own destinations.
Returning to a title restores its statement and target in the source context and directory window,
even when two titles match. Reveal the selected card as the overview loads. Returning from the
directory restores its opening link.

Book tabs show Overview, Contents, Categories and Relations in that order without counts. Always keep
Categories visible, including when the book has no tags or reviews. Group the current book’s disclosed
concepts by classification property and respect the same spoiler threshold as the preview.
Switching tabs keeps the URL, title, cover and personal controls in place. Read each panel on demand.
Keep visited panels and Contents formats mounted for that book visit. When the tab bar is pinned,
restore the reading position within each panel. Going back restores disclosures. A fresh read can run in the background while the current result stays
visible. Clear the panel state on a change of book, reader, context or locale. Local panel IDs leave
the overview's public fragment targets unique.
The standalone Contents, Reviews and Relations pages support direct visits, specific windows and return links.
They omit the overview tab bar. The secondary views menu links to Reviews, Editions and the Library when available.
A chapter opened from Web carries the public Contents address for that book. A chapter opened inside a
published volume returns to the exact membership row in the original literary or manga Contents view.
The hosted chapter body and the reader's own Contents retain their exact addresses.

A readable book has one primary action. Show **Continue reading** for an active entry or a saved
reading position when there is no shelf entry. Otherwise show **Read**. Opening it never edits the
shelf record. Open the saved chapter when available, otherwise
open the first unambiguous chapter. If a choice is needed, select Web in the book's Contents panel. Read
only publication, checkpoint and first-window metadata before the reader opens a chapter. Without readable
content, lead with the shelf-state control. Keep the progress link beside the selector in either case.

More → Book language offers admitted synopsis languages and updates the displayed title
and synopsis without changing the interface locale. Book Overview shows the first three admitted community reviews in
native order. The reviewer appears beside the text on desktop and above it on phone. Long reviews start with a six-line
excerpt. The compact public score and the link after the review window open the canonical Reviews view.
Keep the distribution, review text search and filters on that view. Search starts a fresh window in the current place.
Filters offers published Global work questions in native directory order, one page on demand,
alongside the admitted page criterion. These are possible filters, with no claim about prevalence or sentiment.
Selecting a question matches the exact disclosed answer citation on the published opening, including secondary
citations. Keep the search text and order, and drop incompatible standard score ranges for a custom question.
Clearing the criterion alone retains compatible score ranges. Keep the filter removable if its current label is unavailable.
Question lookup failure leaves the feed usable. Only Content supplies a matching population total.
The query matches titles and the current opening's unspoiled text.
The standard work distribution spans the available width and links ten ranges to Reviews through `stars=1..10`.
Each range ends at its whole point. The first includes 0, 0.5 and 1. The last includes 9.5 and 10.
Activating the selected bar again clears the range and starts a new window with the current text and rating criterion.
Selection and search share the same native cursor scope and preserve each other. During a same-Book Global
review update, keep the admitted title, ratings, count and rows visible until the next window arrives. Mark the
review region busy and suspend row actions that need current advice during the update. The chart keeps its Global
ratings population while the result window reports the admitted number of matching reviews.
[Loaded-content continuity](development/feature-design.md#keep-loaded-content-visible-during-updates)

Review rows and linked reviews show exact cited standard scores out of ten, including zero and half-points. The linked review retains citation provenance.
The review card supplies author identity, media and permitted actions.
Atlas and Harbour Lights supply reviewer totals and a follow action only in local Storybook data.
Following in those demos updates the shown follower count for the visit.
Reviews use unboxed rows, a linked title, and the shared feed engagement bar. The bar reads reactions and comment
counts from the same native card. Write controls follow that card's current advice.
Browser Back from a review opened through the full Reviews view restores the exact title link in the current
admitted window. If the title link is no longer available there, focus returns to the Reviews heading.

Book Overview leads with the work. Read the synopsis directly below the score without a visible section title.
Show short prose in full. Fade the last line of a long preview and expand the original document in place.
Keep the synopsis free of evidence controls. [Sources](#selected-fact-sources) holds the selected version’s
notes, citations, correction advice and sign-in together.
Use the [shared More and Less pattern](development/feature-design.md#shared-interface-components) for credits
and tags. Start with three credits. Link to Credits when there are more than eight entries or more than three
roles and the view is available. Keep the author portrait, name, counts and Follow on one row. Align Follow
to the right edge and center it vertically with the portrait. Place the biography below that row at full width.
Show up to three lines and expand the text without moving the button.

Show up to six distinct, readable concept links in one flat list, applying the reader’s spoiler threshold before
selection. Expand ordinary tags in place. Link to the full reader at `/details#work-tags` when there are
more than twelve tags, repeated associations, weights or spoiler qualifiers. Keep classification tools and
personal annotation out of the preview.

Show an admitted exact word count and named work forms. Keep those forms out of the tag preview.
Add Web when hosted reading is available. Keep the
publication date at its supplied precision. Label a work’s publication separately from an edition’s date.
Omit missing facts from this short line. Keep detailed unknown states with their owning fields.
Place links to [Details and Editions](#details-and-editions) beside these facts when available.
The Details action in the book’s More menu still opens the short bibliography and edition preview.
Closing that dialog returns focus to More.

Show the public average beside a single star with the rating count and any exact review total for the
same unfiltered Global read. Link this row to Reviews and its distribution. Label the reader’s own rating
separately. Keep both saved scores at two decimal places, including half-points.

Open the personal rating from the cover actions. A reader reviews the score and its audience together,
saves or clears the rating, then returns to the same action. Closing discards unsubmitted changes.
An audience change alone preserves the exact score. For both status and rating use the record’s audience
when present, the reader’s preference for new records and private when unknown. Name public writes before
submission. Signed-out readers return to the same work after signing in.

Ratings and Reviews uses the same width, heading and spacing as the surrounding Book Overview sections.
**Write a Review** is the only action beside that heading. The standalone personal rating belongs with
the work actions. Show the publishing destination in the composer where the writer can decide. A reader
can write without a rating. Saving a personal score and citing one in a review are separate choices.
The link opens the dedicated review page for the displayed Subject and the place admitted by the review list.
Guests sign in on the way to that page. Returning restores the review section of the same Book visit.
The standalone Reviews page places the same link by the list heading and preserves its search, filters and cursor.
Publication choices and the draft belong on the review page. Keep withheld or denied contributions and
retry guidance with their source in the review list.

Place the [resource More menu](development/feature-design.md#shared-interface-components) at the top end of
the Book overview, outside the sticky cover column. Save, copy and report target the displayed Subject.
Place Follow, Share and Record a footprint in that same menu when available. Keep the cover column free
of secondary action disclosures.
Keep aliases and citation export in their reading disclosures. The selected synopsis has its own return address in Sources.
The linked review post supplies its licence. The review preview and full list use the review itself for discovery.

Contents shows published volumes and hosted Web catalogues for literary series. Manga uses volumes (collected
books) and chapters (serialized installments, 話 in Japanese). A Book or Edition can list Chapter Subjects independently of its hosted Web publication. The shared cover and linked title open the exact volume. A separate Chapters
button opens its table of contents in place. An admitted membership supplies the book identity, cover and position.
Use the shared cover fallback if no image is available. Do not infer membership from a title or number.

Keep [chapter search](../apps/web/src/books/reader/README.md#finding-chapters) collapsed beside the printed
jump on an ordinary visit. Search the active catalogue, ordered volumes or selected publication. A Character
appearance can start the same search within that work. Close the search to return to the existing directory.

Hosted Contents opens a sole publication directly and offers a choice when several are available.
A flat list needs no additional container. Opening a volume or part reveals its immediate children below
the title. Keep the parent, neighboring rows and other expanded branches in place. Closing a branch
removes its descendants and stops pending child reads. No extra action label or fact sheet is needed.

Each list initially shows up to eight rows. Show more appends up to eight more, using already loaded
rows first and at most one new native window per activation. Show less returns that list to eight.
A return link may reveal a later row in the original window so it can receive focus. Keep the footer
at the end of its list and omit it when there is nothing to expand or collapse.
Chapter links preserve the occurrence, native Post, revision and digest even for repeated placements.
See [chapter navigation](../apps/web/src/books/reader/README.md#chapter-contents-and-publication-selection).

The ordinary Subject page recognizes released `schema:Book`, `schema:BookSeries` and `bf:Instance` identities,
including delivered descendants. Type names, multilingual terms and property labels come from the current native
descriptor. A Book's actual directed series membership and supplied position remain attached to that statement;
an edition's disclosed canonical work stays separate from its publisher, translator and publication facts. Sources,
unknown values and partial dates retain the shared native value presentation. Missing canonical mapping, a withheld
target and failure to read current facts are separate outcomes. Existing Terms, Facts and correction handoffs keep
their current admission; public reading does not require a correction companion.

Decision: A released Book with a directed series membership remains that exact Book; neither a numbered title nor a stated count grants a new volume Type, member identity or integer position.

Decision: Literary facts include the released work form, tag (`schema:keywords`) and word count. An absent work word count is explicitly unknown; an edition's page count never supplies work length.

Decision: Generic Recipe and software-release templates have no Statements node; the overview projects those released facts from the current anonymous page so visible copy, sharing metadata and JSON-LD stay the same. Anonymous Game work overviews SSR admitted work facts from that same page; edition destinations stay the existing inverse window. SoftwareApplication pages overlay `schema:sameAs` and `schema:url`; Person and Organization keep their existing overviews. Route pages use that same current catalogue release so home TypeList selectors stay admitted.

Decision: Book, Series and Edition Overview share the composition-owned cover, title, synopsis, available rating/review entry and essential facts. Use light/dark neutral surfaces, separators and purposeful whitespace; long prose expands in place. Long memberships, editions and related works belong in existing detailed destinations, with concise Overview links. Never repeat framed cards, action bars or identity headers, and never introduce a native select. Preserve canonical routes and supplied rating populations. Book tabs follow the [literary work layout](#read-a-literary-work). Manga overviews promote Overview, Contents, Reviews and Relations when offered. Reach other views from More and their contextual links.

Every supplied membership and Edition window is discoverable in native order within its detailed destination,
labelled by its released property and direction. Contents appends membership windows on request. Editions retains one Edition
page. Overview retains no projected stream rows. A deliberate stream change starts that exact node without a cursor.
Rows retain statement identity, repeated occurrences, direction, source references and qualifiers; a missing target
summary never becomes a link. Preparing, withheld, unavailable, unsupported, empty terminal, sparse, continued and
truncated states remain distinct from missing canonical work mapping. The native row limit applies before projection.
A new panel starts at its own native node, independently of the preview node. Older Overview
return addresses retain their node/property/direction and report unavailable focus when that row no longer appears;
recovery never guesses another row or silently forwards its cursor.
Each continuation uses the exact current node and opaque cursor. Keep each revealed row tied to its own
window for chapter and volume returns. A selected stream that disappears or changes its released property or direction is
unavailable until the reader explicitly reloads the current Subject.

Decision: Keep stream choices in native order within their destination, render one active stream, and restart a deliberate stream change at its own node without carrying another node's cursor.

Decision: the family overview keeps Works distinct from Person, Organization and Episode targets, retains und labels and citations, and lists outgoing publisher, staff and cast statements beside inverse windows. Local preview is twenty Work targets plus twenty credit targets. BookSeries inherits the CreativeWorkSeries counterparts `RelationGroups` node: inverse `rezics:crossMediaCounterpart`, limit 3, titles in all eight launch locales. Episode, person and organization kind labels complete every launch catalogue. The showcase family stories are illustrative authored responses, not recorded native proof.

Decision: A paged `SubjectList` uses its planned bounded row window on both Overview and selected views; continuation replaces that window on native `pages.read` at the selected stream node and cursor. A cursor the owner read refuses with 400 is missing.

Literary destinations open in the same tab and carry the validated single-hop return address. Returning preserves the
source window, locale, Realm Context, reader settings and focus. Explicit return links name the original native
node and cursor. Moving focus cancels automatic restoration. Subject, source incarnation, release, Context, locale,
reader or credential replacement retires the preceding reading, including A-to-B-to-A. Read retirement never clears
private drafts or cancels a command. Canonical work links use only the currently admitted native disclosure; no
parent resolver or per-target read is added.

The hosted reading link carries the validated literary address through publication selection and chapter reading.
Returning restores the originating Contents or Editions visit with its native window and reader anchor.

Decision: Previous retains at most eight prior addresses, evicting the oldest; it reloads current native facts and restores focus only when the exact assertion remains disclosed. A removed row leaves a currentness message and the available Restart or Next actions.

`subject.tsx` keeps the composition-owned literary Overview and mounts the public `LiteraryReaderEntry` on Contents and Editions. Its module exports that entry
plus `literaryWorkIdentity`, `literaryAuthorityKey` and `literaryReaderRetired`. The local `/sources` link continues to
the existing Subject Sources page; the reader does not create correction actions.

### Literary work reader Cost

The adapter starts zero requests and decodes zero additional network bytes. It shares the already decoded Subject,
related summaries and native descriptor. Choices retain at most the 16 relation windows allowed by
`MAX_PAGE_READS`; each supplied window carries its exact native `PageRead.limit` and freshness. The reader retains rows
from one active detail window, bounded by that planned limit; Overview retains no projected rows. `SubjectList` in
`platformRegistry` admits at most 24 rows (12 for paged previews), while other relation nodes keep their own installed
planned limit. Each explicit Previous, Next or target return performs one current page read through the existing
Subject route. The browser retains at most eight prior view/node/cursor/focus addresses (each existing cursor remains
capped at 8,192 characters), with no prior native payload; the serialized literary address is capped at 32,768
characters and evicts the oldest history entry as needed. The selected window retains only its native planned
rows, related summaries, qualifiers and references within the existing composition payload; no document reads are
added by this reader. The shared plan retains `MAX_PAGE_READS = 16`, `MAX_PAGE_COST = 128`, `MAX_COMPOSITION_NODES = 256` and
`MAX_COMPOSITION_BYTES = 65,536`. The descriptor uses the existing bounded definition-release vocabulary; extending
its literary admission adds no engine query. No SQL selection, scan, count or statement-history path is added.

The focused composition case at 64/512/4096 unrelated Subjects and obsolete reads records the supplied window's
UTF-8 bytes, retained projection bytes, rows and zero incremental requests/decoding. Only reads named by the current
native composition enter that projection. This is adapter evidence; it does not assert execution or growth results
for native SQL. The installed page producer has no exported whole-response byte ceiling: these measurements are
actual fixture bytes, not an invented native byte limit. Native compact selection and seeded journey acceptance
remain with their owners. Terms retain the existing 32-title/48-alias/16-description preview, with explicit overflow
advice; no facts are silently cut to meet a budget.

## Read a music edition

The ordinary Subject overview offers the [music release reader](../apps/web/src/features/catalogue/music-release-reader/README.md)
for a native `schema:MusicRelease` identity or descendant, independently of album contents and Recording readers.
`MusicReleaseOverview` uses the current Subject page's id, Context, Realm, locale, reader observation and native actions.
It names this edition's admitted album relationship, catalogue number, format, label, date, duration and ordered
tracks. Composition and recording targets retain Context, Realm, selected stream/cursor and row focus through the
existing Subject visit return. Track association evidence is behind one disclosure gate; withheld target summaries
render no target labels, links or assertion identifiers. Region and medium-level disc or side identity stay unavailable
because the current Definition does not publish the required medium grain. TBA, partial/absent dates and unsupported
configuration stay distinct. Existing generic facts and correction remain available under current native advice.

Decision: until the current Definition publishes `rezics:MusicMedium` with its release-membership relation, keep
medium/disc membership explicitly unavailable and read ordered `schema:track` works and recordings from the active definition release.
Music release admission requires the exact released `schema:MusicRelease` identity or a released descendant.
`schema:MusicRecording` is published as its own Type; `rezics:MusicMedium` stays unpublished, and listing-occurrence
Concepts on `schema:track` distinguish repeated recordings without inventing a medium. Generic release labels and
provider codes do not admit them. Duration and distribution format reuse the existing `schema:duration` and `wdt:P437`
slots. Track associations use Wikidata P642 targeting Concept as slotKey so the same recording can occupy two positions.
The composed page reuses the file-page caller `viewer` (state and `statementPropose`) and carries native Access
`actions` as a sibling; catalogue metadata includes MusicAlbum, MusicRelease, MusicComposition and MusicRecording. Catalogue 1.0.4
publishes sourced release status and episode-kind vocabulary while 1.0.3 music bytes stay pinned.

### Music edition Cost

The reader repeats at most four reads for one deliberate window: Subject, active pointer, immutable Release and one
20-row association page. It performs no target hydration or writes. The [reader Cost](../apps/web/src/features/catalogue/music-release-reader/README.md#cost)
defines subject/page byte bounds, bounded retention and retirement on replacement authority or observation. Existing
release/file companion costs and release type meanings remain unchanged.
Decision: TVSeries and TVSeason readers use one active-release work-parts stream, preferring inverse
`schema:isPartOf` and otherwise the released default; they show only disclosed TVSeason/Episode identities, retain
native relation order and position strings, and return with the same context and cursor.

### Screen work membership cost

A TVSeries or TVSeason visit reads one current Screen profile, its active and released definitions, and one work-parts
page capped at 20 rows. A deliberate continuation repeats those bounded reads for its opaque cursor; the reader does
not refill sparse pages, hydrate each member or traverse a season's episodes from the series. The native relation page
supplies each disclosed member summary, its admitted order and any string `schema:position`; absent positions remain
absent and specials keep their exact identity and position. Withheld, stale or unavailable membership remains distinct
from an exact empty page. Decision: an empty continuation with no count ends only that cursor window when `next` is
null; it keeps Previous available and does not imply the whole Work has no episodes. The reader exposes navigation
only; personal completion, current advice and mutation stay with the existing progress checklist. No Screen reader
read or navigation grants checklist authority.

## Read a story arc

The ordinary Subject overview exposes the [Story Arc reader](../apps/web/src/features/catalogue/story-arc-reader/README.md)
for an arc and for a work with disclosed arc slots. Its existing Summary supplies admitted narrative context.
Separate directed membership and sequence streams preserve native order, positions, first/last parts, qualifiers
and exact sources. An arc member can show only that work’s appearances explicitly qualified for this arc; missing
released filtering is unsupported with the existing Details path. Spoiler qualification gates the complete row,
including target navigation. Unavailable continuation is not an ending, and replaced authority retires old controls.

Public destinations keep the originating work or arc window in the same tab. Open one member
appearance window at a time. Back restores the admitted member control.

Decision: StoryArc correction entries carry the observed Context, admitted Realm, effective Definition digest and one
same-locale immediate Subject return as bounded intent. Unsupported Context or Realm is explained before the
Global-only editor mounts. A separately named Global choice drops all correction intent, retains only the public
return, and obtains a fresh Global reading; direct Global visits remain unchanged.

### Story arc Cost

Each deliberate window uses one Subject read, the existing active/immutable definition pair and at most one
20-row relation page, without target hydration. One outer and one optional appearance window are retained;
the [reader Cost](../apps/web/src/features/catalogue/story-arc-reader/README.md#cost) defines byte, cursor and stream
bounds. Current Character, correction/classification and prerequisite-deferred native acceptance remain unchanged.

The public correction entry adds only its Context ID, admitted Realm ID, effective Definition digest and one immediate
same-locale Subject return to the existing address, bounded together to 2,048 characters and UTF-8 bytes. These values
are visit intent; the correction still reads and writes through the unchanged Global native contract. Unsupported
Context or Realm adds no editor reads. Choosing Global retains only the public return and uses the correction's
existing active/immutable Definition and current advice reads. Returning is a normal navigation to the original
Subject address and obtains a fresh admitted public reading, including the existing arc reader; it retains no response
body or assertion locator. This adds no native rows or retained response and does not change the reader's Subject,
Definition or relation-page costs.

## Read a Recording

The ordinary Subject Recording overview reads only the current disclosed identity, duration/version, and qualified
performer, composition and release associations admitted by that subject's pinned immutable definition release.
Recording, musical work, album and release remain distinct identities. Each association preserves its declared
direction, role/time qualifiers and exact target; unsupported vocabulary keeps the existing Facts and correction path.
A Recording supports a private Copy, including its platform, independently of a Copy of an album or release.

Decision: A Recording overview preserves each property's declared direction and exact target identity, and carries its
exact statement focus in the current Subject address with at most one validated nested `via` return intent.

### Recording Cost

The reader uses the existing Subject page read plus one read of its exact immutable definition release. It adds no
Subject, provider, playback or per-association reads; an incomplete relation window continues through the ordinary
bounded Relations view.

## Read a music place, area, event or instrument

Decision: `schema:Place` and `schema:Event` are concrete generic identities; `schema:MusicVenue` and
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

Related Subjects open in the same tab and locale. Carry the admitted Context and a validated return to the source.

Decision: carry the admitted Context through every music-context read and stream address; mark unsupported Realm or
target/return destinations explicitly, and label any fresh Global visit as general.

The dedicated MusicContext reader requests the admitted Subject and selected relation page with the same observed
Context. A legacy direct visit with no Context keeps the installed Global default. The reader has no Realm operand: it
states that Realm is unsupported, reads a supplied Context only, and offers a separately named fresh Global reading
when Realm-only intent cannot be read. It never presents that Global reading as the Realm observation.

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
per-row request, recursive traversal or write. Context adds no native request or row. Source bytes are the current
Subject and selected relation responses under their native bounds. The serialized current address is capped at 32,768
UTF-8 bytes, and the reader keeps at most eight cursor addresses plus its current accepted page in memory.

## Create a catalogue subject

The ordinary Subject header links to [catalogue creation](catalogue-editing.md#choosing-a-creation-page).
The directory, active Type choices, match search and generic initial terms and facts belong to
[direct identity intake](catalogue-editing.md#browser-flow-direct-generic-identity-intake). Opening a matching
Subject keeps its existing identity. Creation never merges identities or assigns a client-generated Subject ID.

The ordinary creation entry remains an SSR anchor to its existing destination. It needs an explicit 44px target
on phones and coarse pointers, full label wrapping and visible focus through the complete creation journey,
without editing frozen generated button variants. The [quality finding](research/quality-round3-backlog.md#catalogue-entry-make-the-linked-creation-action-a-real-phone-control)
is source-only geometry evidence, not a measured current visual result or a separate link-repair delivery.

The data-language tags on names, descriptions and aliases are independent of the interface language.
One name is required per entered language. Descriptions and newline-separated aliases are optional.
Later field contributions use their separate editor.

Submission uses the generated `POST /v1/subjects` ItemInputSchema body and the existing session BFF, CSRF check
and native idempotency key. A confirmed response means **created**, not a pending proposal: initial facts are
virtually accepted and adopted in Global. The same native client reads the exact returned ID without bearer
fallback, carrying the native write session token into that ordinary read. A successful read supplies its canonical
localized subject address; a failed or concealed read never becomes a fabricated page or a different identity.

Definitions loading, no available Types, signed-out, denied, invalid, conflict, unavailable and saving have explicit
states. Errors link to controls. Server value rejection refreshes the active release while retaining the draft.
An uncertain submit freezes the exact draft and idempotency key for retry; concurrent clicks issue one command.
Decision: Literary keyboard Add focuses the exact new assertion's value-state control; pointer additions, rejected additions, moved focus and retired rows or workspaces never restore that intent.
Game creation retains multilingual terms, per-Type rows and applicable sealed commands across unavailable metadata refresh, blocks new intent until recovery, and binds known initial-fact correction links to stable rows and inner controls; unsupported pointers stay in technical details.
Album and Game creation clear a withdrawn or newly occupied single-valued initial-field choice, explain it beside the chooser, and require deliberate current re-selection even if that field returns; authored facts, multilingual terms and sealed commands are retained.
Album and Game keyboard Add focuses the first editable control of the exact acknowledged initial assertion by stable row identity; refused additions retain the choice, and pointer additions, moved focus and retired admission stay quiet.
Game creation confirms removal of populated optional initial facts locally, including selected items, qualifiers and references; Cancel or Escape preserves mounted controls and restores trigger focus, confirmation focuses a surviving control, blank scaffolding may remove immediately, and current command locks apply to open confirmations.
A key conflict requires explicit review before a new request. A confirmed creation with an unavailable reader
keeps its exact ID and offers an ordinary read retry without creating again. This private, uncached form is noindex.

Independent Publication recovery keeps local values visible but disables editing and creation while the current work
reading is unavailable. Refresh start hides the previous work title and links; only a fresh read for the same work
restores admission, and an unresolved command retries only after an explicit action with its original body and key.
After a current keyboard addition, focus moves to that admitted field's first value control (quantity amount, time
precision, otherwise its first edit control); rejected, stale and pointer additions do not redirect focus.

Character creation keeps multilingual terms and optional initial facts in semantic field groups using the shared
content frame; terms use one column on phones and two on desktop. Confirmed creation leads with its status and
reader actions, with the exact returned ID in labeled technical details; concealment and unavailable-reader
messages remain visible beside the read retry.
Decision: Character keyboard Add language or fact focuses the exact admitted stable row's language input or fact group; pointer additions, moved focus (including away and back), and retired or replaced rows, readings or metadata stay quiet, while removal keeps its existing handoff.

Character creation guards router and unload departure while a language row or initial-fact property is staged, a
term is edited, or a create is unresolved; Stay retains local controls and exact retry intent, while Leave retires
local recovery without cancelling a sent native operation.

Choosing an existing Character or another credited work uses the replaced holder’s departure decision: Stay retains its draft, selection and exact unresolved request; Leave retires that local holder and its callbacks, and the first reviewed destination stays fixed. Classification keeps its separate boundary.

Character creation refreshes rejected metadata independently of the public current reading, retaining editable terms,
facts and correction links on refresh failure with a metadata retry.
An explicit successful required refresh revalidates retained input before new commands; retired facts stay private
until corrected or removed, while unresolved commands keep exact replay. Populated language rows and staged facts
require row-local removal confirmation with Cancel; surviving inputs retain their stable correction targets. Uncertain
submissions keep removal and editing locked to the original request.
When refreshed Character definitions withdraw an additional field choice, return the chooser to its prompt with an explanation and disable Add until deliberate valid re-selection; preserve authored input and never restore the choice automatically.

Character selected-work admission uses the current exact descriptor for that work's actual Type, independently
of the Character's Release. A failed or mismatched descriptor is unavailable; a missing or unsupported Type is
ineligible. Failed reads retain the selected address and private drafts behind the current-reading boundary.
Decision: picker admission reads each result's actual Type, whose properties already include inheritance, rather
than probing its presentation bases. The existing eight-result picker deduplicates actual Types, requiring at most
eight exact requests, or eight Type and 512 property points under the 64-property descriptor limit; it never pages
the Type directory. Actor-support guidance describes only the selected work. Character fields and native credit
validation still require complete effective property, qualifier and reference definitions; a partial descriptor is
not a replacement Release and cannot supply missing support definitions or reinterpret stored pins.

Album creation resolves rejected submitted indices to stable assertion rows and authored language controls; following an invalid correction explicitly reviews a new command, while conflicts still require Review and uncertain commands remain sealed. Unknown addresses remain inspectable without a correction link.
Album creation freezes retained private controls and shows complete assertion snapshots while metadata is retired; explicit refresh restores only admitted definitions, keeps retired facts for deliberate removal, and leaves exact uncertain retries and created-reader recovery independent.
Album creation confirms populated initial-field removal locally, including meaningful qualifiers or citations with a blank main value; Cancel or Escape restores the trigger, confirmation focuses a surviving control, and blank scaffolding may be removed immediately while sealed rows remain locked.
Album qualifier removal confirms populated values locally with Cancel or Escape, retains selected summaries and stable private control identities, and focuses a surviving qualifier or Add qualifier after removal; submitted indices still resolve against the exact command, and current draft locks apply to open confirmations.
Decision: Album and Screen nested qualifier choices stay staged until explicit Add, admit one instance per qualifier property up to the 16-part limit, and move focus into the new qualifier only after successful keyboard addition rechecks current metadata and parent admission.
Album creation protects retained terms and added initial-fact rows on router departure and browser unload; blank extra language scaffolding alone stays clean, Stay retains exact local and unresolved command state, Leave retires only local recovery, and confirmed native success releases protection before its reader opens.
Manga creation confirms populated initial-field removal locally, including authored metadata, qualifiers and citations; Cancel preserves the entire row, and removal focuses the next usable form control or a preceding survivor while sealed drafts stay locked.
Decision: keyboard Add focuses the named new assertion only after current Type and definition metadata admit its row; pointer additions, rejected additions and refreshes keep focus in place.
Retired Manga facts stay private and expose the complete retained statement as collapsed technical details; historical field labels remain marked stale and target labels are not presented as current authority. Populated retired rows require local confirmation with Cancel or Escape, preserving the exact row and feedback; confirmation removes only that current row and focuses a next or preceding survivor under current command locks, while blank scaffolding may remove immediately.
Manga creation protects both Type drafts on departure, including added blank facts, changed Type or independent-publication confirmation; Stay preserves the entire workspace and exact retry, while Leave retires local recovery without cancelling a sent command.
Manga creation resolves rejection addresses by decoded property and assertion index to stable draft rows and
supported inner controls; ambiguous or unsupported addresses stay at their named section with technical details,
duplicate-language feedback targets the later row, and unavailable sessions offer a sign-in check retry.
Removing an unsent Manga qualifier keeps the assertion and sibling drafts, confirms populated values locally with Cancel, clears obsolete submission feedback and returns focus to Add qualifier; retained controls keep their identities and sealed commands freeze removal.
People creation resolves only its produced assertion and editable scalar or citation parts to stable, named controls;
unsupported addresses remain inspectable without links, and retired Types retain staged facts for explicit removal.
With a supplied work, creation retains the credit context and offers the exact returned reader through its explicit link.
People creation confirms populated initial-fact removal locally, including meaningful citations with a blank scalar; Cancel or Escape preserves the mounted row and restores trigger focus, confirmation focuses the next usable control or a preceding survivor, and current command or retired-metadata locks apply to open confirmations.
People creation keeps editable private terms, facts and citations through failed metadata recovery, hides retired work references, admits only fresh reads of the original work, and blocks new commands until recovery while preserving exact unresolved retries within the original viewer and CSRF session.
Decision: an admitted keyboard Add fact focuses the new field's first scalar control (including its value-state selector); pointer additions and metadata refreshes stay quiet, and focus movement or holder retirement cancels the handoff.

Screen creation resolves submitted assertion indices to stable row and nested-part identities, links only supported value, qualifier and citation controls with human field labels, and preserves sibling assertions and citation groups when correcting; a blank citation remains editable until explicitly removed, unknown addresses remain technical details and uncertain commands stay sealed across metadata recovery.
Decision: a keyboard-added initial assertion focuses that row's primary value control after admission; pointer additions leave focus at Add.
Screen creation confirms removal of an unsent initial fact containing a value, meaningful qualifier or citation content; Cancel restores trigger focus and preserves the complete row, while removal focuses the next usable control or a preceding survivor and obeys the current draft lock.
Screen creation confirms populated qualifier removal by stable part identity; Cancel or Escape retains picker summaries and restores the trigger, while confirmation focuses the next qualifier, a preceding qualifier or the parent control, in that order, and obeys current command locks.
Screen citation removal confirms populated URLs by stable part identity, preserves the complete draft on Cancel or Escape, and focuses the next citation, a preceding citation or a parent control after confirmation; blank citations remain editable until explicit removal and current command locks apply to open confirmations.

Existing Screen correction reloads retire the public reading before transport starts. Only a fresh matching result restores public fields and proposal admission; mounted private corrections retain their drafts and exact sealed retries, while callbacks from the preceding reading stay retired after equal-subject recovery.

Album, Manga and Recipe creation confirm removal of each populated unsent language row, including language-only input; Cancel or Escape retains its inputs and correction targets and restores trigger focus, while confirmation removes that stable row only, focuses the next row or Add language, and obeys current command and metadata locks.

Album and Manga creation hand keyboard Add language focus to the exact newly admitted stable row's language control; pointer additions stay in place. Focus movement, including moving away and back before mounting, or retirement of the row, metadata, Type activation or workspace cancels the handoff; rejected additions and background changes never move focus.

## Create and correct a recipe

`/{locale}/catalogue/recipe`, linked from catalogue creation, creates a released `schema:Recipe` with initial
terms and explicitly entered facts. The recipe's ordinary subject page links to
`/{locale}/subjects/{id}/{slug}/recipe` for later field proposals. Both routes use the existing shell and session
BFF; the correction route resolves the canonical subject address first.

Decision: recipe correction carries the source reading’s observed Context and existing public Realm selector through
canonical redirects, its private session and native Subject read; only a matching Global read can offer the existing
Global candidate editor. Other Contexts show an explicit limitation and retain their Realm return address. Opening
Global is a separately named destination that drops the earlier correction intent. The Subject entry remains an
overview; an explicit recipe-local property/statement/holder locator selects only a newly disclosed exact occurrence,
never an equal value or row index. Malformed, duplicate, incomplete or foreign address fields are invalid. The local
address is capped at 8 KiB and contains no public payload, evidence, native advice, credentials or candidate tokens.
A reading refresh retires unsent evidence comparison even when its draft is unchanged; a changed or withheld source
locks fresh submission while sealed uncertain commands keep their original bodies. Recorded proposal success remains
visible if its subsequent current read fails. A recipe editor return carries one canonical same-locale public Subject
address capped at 8 KiB, preserving at most one existing `via`, plus the last explicitly selected source-backed row
and its keyboard/pointer origin. The Subject page re-reads before admitting that row; keyboard focus returns only
when Subject, Context/Realm and the exact disclosed occurrence still match. Otherwise it reports the changed,
removed or unsupported destination and links a fresh recipe entry. Contexts without a public Realm get no guessed
destination. The mounted route, review retirement and exact uncertain replay continue to use the existing caller and
session lifetimes.

The explicit Context changes no native read cap: one anchored Subject read (at most 512 descriptive facts, up to 12
preview rows per admitted relation property and the existing at-most-256 related-summary plan), one active Definition
pointer and one immutable bundle. Private action advice adds one existing two-resource viewer-action batch. No new
method document request, per-ingredient fanout or candidate collection is introduced. Existing authored method bodies
remain with their original document reader. The 8 KiB address bound is independent of those payloads; these UI bounds
do not establish native SQL growth. Candidate windows retain their native page contract.

Only effective fields present in the active native release appear. Ingredient monolingual text is separate from
the released material relation `wdt:P186` and dietary Concept claims. Linked targets come from the existing subject
picker and are admitted against the released targets; typing an ingredient or diet name never creates a claim.
Cooking time and yield use the released quantity schemas and explicit unit choices. Definition labels follow the
interface locale; term and ingredient languages remain explicit data values.

Instructions use the shared rich text editor and native inline authored document input, with an explicit language,
SPDX licence and confirmation that the writing is original. Correcting an existing method starts an explicit new
replacement document. The original document reference is preserved; no rich body is silently flattened or fetched
from an external recipe site. Citations use existing native references and never confer prose or image rights.

Creation sends initial statements through native subject creation, whose facts are initially selected in Global.
The confirmed UUID alone supplies the ordinary canonical reader; an unavailable reader can be retried without
creating again. Later per-field submissions create candidates awaiting review and leave the current reading
unchanged. Each field retains its own draft and request key after uncertain responses. Comparison, acceptance and
selection reuse the existing candidate review controls and native decision heads. Current denial, concealed data,
invalid input, conflict and unavailability remain distinct from an empty recipe profile.
Recipe recovery retires public current markup through failed reads, retains mounted private drafts, permits explicit
replay of sealed commands with their original requests, and restores authority only from a matching fresh read.

Recipe creation rejection focuses the first known correction; editing clears only that control's feedback,
and unknown server addresses stay unlinked until validation runs again. Errors retain stable language and fact
row identities when another row is removed. Corrections preserve all other terms, facts, instructions and original
declarations; document and subject-picker errors describe their field groups and lead into the editable control.
Removing a populated unsent recipe field confirms locally, including authored text, language, licence, original-work declaration or citations; Cancel or Escape preserves the row and sibling feedback, and confirmation focuses the next usable control or a preceding survivor while sealed commands stay locked.
A successful refresh that withdraws a selected additional Recipe field identifies the stale choice, returns the chooser to its prompt, preserves entered terms and rows, and keeps Add disabled until a currently admitted field with available single-value capacity is deliberately selected.
An admitted keyboard Add focuses the first usable control in the exact new Recipe row, with its heading as fallback; repeated properties use row identity, and pointer or refused additions, moved focus, removed targets and retired editors never replay orientation.
Decision: Recipe keyboard Add language uses the shared specialist handoff to the exact stable term ID's language control, admitted against the same current read and workspace; pointer additions and cancelled or retired intent stay quiet.
An admitted keyboard Correct focuses the first usable control in the exact source-backed Recipe row, with its heading as fallback; pointer or refused corrections, moved focus, removed targets and retired reads never replay orientation.

Decision: the seeded Recipe and Quotation reading and correction journeys are native host tests (`apps/web/tests/semantic-journey-recipe-seeded-journey.host.test.ts` and `apps/web/tests/semantic-journey-quotation-seeded-journey.host.test.ts`) on the owned native harness, because a worker cannot start the persistent local stack; their acceptance evidence comes only from a native run on check hosts.

## Correct names and descriptions

The subject header and compact view frame link to `/{locale}/subjects/{id}/{slug}/terms`. This private companion
editor follows the [multilingual terms browser flow](catalogue-editing.md#browser-flow-multilingual-subject-terms),
keeping the exact native subject, explicit per-language changes and recoverable drafts through conflicts.
Terms edit and native selection callbacks share the language-opening admission witness; returning to a language or unlocking never revives retired callbacks, while current native selection stays quiet under its existing rules.
Rejected term edits offer at most twelve distinct language/field correction routes from exact known pointers to retained drafts; each selects that language and focuses its replacement input or mode with associated guidance, while malformed or unknown pointers remain general failures and raw detail remains secondary.
Decision: keyboard Terms Add language and unsaved-language resume focus the first explicit edit's value or mode (name mode for a new draft), or the language-labeled draft heading for a locked retained draft; invalid tags focus their associated error input, while pointer use, native selection, moved focus and retired admission stay quiet.

## Add an edition or release

The work's Editions view and a work header that supports Editions offer
`/{locale}/catalogue/publication?work={id}`. The editor requires the exact readable existing work; missing or hidden
work is concealed, and a merged identity is not silently substituted. Discovery opens the existing search page
before creation. A separate confirmation identifies an independent publication: a file, language/format combination,
personal Library Copy or distribution event alone does not establish this grain.
Publication independence uses a native checkbox button so validation links focus the visible control.
Explicit keyboard Retry or definitions Refresh preserves a surviving meaningful opener (still inside the visible article, not an old error boundary's hidden button) or focuses the current form/review heading, unsupported-profile state or failed-read recovery; pointer, automatic, moved-focus and retired recovery intent stays quiet.

Only emitted profiles and effective fields are offered: Book editions use `bf:Instance`, video works use
`rezics:AnimeRelease`, and software/game works use `wd:Q20631656` where the released work target permits it.
`schema:exampleOfWork` identifies the work; the released AnimeRelease `bf:hasPart` means an included work instead.
These are separate native relations, not an invented anthology Type. Definition labels follow the interface locale;
the entered name's data language is independent. Optional ISBN, identifier, date, publisher, language and page facts
use their released schema. ISBN text is retained without guessed normalization, date precision and quantity units
are explicit, and publisher selection uses existing discovery summaries and real subject IDs. An entered citation
supports the work link and entered facts. Work credits, word count and progress are never copied.
Creation error links address exact current scalar parts and the editable citation; unsupported or retired addresses
remain general diagnostics.
Populated optional publication facts require local removal confirmation with Cancel; empty scaffolding may remove immediately, Cancel restores trigger focus, and confirmation focuses the next usable control or a preceding survivor while preserving sibling facts, publisher summaries, terms, independence and the shared citation under the current command lock.

The form uses the same generated `POST /v1/subjects`, session BFF and CSRF path as generic creation. Native creation
selects initial facts in Global; it is not a proposal-only result. Success reads the exact returned UUID through the
ordinary current reader and opens its canonical address. A concealed or unavailable reader offers only a read retry.
Definite refusal preserves the draft and key until an explicit edit; uncertain delivery freezes the original command
for exact retry. A conflict requires explicit review before a new request. Rejected values refresh current definitions
without discarding the draft. After a definite definitions refusal, keep the exact staged relation and all facts
visible; validate them against the producer's current profile and schema, including selected publisher targets.
Keep the original labels of staged choices when their definitions disappear, with exact property/value details for inspection.
Unsupported choices require explicit change or removal, and a separate review starts a new command/key only after
requirements reload successfully. A missing profile keeps the draft inspectable until a supported profile returns.
The private editor is noindex and does not infer ownership or media permissions.

## Inspect an exact release and correct admitted metadata

`/{locale}/subjects/{id}/{slug}/release` is a private companion of an existing edition or release. The compact
subject frame's Contribute menu offers it for `bf:Instance`, `rezics:AnimeRelease` and `wd:Q20631656`. Subtypes
admitted by the current descriptor remain reachable at the same URL. The shared composition View enum and generic
`$view` route stay unchanged.

The page distinguishes the canonical work (`schema:exampleOfWork`) from this concrete edition: language, platform,
region, format, publisher, developer and identifiers stay on the release. A missing work link, a concealed related
work and an unreadable work identity are separate states. Work, edition, alternative release and provider file stay
distinct objects.

The exact release, catalogue file and domain profile readers present admitted source records through the same
list. It retains source order, renders licence and attribution independently, and links source names or licences
with absolute HTTP(S) addresses. Each reader supplies its own empty state and any links to expanded evidence.

Decision: native `readCopyWorkDisclosure` is the completeness-aware copy/release-to-work batch; the ordinary
Subject relation adapter shows complete-empty and withheld work controls without leaking hidden members, and
Commerce keeps FullCopies and inventory adaptation. Unpublished merge mapping and mixed home cuts stay
`unavailable` on that batch; they do not leak a terminal or mixed membership.

Release date uses the released time property. Exact day, partial year/month, explicit TBA (`somevalue`), explicit
no-value, an absent statement, invalid concrete values and unsupported precision or calendars remain distinct. Only
`somevalue` is TBA. Signed and extended years retain their sign and digits without converting through a bounded Date.
Status and
region appear only when the current descriptor admits those properties; otherwise the page names them unavailable.
Decision: Missing release time calendars keep the existing Gregorian reading; explicit non-Gregorian calendars stay unsupported.
Admitted status is `schema:creativeWorkStatus` on the exact work or release holder; completeness of a particular
release for its work is the `wdt:P31` qualifier on `schema:exampleOfWork`. A status Concept is never used as a date.
Historical accepting meaning is the statement's pinned `rezics.release` digest, shown separately from the current
editor admission. An explicit correction review is required after configuration changes.

Directed release-to-release streams appear only for admitted item properties whose targets are released edition
types or descendants, including `wdt:P155` chronology and the native `rezics:releaseSupersedes` replacement relation.
P155 means follows; release replacement does not imply chronology. Work-targeted CreativeWork relations stay on the
existing relation editor. Unknown source codes stay visible as provenance on the
`schema:sameAs` qualifier of that follow as an exact http(s) URI; compact source codes are not URL values. Native edition
creation, source mapping and adoption remain with Imports. Missing producer capability is named unavailable; Web
does not fork native commands. One composed `POST /v1/pages:read` response carries selected facts with independently
cacheable public reads and private, no-store viewer/actions derived from native Access for the actual caller.
Catalogue file/group pages keep nested `viewer.actions.statementPropose`; other Subject pages return a kind-based
`viewer` and the existing viewer-actions envelope as top-level `actions`. Nested catalogue `viewer` and kind-based
`viewer` are never mixed on one response. Decision: ordinary Subject `actions` reuse `POST /v1/viewerActions` rather
than a second Access check.

Correction reuses Subject facts and the relation editor for the exact selected assertion, then returns to this
release. Native-return links keep the work, existing publisher target selection, candidate reader and Changes.

Decision: VNDB `releases_supersedes.id → rid` maps to the native `rezics:releaseSupersedes` relation; P155 remains chronology, and P1365/P1366 remain Organization replacement.

### Current release visits

The release companion accepts the public UUID `context` selector, defaulting to Global only when it is absent.
Malformed selectors and unsupported search intent are rejected. A `realm` address is explicitly unavailable to this
native reader; it is never treated as a Context or replaced with Global. Canonical identity reads use that selected
Context and preserve only validated review and return intent. The mounted caller session retains its original
admission, query key and retirement rules.

Identify the current release, work and date together. Show the relationship selector beside the related
releases and files, before supporting fact groups and sources. A current selection opens directly under
its occurrence, including on a phone. Close or Escape returns to the exact disclosed control if it survives,
otherwise to the relationship heading. An open correction keeps the existing draft protection.
A stale selection without a current row reports its status at the list boundary.

Decision: explicit non-Global release visits offer other release companions in that exact Context; Work, File,
Sources and Changes visits are unavailable until those destination owners expose a compatible Context selector.
Their Global visits use the existing Subject `via` return facility. File and Changes routes expose that validated
single return link without changing their reader or command controllers. A missing target label is unavailable.
Decision: the installed release entry and editorial menu share one address description; an observed Subject Context stays explicit in the release URL, and one same-locale, same-Subject public origin is attached through validated `via` only when its Context matches. Menu collection adds no reads or selection identity.
`SubjectFrame` passes `context ?? frame.context` as the optional outer selector and the current pathname as a candidate immediate origin. The shared release entry description uses `releaseSearch` and the canonical `subjectHref` route; an absent selector remains absent for a legacy direct visit, while a supplied selector is validated and retained. The origin is kept only after `subjectVisitReturn` accepts the same-locale, same-Subject address with the same explicit Context and no nested `via` or other search intent. A malformed selector never becomes Global. If the origin is invalid, incompatible or over budget, the release still opens in its selected Context without a return link.
Release relations retain their released property and direction; qualified duplicate occurrences remain separate.
Work binding and exact association inspection include their supplied qualifier and reference parts and historical
release pin. File associations inspect that current row locally and restore its evidence control without reading the
File as a release detail; the File destination keeps its existing producer. Whole-association spoiler controls cover labels, links and evidence.

One closed `#release-reading?visit=` locator identifies the original release UUID, Context, definition digest,
subject revision, current stream/cursor, exact holder/statement/target and statement revision, and intended focus.
Its complete address is at most 8,192 UTF-8 bytes, including escaping; it contains no evidence, credentials, native
session token, commands, arbitrary URL or nested return chain. It is validated by the existing Subject visit API.
An explicit return, browser history return or return from another tab performs a fresh native visit. Only an exact
current occurrence restores inspection and row focus. A changed release revision or definition discards the old
cursor; removed, concealed or repointed occurrences announce the change and focus the current association section.
No later page is scanned. Destination detail failure retains the independently admitted source reading. Missing
return intent starts a usable current stream. Restart discards the old locator and cursor history.

The reader retains one current projection, eight cursor addresses and one return locator. It preserves the 20-row
association request, native maximum of 100 and four installed visit components. Decision: each release component has a Web projection
byte ceiling equal to the installed descriptor limit (4 MiB), subordinate to any tighter native limits. The complete
encoded payload, including summaries, qualifiers and references, is charged before expansion. Existing descriptor,
subject property, association and selected-detail row ceilings remain 1,024, 64, 20 and one. These ceilings describe
Web admission, not native database work; the visit adds no database operation or per-row hydration.

## Inspect catalogue file metadata and its release group

`/{locale}/subjects/{id}/{slug}/file` is the companion for an admitted catalogue file or release group. The frame
offers it for `schema:MediaObject` files and `rezics:ReleaseGroup` source groups when those exact type IDs are current.
`schema:MediaObject` is the file class; a second local file alias is not published. `rezics:ReleaseGroup` is the
distinct source-group grain and is not a file, release or personal copy. The page does not publish `wd:Q55327` as a
group type. Until Semantic publishes these types in the active release, the page names
the profile unreleased. Hashes, size, codec, language and quality are catalogue statements. They never prove the
viewer possesses, matched or consumed the file. A file is not an AnimeRelease. Group credits render independently
from creator credits. File association does not create progress completion. Web does not upload, scan, hash-match,
synchronize AniDB, download or store a private MyList.

The ordinary Subject overview also shows an admitted catalogue-file reader. It uses the same typed Subject read and
only relation rows already disclosed by that page. It groups identifiers, technical and language facts, generic facts,
group facts and qualified credits; it keeps file identity, release or episode associations, work identity and owned
copies separate. Statement version, qualifiers, references, exact units, unknown values and source records remain
visible. A concealed target stays concealed, and a retired relation cannot create a destination link. No target is
hydrated for this reader.

Related episode, release, file and group links keep their admitted direction and kinds. They open the exact disclosed
ordinary Subject in the same locale and carry one validated `fileSource` identity with bounded local evidence keys back to the reader. The
existing `/file` profile remains the correction path, with the exact selected assertion, revision recovery and a
return to that anchor. Correction is offered only for the currently admitted type in the existing candidate context.
Native subjects, links and candidates remain the implementation.

Decision: use `schema:MediaObject` for catalogue files and `rezics:ReleaseGroup` for source groups; `wd:Q55327` is Échevannes, France, not a release-group class.

Decision: a File target visit carries one local `#catalogue-file-reader?evidence=` receipt, never a nested visit stack or arbitrary return URL. It retains the original source UUID and canonical slug, existing public `realm` selector, resolved Context UUID, Definition digest, group and exact assertion key. Native statement ID, release and revision remain part of that key; associations also retain direction, property and original holder. Qualifier and reference item visits retain their local part index, return to their owning assertion and focus that exact part only while its revision still matches.

The consumed entries are `subjectHref`, the ordinary Subject route's `realm` selection and current `publicHref`, `CatalogueFileReaderOverview` over the current composed `SubjectRead` and finite `profileRelationPages`, and `CatalogueFileReturnLink`. The Subject shell passes the current address and reader spoiler level through; its Context link preserves this validated receipt without adding `via` or replacing its source population. No shared return facility is introduced. The existing correction profile and candidate Context admission retain correction ownership.

Decision: the existing `/file` correction receiver accepts one optional public origin containing the observed Subject and Type, Context, Definition, selected Realm, exact optional property/statement/holder locator, and one same-locale immediate public return. It treats that descriptor as intent only, runs the existing Global native profile read and current advice, refuses selected Context/Realm explicitly, and offers a separately named fresh Global visit that drops the selected intent and locator. `CatalogueFileProfileEntry` exposes `origin?: { subject: string; type: string; context: string; definition: string; realm?: string; returnHref: string; selection?: { property: string; statement: string; holder: string } }`; the File reader and outer Subject page owners pass their observed values and already validated current return without synthesizing selection evidence. The receiving surface refreshes its current profile after an acknowledged existing command; the reader re-reads the public return and focuses only a selection it still admits. The mounted public File reader now supplies that origin from its current admitted reading under the existing advice and Global-only entry policy. Overview invents no locator; only disclosed current own-Subject scalar evidence in the producer's supported fields selects correction. Association and qualifier returns remain public evidence only. Missing current address/Definition or an origin exceeding both producer ceilings (2,048 characters and 2,048 UTF-8 bytes, encoded and decoded) reaches the existing restart state without dropping into legacy Global correction. Return reuses the original one-attempt-per-address lifetime and cancellable focus owner; connected visitor focus and reader retirement win. One origin adds no native calls or wider stream/page/detail/cursor caps; correction and return retain their existing bounded reads. A Realm in an origin must match the actual admitted public return Realm.

Returning enters the current Subject route and resolves the key against that read, not a retained response. Only an exact current assertion in the same resolved Context and Definition restores inspection and focus. Changed, missing, historical, concealed, unavailable and retired readings explain the outcome and focus the current group or reader. The URL receipt is consumed once per address incarnation; session/cache/Context replacement cannot replay it. Complete facts, associations and inspection evidence use the existing `spoilerLevel`/`SpoilerGate` controls, with concealed association evidence unavailable rather than an identifier fallback. Missing released labels stay unavailable.

## Release and file visit cost

One selected release or file/group visit uses C = 4 installed components: descriptor, subject, one association page
and at most one explicitly selected detail. Calls per visit are at most C. Web projection and retained response state
are O(∑ L_i + ∑ B_i) for that visit, independent of catalogue/file history N. Each continuation replaces its page.
Correction uses a fixed addressed native command/readback sequence.

The release entry address adds no producer read or SQL during rendering or editorial menu collection. Its complete
canonical local URL, including any percent-encoded `via`, is capped at 8,192 UTF-8 bytes; a retained origin also fits
the existing 8,192-byte release/Subject return bounds and the tighter installed route parsers. Over-budget origin
intent is omitted whole, never truncated, while the explicit release Context remains. Opening the link uses the
existing canonical route admission and current four-component reader.

The `/file` receiving visit adds no native read family: it reuses the existing profile window of one Subject read, one immutable Definition read, at most one 20-row association page, and the existing optional one-detail admission (2–4 profile requests). An exact admitted locator can open the existing candidate review, whose `readSubjectCandidates` path supplies current release, candidate and authority reads without target hydration. The existing statement refresh remains one Subject read, active Definition pointer, immutable Definition and one viewer-action batch for its two resources. The Web retains at most the bounded current profile window and a 2,048-character/UTF-8-byte origin descriptor; the native Subject and relation byte ceilings remain unavailable as documented above.

A File evidence receipt occupies at most 4,096 UTF-8 fragment bytes, including percent encoding. Its local key is at most 1,024 characters, slug 768 and Definition digest 128; UUID selectors are fixed width. For V displayed target links and T inspection controls, local address/key storage is at most O(V × 4,096 + T × 1,024) bytes plus one selected receipt; it retains no evidence body beyond the current page. One return adds one current composed page read and a linear resolution over its already bounded facts and relation page, with no per-row Subject reads, scans, document fetches, authority probes or polling. Related labels and original evidence remain within that page's existing payload/stream bounds. No new engine path or growth-dependent query is added.

The ordinary Subject file reader uses the current active descriptor already resolved by `POST /v1/pages:read`; the
response carries only the selected file/group Type and its admitted field and relation meanings. Its current viewer
and proposal action come from native Access under that caller and are returned with the page's private no-store
envelope. The Subject read and finite relation pages are reused from the page composition; the reader adds no
definition request, relation continuation or per-target detail reads. Its association rows are already included in the
ordinary page's composition bounds.

The following native caps remain producer-owned; the release companion additionally enforces the complete Web
component byte ceilings above. The File controller retains its existing admission.

| Component   | L_i (rows)                                       | B_i (bytes) | Source                                                                                                             |
| ----------- | ------------------------------------------------ | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| descriptor  | 1,024 types                                      | 4 MiB       | `RELEASE_LIMITS.types` / `RELEASE_LIMITS.bytes` in [definitions portable](../packages/definitions/src/portable.ts) |
| subject     | 104 properties per type                           | unavailable | `RELEASE_LIMITS.propertiesPerType`; subject-read bytes have no delivered cap                                       |
| association | 20 (native default; producer admits at most 100) | unavailable | Kernel relations/links `limit` default 20, max 100                                                                 |
| detail      | 1 selected subject                               | unavailable | one `GET /v1/subjects/{id}`                                                                                        |

An absent byte cap is an unavailable receiving seam. The loader never preloads one detail per listed file, never
fans out per association row, and never substitutes elapsed time for this bound. Tests
`apps/web/tests/release-fidelity-profile.test.tsx` and `apps/web/tests/catalogue-file-group-profile.test.tsx` run
populations 32, 256 and 2,048 through the same loader at initial and deep keysets, with sparse concealed endpoints
and a selection replacement. Total work across k deliberate page visits is O(k times the per-visit sum).

This journey adds no engine query, command, projection or worker path. Existing native engines remain producer-owned.

Decision: companion files follow the existing nested `$id_.$slug_.release.tsx` / `$id_.$slug_.file.tsx` route pattern.

Decision: related destinations open the exact disclosed ordinary Subject in the same locale and carry one validated
`fileSource` identity and a bounded reader fragment back to the current reading; only the admitted correction entry opens the existing `/file` profile.

Decision: selected release detail and its correction-return receipt stay local to the admitted release visit. A validated release locator revalidates the occurrence through a fresh native visit; without one, reload or a new tab starts the current release without claiming restoration. Correction receipts and command payloads never travel in the locator.

Decision: VNDB release completeness uses scheme URI `https://rezics.com/schemes/vndb/release-types` because the
importer does not declare a scheme URI for `releases_vn.rtype`; development status keeps `https://vndb.org/development-status`.

## Provider queue decisions

`/{locale}/imports/review` uses the provider queue's current prepared rows. Its selection toolbar acts on at most
20 explicitly checked visible suggestions, scoped to the current source, Context and review status. Changing that
scope clears the selection and any unsubmitted confirmation. Other pages, history and provider-wide selection are
excluded. Queue presence and source provenance never grant decision authority.

Confirmation seals each subject/candidate identity, decision head and independent action key. The session BFF
forwards the current viewer, CSRF protection and native session tokens to each existing candidate accept/reject
endpoint. Accepting is separate from adoption and publication; rejecting does not delete a candidate. Bulk adoption
is unavailable. Every success, stale head, current denial, concealed suggestion, rate limit and unavailable result
is shown separately. Failed and uncertain attempts retain their exact payload and key; retries skip confirmed
successes. An uncertain result stays sealed until resolved. A changed scope clears checkboxes while preserving
the earlier attempt; it must be revisited before retrying under a different visible scope.

The visit retains at most five opaque page addresses. Exact candidate review returns to the original scoped page
and rereads it with current authority. The candidate is highlighted only when it remains on that page and in the
selected status; otherwise the queue reports that it moved or became unavailable. An expired continuation can
be replaced only by an explicit start-over action. Source, Context, status and candidate selection are reset when
the scope changes.

After decisions, refresh the actual queue and current subject readings in parallel. Refresh failure retains the
decision results rather than claiming all rows disappeared. Missing and hidden subjects share a concealed state;
related values use supplied summaries, with no per-field fetches or private totals. An unserved queue preparation
port shows unavailable, never a fabricated empty queue or a successful mutation. Definition labels retain their
locale fallback and remain distinct from a value's data language.

## Canonical public reading

`/{locale}/catalogue/definitions` is the read-only Type and field guide linked from catalogue creation and
native scalar/relation contribution forms. It reads the actual active pointer and immutable release through
the generated client and shared release helper, or exactly the requested `release` digest for a pinned
assertion; it never substitutes the active bundle for a missing pin. Released labels and descriptions use
explicit language fallback, independently of authored value languages. Only effective emitted fields,
datatypes, qualifiers, units, multiplicity, targets and native reference or `sourceOrConsent` rules are
explained. Missing meaning, empty metadata, loading, invalid addresses, concealed definitions and unavailable
reads remain distinct. Help opens in a separate tab to retain the original draft and uncertain request; Return
to contribution permits only the existing localized creation or canonical subject editor address, including
its selected field and statement. A specialist creation form names the selected Type in the current language,
keeps the exact ID in technical details, and leaves general work and edition guidance to the directory.
Its guide may link to the direct specialist entry. Private handoffs and contextual drafts stay in the original
tab, with no substitute link to generic creation. A pinned field opened from that editor can compare the original exact
release with the current admitted definition of the same Type and property; unavailable pinned data never
becomes the active bundle, and the comparison does not rewrite or submit the contribution. Current authority, validation and writes remain with those editors and their
private session BFF; the guide has no mutation or publication controls.

The current type, property and release address owns the guide selection, including when a mounted guide is
reused or history returns to an earlier address. A type chosen locally remains selected across ordinary
rerenders of that address; navigation to another definition address resets it before showing content.
Changing only the validated return destination does not discard that local choice.
An explicit guide retry keeps one disabled busy action until its read settles, then focuses the returned field or Type heading (the guide heading if neither exists), or its truthful empty/failure boundary; initial, hydrated and retired-address reads never move focus.

Subject reading starts from the current canonical identity, then exposes admitted facts and documents, traversable relations, editions, credits and original evidence. Work, edition and agent identities remain separate until their native identity authority relates them. Presentation follows released definitions. The adopted [subject design research](research/web-subject-design.md) is background evidence; current owner contracts and native authorities govern behavior.

One Subject composition owns the public reading. It places identity before specialist evidence, settles optional readings independently, renders Character text only from exact admitted document selections, and shows public offers only from current API-positive responses.

### Original authored catalogue text

`/{locale}/subjects/{id}/{slug}/authored` opens from the existing subject header actions. It retains the exact
canonical subject identity and offers only document-valued fields admitted by the active emitted Type metadata.
The private, noindex composer prepares the current session before its CSRF-protected server actions run. Field
labels follow the existing locale fallback; the authored text's BCP 47 language is a separate explicit input.
An unavailable or concealed read never supplies a cached document or a privileged public fallback.

Decision: Generic authored entries and the collected contribution menu carry one closed public observation in
`origin`, independent of synopsis `via`. It contains only the Subject, actual Context, optional Realm, locale and one
compatible immediate public return. An observed Global visit without Realm uses the existing authored chooser, field
and advice reads. Other observations stop before Global canonical or editor reads and offer a compatible public
return plus a deliberate fresh Global authored visit that keeps only that validated return. Generic returns restore
the current public heading without assertion focus. Invalid or conflicting observations remain explicit; legacy
bare entries remain valid. Public intent carries no assertion, body, draft, credential or command authority.

The shared rich-text editor starts with an empty Text-profile document for a **new replacement candidate**. It
never preloads, flattens or edits the current document. Existing candidates and all their formatting remain intact.
The contributor declares authorship, enters an SPDX licence or LicenseRef and supplies the supporting citation URL
required by the native statement contract. A citation supports the field; it does not license copied text. Provider
names never determine a licence. Withheld text, user posts and recipe-site methods are not authoring inputs.

Submission uses the existing generated `POST /v1/subjects/{id}/candidates` statement input with inline
`value.content: {document, licence, language}`. The public `@rezics/document` snapshot and native validation govern
shape, language, licence and the 2 MiB canonical byte limit; authored media nodes are refused. There is no new body,
upload or Source-metadata writer. A returned candidate means proposed and awaiting review, never published.
Draft, validation, saving, denied, conflict and unavailable outcomes remain distinct. An uncertain retry freezes the
exact document, statement and idempotency key. A key conflict requires explicit draft review before a new request.
Refreshing definitions or public reading retains the draft. Discard clears only the selected unsent replacement,
including its original-work declaration, and resets the composer with empty undo history; text or nonblank
language, licence or citation requires confirmation with a keep-editing option. Other drafts and public text stay
intact; submitted, uncertain and stale commands awaiting explicit review cannot be discarded locally.
Each discard question binds its original unsent replacement and retires synchronously on Cancel, Confirm, replacement, edit or reading retirement; only a current keyboard action whose question holds focus returns focus to the discard control or fresh composer, while pointer and background actions make no forced focus handoff.

Review opens the existing candidate comparison for the exact returned candidate and field. Its actual statement's
document locator is read through `GET /v1/documents/{id}` with the viewer identity and native session position.
Candidate, subject, language and digest must match before the body renders. Missing, hidden or erased documents
share the neutral unavailable notice. Candidate pagination stays explicit; an absent candidate on a page supplies no
invented body. Acceptance and selection keep their independent native heads and confirmation controls.

The current public text is read independently without the editor's bearer, using the selected rank and existing
language fallback. Its body also comes from the ordinary document endpoint, with current Content disclosure and
rights. Current citations render separately from the work's actual document licence. After a decision the composer
reloads that public statement and body; a receipt or the editor draft never becomes public truth. The overview link
continues to the actual canonical public reader. Story states live under `Pages/Catalogue/Authored text` and use the
shared locale, theme and viewport globals.

Explicit current-text reloads and field changes retire current public text before I/O, preserve private replacement drafts and exact unresolved proposals, and permanently fence preceding callbacks and results; a current-only reload retains an independently read comparison while pending, but refusal removes it until explicit review after recovery.

Keyboard explicit current-text recovery keeps a surviving same-action opener; when it disappears, completion focuses the selected-text boundary, draft form or read-failure boundary, while pointer use, native field changes, background reads, moved focus and retired intent stay quiet.

### Identity and navigation

The [native subject reader](../services/kernel/src/semantic/http/subjects.ts) owns merges, disclosure and the
applicable release; [Accounts](accounts.md#handles) owns case normalization, verified-agent eligibility and former
claim lifetime. The localized subject slug is a label, never an identity. The shared
[URL helpers](../apps/web/src/subject/subject-href.ts) append a supported view to either a subject or an account
address, preserving query bytes and fragments without double encoding. An id-only, stale-slug or merged subject
address redirects 301 to its current canonical address. A native subject read may follow at most one merge 308;
a further merge response is unavailable, not a successful stale subject. The native page endpoint's account 308
is translated to the same website 301, including verification that changes between canonical and page reads.
The existing exported native redirect adapter retains its 308 shape for compatibility.

Decision: canonical reads carry their route lifetime through the BFF to native stages. A route holds an observer on
the exact canonical Query, so retirement releases only that route's interest while another mounted observer can
finish shared work; ignored aborts cannot redirect or fail the current visit, and an explicit return reads current
native authority again.

A verified account with a current handle has one page at `/@handle`, with every supported view retained. A
handleless account supplies no invented `@` address: keep its readable subject identity. Account case correction
uses 308; a current native `movedTo` uses 302 to the current handle, without alias walks. Web does not reproduce
the forwarding clock, active-state rule or claim syntax. All former-handle, redirect, missing and private outcomes
are `private, no-store`; mutable aliases must never receive five-minute caching. Successful public subject HTML
retains the existing [bounded public cache](../apps/web/README.md#routing).

A composed Subject-to-account redirect requires the planned active profile's immutable ID to match the admitted account ID; absent, handleless or mismatched profiles retain the matching catalogue Subject and selected Realm, or return unavailable when that fallback identity is missing.

A closed view redirects temporarily to the overview. A list whose preview contains everything can omit its tab
while retaining its direct view URL. A slug that equals a view name still identifies the canonical overview when
it matches the current localized slug; otherwise that id/view shorthand redirects to the full view address.
Current tabs, frame and list traversal remain with their existing readers, and
[public metadata](../apps/web/src/features/pages/subject-head.ts) continues to own head and JSON-LD.
Subject title years use native astronomical numbering, with a localized era for year zero and earlier,
while positive-year labels retain their current presentation.

### Public data and failure states

Public SSR uses anonymous typed `POST /v1/pages:read` subject targets, including the requested language chain and
view. Preserve the actual subject response `{subject, account, summary, related}`, including its release,
resolution, selected statements, qualifiers and support references. Use current bounded related summaries rather
than extra per-card reads. Neither a presentation profile nor a cached label grants current access.

For each document-valued property a page binds, show at most one released public statement: preferred rank before
normal rank, then the reader's language and the subject's original-language fallback. If eligible statements tie at
that rank and language, the smallest statement UUID in code-unit order wins. `pages.read` obtains that exact body
through the existing `document.get` aggregate; a locator alone is never prose. The page renders an available body
with its language through the shared document renderer. Embedded document controls follow a supplied
reader-interface locale; callers without one keep the ambient locale, independently of that authored language.
A missing eligible reference contributes no body. A body
withheld by Content renders the ordinary unavailable value and contributes no `recipeInstructions`; a failed body
read remains a page read failure and is never converted to an empty or successful value. Public `recipeInstructions`
keeps the existing Schema.org `HowToStep` projection and uses the same selected body as the rendered statement, so
HTML and JSON-LD cannot select different candidates.

Titles, short descriptions and admitted facts render without JavaScript. Validated document bodies in the page's
aggregate response use the existing document renderer. Select the reader's synopsis language before deciding
whether its body is available. If the selected body is unavailable, preserve the short Summary and offer a
document retry. A missing synopsis differs from an unreadable one. Retry keeps the current query and
view. Raw document IDs and fixture bodies never establish successful native summary delivery.

Library state, reader preferences, own reactions, own ratings and imported suggestions begin only after viewer
preparation and hydration; their requests use the existing private BFF and `no-store`. Anonymous HTML and its
dehydrated data carry no private values. Public failure never initiates a privileged fallback.

Desktop Subject pins use a credential-free, rate-limited `HEAD /_desktop/public-subject/{locale}/{id}` before
storing or reopening a pin. The current anonymous Global `pages.read` must resolve that exact Subject and its
planned Subject body. `204` admits that identity. Concealment and identity redirects return `404`. Both outcomes
echo the exact ID and locale in `X-Rezics-Public-Subject` and `X-Rezics-Public-Locale`, with `private, no-store`.
Only an admitted 204 may include a localized public title in the percent-encoded
`X-Rezics-Public-Title` header, limited to 48 Unicode code points and 576 encoded bytes. It supplies an
in-memory Desktop menu label only. An unclassified response can be retried. The ordinary localized Subject route still resolves the current slug
and reads current disclosure when opened.

### Selected-fact sources

Overview and Details each end with one shared Sources section for the current reading. Keep only groups with content, in this order.

- **Notes** gathers footnotes from the displayed prose, explanatory notes attached to specific facts and
  standalone editorial notes. A fact note names its field and value. A standalone note can cite its own evidence.
  An authored footnote marker opens the shared document disclosure and offers a return to the same occurrence.
- **References** groups sources in first-use order. Preserve every use and its own page, chapter or timecode.
  Share a row only when the complete ordered source parts agree after removing locators and include a work,
  external identifier or source URL. Withheld parts, different editions and matching titles alone stay separate.
- **Further reading** offers explicitly selected works and reading URLs. **External links** offers the subject’s
  own web addresses, descriptive pages and identity links. Keep a supplied title, host and language visible.
  A purchase destination stays with its listing. A link becomes evidence only through an explicit citation.
- **Credits and licences** lists image rights and reviewed provider records independently, including when their
  addresses also appear in References. Keep the exact attribution and licence of each occurrence.

In Details, a letter such as `[a]` beside a value leads to its explicit explanatory note. A number such as
`[1]` beside an authored field’s heading cites the whole passage. Preserve the scope of the supplied citation.
Keep ordinary structured values free of citation markers. Number references in reading order and link only
to entries present in the preview. A note or an expanded reference use can return to the exact displayed
value, including when several values share a field. Keep the full list available through Sources.

The preview uses existing admitted Subject data with no per-entry requests. Show up to five entries in each
bibliography, editorial notes and navigation preview. Retain all uses within the selected preview and all
referenced footnotes of the displayed document. Leave the full reader reachable even without citations.
It offers views by fact and by source when citations exist. Opening a use moves focus to the exact value.
The return control restores the same citation disclosure. A general visit with `#references` starts by source.

**Citation coverage.** On a general Sources visit choose **Coverage** or open `/subjects/{id}/{slug}/sources#coverage`.
For example, a recording's booklet names a performer on two pages. Both uses count once for that credit.
If the booklet and the album catalogue both identify the composition, each counts the composition once and neither
is its only reference. Open **Values** for either entry, **Only reference** for a smaller set citing that
entry alone, or **No citations shown** for gaps. **View fact** opens the exact selected value with its locators.
**Back to coverage** returns to that value in the expanded group. In **By fact**, the field finder gives
the cited fraction for fields with a mixture of cited and uncited values.

This [analysis](entity-analysis.md) counts displayed statements in this Subject reading, including separate
values of the same field. It uses the numbered bibliography above. Reference counts may overlap, and
different entries can describe the same source. Count only citations attached to a value. A cited work,
provider credit, or external link cannot support a statement just by appearing on the page. No citation
shown means the reader sees none here. Visibility and source quality cannot be inferred from these counts.

Use the current reader, language, Context, rank and spoiler selection. Start in field order and stop before
a value would exceed 100 values or 200 displayed citation parts in total. Mark a partial comparison, or
show an unavailable comparison if the first value cannot fit. **By fact** keeps the full reading. Reuse
the existing bibliography in memory, with one expanded group and no additional requests. A new reading
retires the comparison and its return target. Focused synopsis visits keep their own evidence.

Keep the selected synopsis separate from a general Sources visit. Only the active disclosed passage can publish
its statement, footnotes and correction controls to this Subject’s footer. Switching languages or candidates,
hiding the passage or replacing the reading retires the previous selection. The [exact reading](#exact-selected-synopsis-sources-contract)
checks the original binding again and returns to the selected version in Sources.

On the general Global reader, offer **Cited by** for a work when the matching released vocabulary declares
the inverse of `schema:citation`. Open the existing paged inverse relation reader. Count only explicit citations
from one work to another. A reference attached to a catalogue fact, an outbound URL or a related work supplies
no such edge. Keep Realm visits and focused synopsis visits within their own scope.

The Sources entry on either page opens `/subjects/{id}/{slug}/sources`, a companion reader outside the
Composition view template. It uses the ordinary anonymous `GET /v1/subjects/{id}` with the existing language chain,
current disclosure and one-hop merge handling. Stale identities redirect to the current subject and retain the
query and fragment. Missing and hidden subjects use the same concealed not-found state. Denied, invalid, changed
selection and unavailable responses remain failures; retry reads the same address again. Unsupported and concealed-missing
responses offer no Retry.
Only an explicit keyboard Sources retry from the focused Retry button keeps focus on that surviving control or
moves it to the current Sources heading when the control disappears; pointer retry performs the same read quietly.
Decision: use the focused Retry click's zero detail to admit keyboard intent; moving away and back, Tab, window blur,
a later pointer press, navigation, locale or Context-reader changes retire that intent, and pending retries issue only
one read.

The page groups the currently disclosed selected facts by field, using emitted property labels and released Type
labels with the existing locale fallback. It follows the overview's selected rank, summary-language and safe spoiler
rules. Citation parts belong to the individual selected value; a citation is supporting material, not a verification
badge. Values with no citations remain visible with an explicit notice. Related values use only supplied public
labels, with no per-field target reads. Document and media locators are reading pointers, never rendered IDs, prose
or externally fetched images.

The overview opens the bibliography with the route fragment `#references`. Keep the overview preview
collapsed. If the full reader has a single reference, show its uses immediately. **View fact** focuses the
selected value and **Back to reference** returns to that exact use. The linked subject title returns to
the same edition. Keep the dedicated return for an exact synopsis or a different reading position.
Use the overview's localized dates at their declared precision in the fact list, notes and reference
uses. Retain the full notation for uncertain dates and unsupported calendars. A named source can show
its host beside the title. Keep the path visible on untitled citations and the full admitted destination
on each link.

Reuse the existing Sources presentation for any actually returned reviewed provider name, URL, licence and
attribution and for separate cover credit. Provider metadata remains subject-level metadata, never evidence of a
particular field's support. Missing metadata and unknown cover rights are explicit; a structured-data licence does
not license authored text or images. This reader does not create a metadata producer or infer provider identity from
a citation URL.

In the by-fact view, **Why this value?** opens the selected statement in its observed Global or matching Realm
Context with a return to Sources. Keep focused synopsis visits separate. Offer a correction for an eligible
value only with current permission. A signed-out Global visit uses the anonymous loader result directly.
Only a current member reading with admitted proposal advice can expose the correction or comparison links.
Show member permission problems alongside the contribution controls after the evidence.
A supported descriptive field links to the existing Details candidate
comparison with `candidateField` selected.
The private review remains explicitly opened after session preparation and uses its existing CSRF-protected BFF;
no candidate or authenticated overlay enters the public sources response. Back to subject returns to that same
public subject. Relation-edge slots continue through their existing target-aware readers.

Unavailable value-explanation reads offer Retry this page with the exact attempted cursor and the producer's
returned session, or the attempted session when no page returned; Back to first page deliberately abandons the
continuation. Denied, missing, invalid or changed readings retire recovery, and every reread hides the prior explanation.
A changed transport or locale rereads from the first page unless it also supplies a new initial reading.
Recovery stays inside the existing viewer/session and visit lifetime; saved controls belong to the read that offered them.
Explicit More, exact-retry and reload results focus the mounted “Why this value?” heading with a visible focus ring
when the same focused keyboard action still owns the read and current result and its opener has disappeared; a surviving
meaningful opener keeps focus. Pointer activation, background/resume work, intervening pointer, Tab or focus movement,
movement away and back, window blur, and retired reads remain quiet; initial and hydration reads do not move focus or add
a completion announcement.

### Recorded changes

The subject header offers Changes at `/subjects/{id}/{slug}/changes`. This private, no-store, noindex
companion page starts reads after browser session preparation. It follows the native revisions list and its
opaque continuation unchanged, including an empty page with another continuation. The current public subject
read supplies its identity, title and return address; it is independent of the authorized revisions read.

Public identity includes the current cover when the same Subject summary supplies one. A return to a work
that opened Changes reopens its reading tools and focuses History. No decision, cursor or candidate payload
travels in the return address. Guest review and correction links start sign-in at the exact revision. The next
visit checks the reader and current permissions again.

The adoption filter sits above the revisions it affects. A single explanation follows its revision in reading
order and sits alongside it when space allows. Filtering out the selected revision hides its explanation. Clearing
the filter restores that selection without another request. A return from correction, Terms or candidate review
uses the saved revision and bounded history once, for the same Subject, reader and locale. Long windows
offer a jump to any loaded, matching revision at both ends. Jumping positions focus without making a read.
A continuation appends admitted revisions. An evicted window offers a fresh start. An exact permalink or a
link to the current decision revision opens separately so the original window stays in place. The handoff must match
the current operation and its exact operands. A missing return explains the lost context without granting access
to history or preselecting an assertion.

Choosing a revision clears any previous detail and asks the same session BFF for its safe explanation. A failed
detail read preserves the revision list and selection and offers an exact retry. Missing or concealed detail has
one neutral state. A current subject refusal clears the page. No historical value, source input or current value
is used to reconstruct withheld information. Only the producer's authorized summary may describe term fields and
data languages, a proposal, a Context decision or an adoption. A proposal, acceptance and current public selection
remain separate; the latest revision is never labelled as the current selection. Return to current reading uses
the ordinary public subject journey. This page offers no lifecycle command or historical snapshot comparison.

Explicit keyboard continuation or retry focuses a boundary for newly admitted unique revisions (including zero and the actual next-page state); keyboard selection or explanation retry focuses its heading, while failed reads focus their own retry or failure boundary. Pointer actions, initial reads and retired results stay quiet. Focus movement, including away and back, pointer interaction, Tab or leaving the window cancels the original handoff; a successful read never revives it.

Loading, no revisions, denied, invalid, changed, unavailable/retry and limited safe detail are distinct states.
The generated client binds the served revision-detail read through the private/no-store session BFF. Consumer
presentation examples do not establish native execution or visual acceptance. There is no guessed detail wire schema or
successful runtime fallback. Definition labels use the existing locale fallback, independently of data languages.

The revision producer supplies change identity and, for proposals and decisions, the current decision and
selection in that Context. It supplies no historical value body, edit rationale or text diff. Display current
public values separately for a disclosed Global property, using the public Sources rank, language, spoiler
and value rules. Exclude media and documents. A public value can identify the proposal only when the producer
also reports it selected and the exact statement, property, Subject and Global Context agree. Never infer
identity from equal text or position, borrow Global values for a different Context, or use a private candidate
lookup. A recorded selection describes its own revision even if the public field has since changed.

### Reading ownership and evidence

Web owns rendering, navigation grammar and the outer return. Semantic owns native relation evidence and node continuation; Search owns its admitted index and composition plans. Content owns the public document schema, mapper, and native disclosure and erasure. This page consumes those contracts without adding hydration or authorization paths.

In a Global forward Relations window, an exact disclosed relation offers its competing candidates. The read uses the
current Subject, property, target and released slot key when present. It shows native decisions, ranks, qualifiers
and citations and advances on its own cursor. Closing the pane returns to the same relation window. A transient
failure keeps the current candidates and retries the original cursor. A refusal or stale selection clears the evidence.

The selected Global forward relation window also shows the Subject's Changes list. Its native revision cursor and
session belong to Changes. The full Changes page returns to the same relation node, property, direction and cursor,
including after paging the relation list in place.

Character document bodies must match the exact document, holder Subject, candidate, digest and language, and be available under current Content disclosure. A mismatch, erased or invalid body is unreadable; the page never substitutes supplied biography text. Direct native Character reads opt into document previews; aggregate pages retain their dependent document plan.

The Character and Work visits use only their selected current native windows. Return and focus remain with the existing reader owners, and connected visitor focus takes precedence. Current native actions alone authorize correction. Fixtures, counts, walkthrough UUIDs and consumer stories do not prove native publication or browser acceptance.

## Edit a released profile

The subject header and compact view frame offer **Edit facts** at
`/{locale}/subjects/{id}/{slug}/edit`. Without a selected `property`, this is the multi-field catalogue workspace.
A property and statement together open the single-assertion correction form. A property alone, including a
Changes handoff, opens just that released field in the workspace and requires the usual current selection or
addition. A recorded change never supplies a draft value. An incomplete or malformed statement address refuses
entry. Both forms keep the canonical Subject identity and its current released Type. This workspace is catalogue
data, separate from Puck presentation editing.

Follow the [statement and reference study](research/catalogue-editorial-journey-design.md#claims-references-ranks-and-collision-handling)
when moving between Sources, Why this value and correction. Keep each assertion beside its qualifiers and citations
even when two assertions display the same text. Show selection and decision evidence separately. On wide screens
compare original and proposed values side by side. On phones keep them together in reading order. The local field
index on longer pages moves within the reading without resetting drafts. Review focuses the current comparison.
Returning from it to an included field requires another review before sending new proposals. Language edits
pair each original with its explicit action, and consent remains a separate decision about one addressed candidate.

In the Game, Screen and Add-on correction profiles, keep current values, qualifiers and exceptional ranks together.
**Show sources** opens grouped references beside each occurrence. Inspection keeps the exact citation targets
and exposes native precision, ordinary rank and identifiers in **Technical details**. Revealing sources alone
never reveals a spoiler. Equal text and even identical citations can describe separate statements.

The private session BFF starts the ordinary public subject and active-definition reads together, then resolves the
immutable release. Effective emitted Type properties determine the field inventory and order; scalar datatypes
group text/identifiers, dates and quantities. Labels/descriptions use definition-language fallback, independently
of authored value languages. Every selected public assertion, qualifier and citation remains visible separately.
Opening an editor creates a clearly labelled private draft, never a selected public value. Multiple selected values
require an explicit choice of assertion; a multivalued field may instead propose an additional value. Cardinality
still governs the later whole-slot selection, not a client-side collapse of existing assertions.
Scalar Edit/Add keyboard activation focuses the newly admitted private draft heading in the same opening transaction; refusal, moved focus or retired reading/workspace cancels that handoff, and pointer, initial and background renders never request it.

Refresh retains a still-selected source; a withdrawn choice requires an explicit current replacement before editing, even if only one remains or no values remain, while an explicit additional-value action stays separate and other drafts stay intact.

Generic and Manga scalar corrections always confirm local discard, including empty additions; Cancel or Escape preserves the full assertion, while confirmation removes only the original unsent draft, releases its slot and focuses the retained source choice or staging control under current-reading, busy and sealed-command guards.
Each local fact-discard confirmation is a single-use question bound to the exact draft and current reading; Cancel, Confirm, replacement or departure retires it synchronously.
Opening a blank Character classification or returning with an offered Concept keeps the picker available.
The change count, review and submission exclude that empty addition until the author selects a target
or supplies content such as a citation. A returned identity needs an explicit choice.
Character classification uses one profile-level Stay/Leave decision across all holders; Stay retains authored assertions and exact unresolved commands through current-reading failures, while Leave retires only local recovery, and untouched empty additions, unchanged source copies or confirmed results alone do not block departure.
Character and StoryArc classification keyboard Edit/Add focuses the new private draft's entity picker; pointer activation, refused staging and read refresh stay quiet, and moved focus or retired holder, reading or admission cancels the opening intent.
Classification correction feedback links unknown or withdrawn pointers to the nearest rendered labelled statement group; unknown statement-level pointers link to the labelled correction-fields group.

Generic fact, identifier and single-assertion corrections protect pathname and search-address departure and browser unload for all changed private drafts, including excluded drafts and drafts retained during read recovery, and pending or unknown proposals; Stay preserves exact retries and siblings, while Leave retires local recovery without undoing sent proposals. Confirmed results alone do not block departure, and their inline candidate review remains available without leaving the workspace.

### Screen, game, add-on and file companions

The [2026-10-31 product comparison](research/subject-page-ia-current.md#comparative-product-evidence) informs
the reading order. Bangumi gives episodes their own place alongside credits. Steam keeps key facts near the
work identity. VNDB's API distinguishes the work from its releases. Here the Screen reader keeps each episode's
native position with its title, and the release comparison previews disclosed platform, date and language beside the
specific edition. Opening evidence preserves its holder and source. A returned selection opens once per visit
and can be closed or replaced. Keyboard dismissal returns to the surviving trigger.

On the four specialist routes, keep the current Subject title and immediate return above the reading. Show
selected facts with their qualifiers and grouped sources. Collect unfilled Screen and Game fields in a separate
disclosure. On an add-on, distinguish the selected base from the supplied work even when both are present.
Each admitted correction task opens in place and retains its independent draft and review when folded. An
admitted review handoff opens its task. Folding never changes authority, refresh or departure rules. Guests
keep the public reading where available and can sign in with the routed return address. File correction still
requires the private session.

For a file association, the current readable row must identify both the exact statement and its opposite endpoint.
A forward row leads to its value and an inverse row to its holder. An unrelated qualifier, historical statement,
concealed endpoint or mismatched summary supplies no destination, inspection or correction action. Inspecting
a repeated destination expands only the chosen assertion. Pending optional reads keep the last admitted list
in place. No speculative lookup or additional stream is needed.

At phone and desktop widths, verify long names, exact hash strings and citations wrap without clipping. Exercise
keyboard inspection, close and return, a draft folded across another task, refusal after refresh and a guest visit.

### Facts correction public origin and return

Decision: a public Facts entry retains one bounded Subject observation; non-Global Context and Realm origins stop before Global correction reads, with a separately named fresh Global choice that retains only a validated public return.

The direct entry and collected editorial menu carry the observed Subject Context, any admitted Realm and one same-locale immediate public Subject return. The closed `origin` observation is distinct from exact review's existing `context`; it never selects an assertion, holder, property or statement. An origin combined with exact-review or deep-correction operands is refused. The return uses the installed Subject return validator, names the current public heading and carries no nested return, locator, cursor, session or editor state. The complete retained editor search is limited to 2,048 characters and 2,048 UTF-8 bytes. Duplicate, malformed, recursive, external, wrong-Subject, wrong-locale, Realm-mismatched and overbudget input is refused without truncation. A canonical identity redirect retires the incompatible origin.

Only an observed Global Context without a Realm may enter the existing Facts editor. A non-Global Context or Realm explains that the Global correction address is unsupported before its correction read or inner Facts transport mounts, while offering the compatible public return and a separately named fresh Global choice. The fresh choice drops the observation and reads current Global facts and advice; it retains only the validated public return and never submits or retries a command. A public overview observation does not alter exact candidate review, queue, Changes or separately named general Sources return behavior. Existing sign-in, public type/population and no-Realm menu eligibility remain in force.

The existing caller, Subject, locale, Context/Realm, source and route-replacement lifetime owns the new outer descriptor, including A/B/A replacement. Equivalent rerenders remain stable; return and browser history reacquire through the public reader and its existing focus owner. With no exact assertion receipt, return names the current heading. Removed or refused intent explains recovery without restoring cached evidence as current. Cost is one bounded local address check and the existing selected Global correction or public return read; menu construction adds no producer reads.

The workspace reuses the scalar editor's native value, qualifier and grouped-citation controls and validators.
Invalid scalar feedback reuses the single-statement correction guidance and stable control associations; editing clears the
submitted violations, and unresolved nested targets link to their matching section fallback.
Existing unsupported parts stay intact. Names and descriptions use the separate actual terms PATCH editor;
relations/credits use their exact-slot editor. Relation qualifier selection only stages a choice; explicit Add
rechecks the current field, datatype, composition position availability and sixteen-part limit, then keyboard Add
focuses the exact new part. Decision: changed field or metadata observations clear the choice and require current
re-selection; pointer use, refusal, moved focus and retired editing stay quiet. Types with document fields link to the
existing [authored composer](#original-authored-catalogue-text) at `/authored` for a new original-text candidate.

A contributor explicitly includes changed fields and submits at most twelve fields per workspace. Unchanged or
excluded fields issue no request. Blank or incomplete values produce invalid drafts, never deletion or clearing.
Each admitted change seals its own immutable statement body and native idempotency key before any request begins.
The existing generated per-subject candidate POST runs once per included field through the session BFF and CSRF
boundary; no bulk endpoint or grant exists. Individual results distinguish proposed, stale, denied, invalid,
unavailable and uncertain delivery. Failed drafts remain available; uncertain/unavailable requests freeze editing
and retain their exact body/key for retry. Definite failures can be edited into a new explicit intent. Later submits
retry only unresolved included fields and never replay a confirmed success. Refresh preserves drafts and keys;
current concealment or failure hides the workspace until a readable response is available again.
Album correction hides current markup as soon as a reload starts, retains private drafts and exact unresolved proposals, and resumes scalar and relation holders only after a fresh read matches the original subject and Album Type; exact review reopens against fresh authority.
Album correction confirms removal of populated or previously edited unsent drafts locally by stable draft identity; Cancel or Escape preserves the full assertion and restores the trigger, confirmation returns focus to the retained source choice or a surviving correction control, and untouched empty additions may remove immediately under current reading and command locks.
Album correction shares the existing page departure decision with relation editors: excluded changed assertions and unresolved commands remain protected through current-reading failure, Stay preserves the entire holder, and Leave permanently retires its local recovery without cancelling native work; pristine source copies and confirmed results permit departure, and same-page candidate review retains the holder.
Game correction retires public identity, current assertions and classification summaries as soon as explicit reload starts, while keeping mounted private scalar, classification and relation drafts; callbacks from earlier reads stay retired even after an equal-subject success. Only a fresh matching read restores public markup and new proposals. Exact unresolved commands remain available through their original explicit retry; reload creates no command.
Game correction composes classification protection with the existing scalar departure owner and relation navigation state in one shared decision: excluded changed drafts and unresolved commands remain protected through reading failure; Stay preserves them, while Leave retires local callbacks and retry recovery without cancelling native work.
Game classification keyboard opening focuses the exact newly staged, named private draft fieldset; pointer opening, failed admission, moved focus and retired draft or workspace intent remain silent.

**Game correction visit**

Decision: preserve the source Context and Realm as bounded intent; non-Global readings show an unsupported
correction state before mounting any Global editor, with a separate, explicitly named Global entry.

Decision: an overview entry selects no assertion; inspection selects one exact current `{holder, property, statement}`
occurrence, and return restores it only after the fresh public Subject, source address, Context/Realm, Type, released
Definition, locale, effective reader and disclosed occurrence still match.

The ordinary Subject Game correction entry carries the actual Context, selected Realm, Type, effective release and
reader identity when supplied by the page. It names an overview, never an implicitly selected classification
occurrence. A supplied locator is accepted only when its holder, property and native statement ID all occur together
in that fresh projection. Each disclosed classification occurrence has its own inspection control. Repeated
values show their position in this reading and a preview of the first supplied citation part when available.
Position and source text never identify the occurrence. The selected field and statement number appear beside
the return to the original reading. Closing inspection returns to that control and retires selection across a
refresh. The installed `/game` canonicalizer
reads that Context, keeps validated intent across slug redirects, and the session rereads the Subject and active
immutable Definition before presenting editing. Subject, Context or Type mismatch and changed effective release
retire editing. The existing session/editor generation includes the full visit descriptor and effective reader, so
replacing a source or reader cannot reuse a matching earlier caller's query result. Direct Global entry and creation
keep their existing flows.

The route intent is at most 2,048 characters and 2,048 UTF-8 bytes. It retains one same-locale, validated relative
Subject source address with only its established Realm selector; no root Context selector, nested history, body,
evidence, draft, credential, advice or result is carried. The optional return descriptor is also capped at 2,048
characters and 2,048 UTF-8 bytes after encoding, and the combined address respects any lower outer-address cap. It
retains at most one source and one exact selection/focus intent. Duplicate, unknown, oversized or contradictory
fields, foreign subjects/locales, mismatched Realms and non-Global sources without a Realm address are rejected as a
whole. The public destination rereads through its installed Subject and game work page; an href never proves readback.
Only the exact still-disclosed occurrence can receive focus. A one-use same-tab session marker binds deferred focus
to the complete return address; a copied URL or new tab cannot restore it. A changed or unsupported selection is
announced and falls back to the current Game correction entry or reading heading; direct visits and missing
descriptors offer an honest current restart. User interaction, a replaced reader or source, or a superseding return
retires pending focus.

The canonicalizer issues one exact Subject GET. Destination admission uses three generated reads: Subject with
explicit Context, active Definition pointer and immutable release. The Subject ceiling is 2 MiB and the release
ceiling is 4 MiB with at most 1,024 Types; oversized responses are unavailable, never truncated. Selection uses the
already admitted statement window; no related-target hydration, scan, search, candidate refill or new read family is
added. Existing classification review remains a 20-candidate window, with at most twelve explicitly included scalar
commands. Return adds no reads beyond the ordinary Subject page and game work page's existing current first window;
source and return keep their existing finite page limits. These consumer ceilings do not establish native indexed
growth evidence.

Manga correction retires current and nested public markup when a reload starts or is refused; private scalar, relation and authored holders retain drafts and exact unresolved commands, and resume only after a fresh read matches the original subject and Type, with nested holders rereading their own addresses before explicit retry.
Manga creation's explicit keyboard qualifier Add orients to the admitted stable qualifier's first editing control, falling back to its labelled group; refused additions, pointer use, moved focus and retired row or Type activation stay quiet.
Manga correction shares one departure decision across scalar, relation and authored holders for pathname or search changes and browser unload: excluded changed assertions and unresolved proposals remain protected during read recovery; Stay preserves the complete holder, while Leave permanently releases local editing and retry recovery without cancelling native work. Pristine source copies and confirmed results alone permit departure, and inline confirmed-candidate review retains all sibling drafts.
People correction retains private scalar and relation holders through failed reads; an explicit refresh restores all profile terms, work references and links only from a fresh matching subject, Type and supplied work, while exact review reopens against fresh authority.
The People profile groups multilingual authored biography, occupations and working languages as labelled facts. `schema:abstract`, occupation concepts and `schema:knowsLanguage` bind only when the active release admits those exact descriptors; unreleased requested fields stay named unsupported, distinct from a supported field with no current value and from an independently unreadable current value. Biography opens the existing authored document route with language, document identity, references and return to the original profile. Occupations and languages are independently selected admitted items, not localized free-text identities. A stale selected fact requires explicit reselection. Returned candidates remain awaiting review; public facts refresh only from a new current read. Create, select and publish labels, Japanese 下書き, the credit create-and-return handoff and 44px wrapping stay with their existing owners. Decision: this release admits `schema:abstract`, occupation `wdt:P106` (Concept values) and `schema:knowsLanguage`; requested `schema:hasOccupation` and `schema:occupation` stay named unsupported. Web does not fork definitions. Independent P1365/P1366 stay separate properties with rezics inverse metadata; Organization authored history reuses `schema:abstract`. Ordinary Person and Organization pages attach viewer and Access-derived propose/accept/adopt actions on Global Context; public facts stay independently cacheable.

Decision: Person biography correction returns admit the Global field/assertion fragment separately from the outer same-locale public Person return. Existing nested `via` carries the original overview Context and Realm; the People route restores its profile heading after rereading. P106 text remains descriptive; occupation links and picker results use exact released `skos:Concept` targets.

Decision: Person and Character fact visits filter only displayed text in the active local window (20 rows), with explicit previous/next controls over the supplied native current selection; the whole added projection must fit 1 MiB of UTF-8 and 64 fields/4096 facts. This is not catalogue, candidate or source completeness. One embedded existing ValueExplanationSession retains the original Subject/property/assertion/Context and retires with its profile reading. Modified clicks retain the existing value URL. Close returns to the original row, or its field with a changed-reading notice; existing correction and Sources destinations cannot restore detailed local state after navigation.
Screen correction also retains only private editor holders across refusal, including concealment; only a fresh matching read restores identity, selected evidence, nested editors and explicit sealed retries.

### Add-on correction origin and return

Decision: preserve one observed Addon overview origin through its existing correction entry; unsupported selected
Context or Realm stops before the Global profile mounts, with a separately named fresh Global correction visit.

The existing Subject action and contribution menu carry the actual Addon UUID and Type, current read's Context,
actual admitted Realm when present, effective Definition digest and one same-locale immediate public overview
return. The existing public/editorial mount restrictions remain unchanged. The HTTP boundary rejects malformed,
duplicate, recursive, contradictory, wrong-Subject/type/locale and overbudget intent. Both the full encoded canonical
address and its intent fit 2,048 characters and 2,048 UTF-8 bytes; nothing is truncated. Overview selects no assertion,
fragment or exact Sources receipt. General Sources navigation keeps its independent owner.

The descriptor is public intent, never mutation authority. The supported visit uses the original Global profile
read and current candidate advice; mismatching Subject, Context, Type or effective Definition retires origin editing.
The existing catalogue/session address includes the whole descriptor, so caller/credential changes, source replacement
and A/B/A navigation retire incompatible work. Retained private holders and exact unresolved commands remain with
the original fact, relation, classification and creation controllers. Opening a link never submits or retries them.
A separately named Global visit drops the selected correction intent and obtains a fresh native read and advice,
retaining only the validated public return. Legacy direct visits and creation/work callers keep their Global meaning.
Slug redirects preserve valid intent; identity redirects refuse its transfer to another Subject.

Explicit return and browser history use the original public navigation owner and fresh public address admission and
reading. Without a compatible field receipt, return names the current public heading, with no new focus effect;
connected visitor interaction and retirement keep their existing precedence.

Cost: one bounded descriptor adds no endpoint or native read. Deliberate Global acquisition and public return each
use their existing current read. Native fact, base-Work, relation and candidate page/byte bounds and document hydration
stay unchanged; no history scan, per-row request or extra retained response is introduced. Base-Work identity and
classification, sealed classification handoffs and original creation/readback return operands remain independent.

### Screen correction visit and return

Decision: Selected Screen readings retain their native Context and Realm for inspection and return; non-Global
correction is read-only, and a named Global choice starts a fresh correction admission.
Mounted acceptance follows the installed route from the public overview, treats each A/B/A admission as a fresh
read, and returns through the public reader before restoring exact occurrence focus. Installed canonical slug redirects
retain Realm and visit intent; changed exact occurrences and spoiler-withheld evidence retire the old inspection.

The installed `/screen` route accepts one independently validated `screenVisit` descriptor. It binds the canonical
Subject ID, released Screen Type, native Context, optional Realm, locale, effective Definition, one same-origin
overview source, and at most one exact `{holder, property, statement}` occurrence. The descriptor is intent only;
the route performs a fresh native read and verifies ID, Context, Type and Definition before it presents selected
facts. A Global reading may use the existing Global fact and candidate editors. Other Contexts retain the selected
reading as read-only inspection and offer a separately named Global destination. Opening that destination drops the
old visit descriptor and Realm, preserves a valid classification handoff, and performs a fresh Global read.

The decoded visit or return descriptor is capped at 2,048 UTF-8 bytes, its same-origin source address at 2,048
bytes, and the installed route search at 2,048 characters. The combined route search includes any existing
`classificationHandoff`; each destination is refused as invalid when it cannot fit. No field is truncated. Bodies,
drafts, advice, session proofs and command receipts are never navigation state. One current inspection and one source
address are retained. A stale ID, Context, Type or Definition, duplicate/contradictory selector, foreign source,
oversized address or incompatible non-Global/classification-handoff pair yields a recovery page that preserves a
valid handoff on its named Global link.

One already-loaded Movie overview uses one ordinary Subject read, then the Screen reader's three native reads:
Subject in the selected Context, active Definition and immutable Definition. The installed correction visit adds
one canonical Subject lookup and the same three current Screen reads. A fresh return performs one ordinary Subject
read and the three Screen reads again. Therefore a complete Movie overview → correction → fresh return uses 12
Screen/Subject/Definition requests including the initial overview. TVSeries and TVSeason overviews add one current
inverse-membership links page per public admission: at most 20 rows and 1 MiB retained JSON each; the correction
session adds no episode page. Existing signed-in correction advice and any deliberate candidate comparison remain
with their current owners. A candidate page keeps its native `limit: 20`; no Screen entry adds per-row hydration,
automatic refill or a broader scan.

An exact visit is admitted only when the statement ID, holder ID and property still occur together in the fresh
reading. Equal values remain separate statements. Current rank, qualifiers and each reference group render with
released field labels and the existing `CandidateValue`; the full association, including links and accessible text,
stays behind its spoiler gate. Missing, changed, withheld or concealed evidence retires its old action without
exposing its former identity. Returning carries only the bounded locator, then reloads the public overview and focuses
the surviving exact statement, current correction entry or reader heading. Pointer movement, focus/key interaction,
source/caller replacement or another return intent cancels pending focus. The Screen episode visit still owns its
membership locator, cursor and return focus; correction return does not settle or focus an episode visit.
Literary creation retains metadata only for its drafts; a refused or unavailable page or scalar current subject read removes identity, facts and editor markup, permanently retires old callbacks/results, and retains private drafts and exact sealed retries until a fresh matching read restores editing; relation and authored holders reread their original addresses before resuming. An existing Literary correction reload retires current public identity and assertion markup at start while keeping private correction holders and exact retries; only a fresh matching success restores current reading and proposal admission, and callbacks from the preceding observation stay retired across equal-identity recovery.
Story Arc reload starts a new page observation: cached identity, links, facts and nested editor markup retire at reload start, while private holders keep unsent drafts and exact sealed retry intent; only a fresh successful matching Story Arc/work read restores page authority, and earlier callbacks/results stay retired even when identities match. Reload sends no command, and nested holders resume through their existing fresh-address recovery.
Story Arc local arc and work choices share one departure decision across creation, scalar, classification and work-relation holders, including hidden unresolved recovery; Stay retains the exact workspace and opener, while Leave changes only the captured local choice and retires all replaced holders without cancelling native commands. Repeated choices keep the first destination until the decision settles.
Creation metadata refresh errors, including query errors with retained data, block new commands until an explicit successful refresh revalidates all retained terms and facts; exact uncertain retries keep their original command independently of metadata recovery.

A successful field offers its exact returned candidate at
`/edit?reviewProperty={property}&candidate={candidate}` and an in-place comparison using the existing candidate
review controls. In-place review carries the returned native session token; reopening the address performs a fresh
current read. Acceptance/rejection, cardinality-aware whole-slot adoption and ordinary public reading remain
separate explicit steps. The workspace never claims publication or an atomic save. Current private candidate
visibility and current native command authority remain with the existing review/session APIs.
Signing out or replacing the signed-in account retires that editor visit: an old callback, read or submit cannot
reveal its protected candidate or start a new mutation for the replacement account. Pending drafts and retry UI
are gone; the new reader needs an explicit newly admitted visit. An already accepted native write remains, and only
a current-authority readback may disclose it. Private responses stay no-store, and session continuation tokens stay
off URLs, logs and cross-reader caches.

## Propose a cited correction

A signed-in reader can choose **Propose correction** beside an existing scalar fact in Details (also available
where that fact appears in the overview). The canonical subject route `/subjects/{id}/{slug}/edit` retains the
exact subject, property and selected statement address. The editor names the subject and its released Type,
shows the current assertion and citations, and identifies Global as the proposal context. Missing and hidden
subjects use the same concealed unavailable state; a moved subject resolves through existing canonical routes.

Controls follow the current emitted property definition: text and value language, URL or external code, date
precision with its declared calendar, and quantity with explicit admitted units and optional bounds. No unit,
calendar, date precision or word-count coverage is inferred. Known, unknown and no-value remain distinct.
Qualifiers use the property's admitted definitions. Citations retain their statement-level groups and parts.
Explicit current keyboard additions focus the exact new part's first editing control or the empty reference's property chooser (its labelled group when no chooser exists); local identity binds this intent, and pointer use, rejected additions, moved focus and retired or replaced targets remain quiet.
A contributor can remove a qualifier, reference group or reference part added through the current draft controls;
removal immediately returns focus to its surviving add control (or section if no choices remain). Removing the
last added part leaves its local reference group available for another part or explicit group removal. Parts
present when the controls open remain protected; removal never edits selected evidence or submits a command.
Unsupported qualifier or citation values remain visible and are submitted intact with an explanation; an assertion
that is no longer safe under current definitions is rejected without narrowing it. Definition labels use the
existing locale fallback; a value's language remains authored data.

The session BFF sends the generated client's `POST /v1/subjects/{id}/candidates` with only `{statement}` and an
idempotency key. It uses current session authorization and CSRF handling; ingestion Source metadata, term-map
replacement, relations, media and rich document authoring are outside this form. A `schema:name` fact does not
replace labels. The native endpoint owns current Type/release validation, permission and source provenance.
Invalid, denied, stale and unavailable outcomes retain the draft. Reloading definitions retains the draft too.
An uncertain outcome freezes editing until an exact retry resolves the original request and key.

Success means **proposed, awaiting review**. It does not accept, adopt or mutate the selected assertion. The
returned candidate identity and session consistency token feed the existing comparison/review region. That
region selects only that exact candidate, including when it requires continuation; another candidate never
stands in for it. Acceptance and Global adoption remain separate explicit confirmations, followed by the
ordinary anonymous reader. Only the reader's exact selected statement confirms public selection. The public
link uses existing canonical subject handling.

## Imported suggestions

The canonical subject overview and Details offer signed-in readers an **Imported suggestions** region after the
reading content. Opening it loads a private, uncached review through the prepared BFF session; public HTML and
anonymous reads contain no candidate data. A public subject never implies permission to accept or adopt. The
native command checks the current account's permission, and refusal removes the review data from the region.

Choose a named descriptive field admitted by the subject's emitted Type, then traverse its native candidate
pages, twenty suggestions at a time. The review compares the ordinary public field values with a proposed value
and its qualifiers, references and available source-record licence/attribution. Related labels use supplied public
summaries, without per-value hydration. Import details disclose the source record and source/converter revision.
Missing attribution stays missing; the browser does not infer a licence or permission from the provider.

Acceptance, rejection and selection are separate confirmations. Accept and reject use the observed candidate
decision head; rejection retains the assertion. The comparison distinguishes awaiting-decision, rejected,
accepted-but-unselected, actually public-selected and retracted suggestions. A native selected rank without its
ordinary public reading remains unconfirmed. Deprecated assertions do not establish successful selection.

The public-selection draft starts with all currently disclosed selected values, including those outside the
displayed candidate page. Reviewers explicitly include or remove values and choose normal or preferred rank.
The emitted property's multiplicity limits a single-valued field to one selection; multivalued fields permit at
most 32. Rejected, retracted, deprecated and unresolved draft choices cannot be submitted. A draft choice that
has not been redisclosed after reload needs a fresh comparison or explicit removal. Loading another candidate
page, changing fields or reloading does not silently discard the draft, removed choices or edited ranks; newly
disclosed public selections join the draft unless explicitly removed. No hidden count or hidden value is inferred.

Selection uses native Global adoption in replace mode with the observed slot adoption head and the complete
explicit selection. Confirmation shows its values and ranks and explains that unchecked values are replaced;
an empty replacement explicitly clears the field's selection. No per-row action substitutes one candidate for a
multivalued field. Optional exact target, sameAs and qualifier-key addresses remain available to existing relation
callers; browser Context overrides and community editing are not introduced.

Each confirmation carries an independent idempotency key. An uncertain retry retains the exact request, draft,
heads and key and freezes editing until that request is resolved. A 409 retains the selection draft, requires a
reload of the comparison, then another explicit confirmation with a new key. Reload never automatically resubmits.
No command grants permission or changes account scopes; a current refusal removes the review data from display.

After a confirmed command the browser reads the ordinary public subject once without viewer authorization,
carrying the native session consistency token. Only the returned exact selection and its normal/preferred ranks
establish successful public replacement. An accepted suggestion can still need adoption; a submitted adoption
whose public read is not yet confirmed remains pending. Manual reloads check again; there is no polling or
replacement of public page data with proposal or mutation JSON. A confirmed selection links back through the
ordinary canonical subject reader, preserving merge and language handling.

The current native candidate read requires a property and, for relation slots, a target address. There is no
subject-wide candidate or relation-slot discovery read. This region therefore covers descriptive property slots,
including classifications, and does not offer an invented list of imported relation targets or a raw-id entry.

## Withdrawing a just-submitted contribution

After an ordinary field correction succeeds, its exact returned candidate offers **Withdraw contribution** beside
the existing comparison and subject link. The confirmation addresses that contribution alone. It calls the declared
native `DELETE /v1/subjects/{id}/candidates/{candidate}` through the session BFF; original write-revision authorship
and current `statement:delete` authority remain native decisions. Source provenance, subject creation, adoption and
target identity never establish ownership. An unserved lifecycle route remains unavailable, with no local tombstone.
The subject candidate reader offers the same withdrawal and restore for the exact reviewed candidate; native author
evidence remains the only ownership basis.

A confirmed deletion clears the correction draft, private comparison and cached subject/candidate payloads. The BFF
rereads the current subject and candidate slot in parallel and returns only availability, without the removed text or
author profile. The subject keeps its identity. **Restore contribution** requires another confirmation and a new
native `POST …/{candidate}:restoreDeleted`, checking current native author authority and Global `statement:propose`.
It does not change acceptance or adoption, undo moderation/source fences or restore terminal consent/account state.
An actual restore 409 ends restoration in this flow. Missing or concealed reads share the unavailable state.

Explicit refresh replaces prior action assumptions: confirmed availability offers withdrawal, a visible tombstone
offers restoration, and an unconfirmed reading offers refresh alone; only a confirmed restore command reports
restoration.

Decision: keyboard contribution confirmation or exact retry hands lost focus to its current confirmed effect or
refusal after clearing settles; an unchanged surviving retry keeps focus, and moved focus or retired holders stay
quiet. Confirmed effects remain confirmed if clearing throws; availability reads never announce restoration.

Contribution withdrawal and restoration share their enclosing editor's departure decision: only a sent unresolved
command protects route/search departure and browser unload; Stay keeps exact retry recovery without sending, and
Leave retires local recovery and late callbacks without cancelling native work. Confirmed effects or refusals release
that command before any clearing callback; reads and dismissed confirmations remain clean.

Uncertain retries keep the exact operation, subject/candidate, consistency token and idempotency key. The original
server thirty-day window applies; the interface creates no local deadline. Until the producer publishes a deadline
DTO, it displays no invented date or countdown. The temporary typed port uses the generated client's existing runtime
transport and must bind to generated lifecycle declarations when published. Page stories are declared-interface
examples, not native acceptance or visual-review evidence.

## Context review

An actual subject reading links its native Context to
`/{locale}/subjects/{id}/{slug}/context-review?context={contextId}`. This companion editor retains the public
canonical subject frame. It verifies the explicit Context with native `GET /v1/contexts/{id}` after session
preparation and explicit opening. An unqualified review address is temporarily redirected to the Context carried by
the admitted native Subject reading, retaining its Realm and exact-slot search. The redirected address makes that
Context explicit before the private editor opens. Its label and Global/community scope come from that response. A Realm name
never supplies editorial scope, and this route does not change the selected Realm reader or its publication.

The editor reuses candidate comparison for descriptive fields. Existing exact-slot links may additionally supply
`property`, `target` or `sameAs`, and an admitted qualifier `key`. Those addresses travel intact through native
candidate listing and adoption; a relation property without its exact address is not offered as a scalar field.
The comparison names the selected field and shows anonymous Global values first, then the authenticated Context
reading, each with its supplied related summaries. The two readings sit side by side on wide screens and stack
in the same order on phones. Changing fields hides the previous comparison until the new read arrives.
Native adoption and resolution distinguish inherited, replaced, suppressed and unresolved
readings. Relation resolution is field-wide, so the editor labels its disclosed exact-slot preview accordingly
instead of assigning a field diagnostic to one relation or picking a winning candidate.

Global supports replacement only. Community review additionally offers inherit and suppress with an empty command
selection; switching modes retains the replacement draft. Replacement uses normal/preferred ranks and emitted
cardinality. Candidate acceptance/rejection and slot adoption retain their separate observed heads and native
`context:accept` / `context:adopt` checks. Reading or preparing the Context grants neither write permission.

The private no-store session BFF preserves current identity, CSRF, session continuity and idempotency. A stale
comparison keeps the draft and mode, requires reload, then a new explicit confirmation and key. An uncertain
request freezes its exact payload and key for retry. Confirmed writes re-read the actual Context, subject and slot;
a failed reread remains unconfirmed. A local adoption never claims whole-Context publication. A separate link
opens the ordinary public Global subject. When the review route carries a validated Realm, the return link uses
that reading’s canonical slug and Realm alone. Editorial Context and slot parameters stay in the review.
Candidate data never enters public SSR or its dehydrated cache.

### Named editorial Context lifecycle

The Context review workspace links to `/{locale}/contexts/new`, retaining the exact subject and canonical slug
for its review link. `/{locale}/contexts/{id}` opens the same private lifecycle workspace. Both routes are
noindex; Context content loads only after session preparation through the private no-store BFF. A named Context
uses generated `POST /v1/contexts` with its data-language label and existing native creation authority. Success
retains the returned identity and rereads `GET /v1/contexts/{id}` before offering the existing subject review link.
Creating a Context does not publish a catalogue or website or change the Realm reader's selected Context.

With a supplied Subject and slug, the public return remains available even when the Context cannot be read.
The review link uses that Subject and the current readable Context. It disappears during an unresolved command,
on a failed read and for a retained tombstone. A missing lifecycle response leaves the current reading available
without an Active label. Review permissions and lifecycle actions are evaluated independently.

A readable community Context offers an explicit deletion request and confirmation; it does not assert ownership.
Global is communal and offers no deletion. Generated `DELETE /v1/contexts/{id}` and
`POST /v1/contexts/{id}:restore` recheck native current resource-owner grants, independently of creation history.
The selected native `GET /v1/contexts/{id}/lifecycle` read supplies current retained lifecycle metadata;
`GET /v1/contexts?deleted=true` discovers only currently readable tombstones with native restore authority.
The ordinary directory defaults to active authorized Contexts and supports prefix selection with an opaque cursor.
An unknown or nonvisible 404 supplies no tombstone or inferred Global Context. No owner flag or browser deadline decides restoration eligibility.
Denial, revoked or transferred authority, conflicts and expired native restoration remain refused outcomes.

Confirmed deletion unmounts private candidate comparisons and drops cached Context labels before rereading the
actual native state. A concealed or unavailable reread displays no old private payload. Confirmed restoration is
separate from successful current reading. Ordinary subjects, contributions and Global selections remain independent;
no page claims cascade deletion or completed cleanup. A failed request keeps its draft, exact action and key.
An uncertain request remains sealed for exact retry; a definite refusal allows explicit review of a new request.
Lifecycle controls admit only their current observed draft, target, action and confirmation; a retained retry may replay only its still-unresolved command with its original payload, key and session.
Current keyboard commands keep a surviving opener or focus their local result/recovery summary after settlement, including confirmed success with an unavailable reread; pointer use, focus movement and retired workspace intent stay quiet.
All actions preserve current session identity, CSRF, native response/session headers and current authority through
the existing BFF. Lifecycle command responses carry identity and state; the lifecycle metadata read supplies the native deadline.

### Editorial Context workspace

`/{locale}/my/contexts` is the signed-in **Editorial Contexts** directory in the existing Web shell. It lists
current readable Contexts, not Contexts owned by the reader. Search, active/deleted selection and cursor navigation
consume one bounded native directory page; an unavailable producer renders unavailable rather than scanning a
catalogue or substituting sample rows. `/{locale}/my/contexts/new` accepts multilingual names and, optionally, one currently released settings ID through
the generated native Context creation method. No-setting creation remains the default. A chosen policy is captured
by native create as `{id,release}` plus the released inherit/suppress defaults; the returned Context DTO is not an
Item.

The mounted header searches the Active or Deleted directory by prefix. Keep a local form until the scoped
field mounts. A new query keeps the selected list and starts on its first page. Recover an expired cursor
with First page while keeping both query and list. Each row opens the named Context and identifies Global or
community scope. Deleted rows show the supplied purge date when disclosed. Empty pages with continuation use
page-local copy. Exhausted later pages offer restart with the same search and filter. Clearing an empty search
keeps the selected filter and drops the cursor. Only an exhausted first page can report an empty directory.

An active Context leads with Subject review. Wide layouts place the picker beside the saved policy.
Phones put the picker first. Deletion and restoration stay separate from Subject review. Personal pages
link back to Editorial Contexts. Catalogue entries with a validated Subject and slug also offer a return to
that Subject. Neither path transfers permission.

An admitted Subject review can return to the same tab’s original Context picker and then to the selected
directory page. The handoff keeps the latest route coordinates, bounded
[visited positions](filtered-lists.md#context-directory-consumer), row offset and keyboard intent in memory.
Restore the named row in view and return keyboard focus there, falling back to the heading if it disappeared. After
the same session rereads the active Context, the picker makes one private, authenticated Subject read with
that Context. Only a matching Subject and Context with a current label restore the selection. A direct visit,
changed session, failed read or redirect leaves the picker empty. Typing or choosing another Subject takes
precedence over a late response. No previous label, suggestion list or permission is reused.

Both creation entries explain the private review and unchanged Global selection before submission.
The standalone workspace identifies the reread Context in its page heading after creation.
Names, policy selection and review share one creation draft across widths. The form shows pending or denied
creation access before the name fields. A confirmed response uses the returned name when available and
offers an explicit link to the Context before the captured policy. Opening it checks current access again.
Filtering policies keeps the selected option available even outside the matching page. Enter in that filter
never creates a Context. If the chosen policy disappears, withhold its preview and require a new selection or
an explicit return to built-in defaults.

`/{locale}/my/contexts/{id}` reads the native Context and read-only settings/defaults. A disclosed subject picker
links to the existing subject Context review with the selected Context; reading grants no acceptance or adoption.
Creation is offered only from native `viewerActions` on the Global `semantic.context` parent. Community deletion
and restoration use current native actions for that exact resource, never creator history, website scopes or a
copied authorizer. Global has neither lifecycle action. A missing resolver leaves changes disabled.

The generated `GET /v1/contexts` and `GET /v1/contexts/{id}/lifecycle` methods bind the signed-in workspace
directory and lifecycle reads. Each directory entry is exactly
`{id,kind,labels,state,deletedAt,purgeAfter}`; labels and lifecycle dates come only from the current authorized
server response. Create, read, delete and restore remain the existing generated methods. Decision: production
`/my/contexts` reuses the community twenty-row directory parser and native viewerActions/restore deadlines; it
does not infer ownership.

Each mutation seals one payload and idempotency key. Unknown outcomes permit only exact replay while retaining the
draft. Confirmed writes reread native current Context, lifecycle and actions with returned session continuity;
a failed reread never resurrects cached labels or grants. Conflicts, expiry and holds require current rereading
and explicit review before a new intent. Deleted metadata can be displayed only from the lifecycle read, including
a directly opened deleted Context. Server-supplied purge dates are informational: no browser clock grants restore
eligibility or promises success. Context deletion makes its editorial source unavailable and normally allows a
30-day restore period subject to current native permission and retention checks. This workspace changes no
Realm/Space binding, fallback, grant or ownership.

Existing Context deletion and restoration protect route departure and browser unload while sent or unavailable:
Stay retains exact recovery; Leave retires local callbacks without cancelling native work. Ordinary reads and
confirmed commands permit departure even when the subsequent read fails.

Private query keys include actor, locale, directory query/filter/cursor or resource identity. Private data is
removed on actor retirement, logout and denial, and hidden during current rereads. All eight launch locales share
the same phone390/desktop1280 behavior stories. Ordinary Web visual review receives these exact story IDs, each
reviewed at both widths through viewport globals:

- `context-workspace--directory`, `context-workspace--directory-return`, `context-workspace--multilingual-directory`
- `context-workspace--deleted-directory`, `context-workspace--empty`, `context-workspace--search-empty`
- `context-workspace--loading`, `context-workspace--unavailable`, `context-workspace--stale-cursor`
- `context-workspace--create`, `context-workspace--create-denied`, `context-workspace--active`
- `context-workspace--global`, `context-workspace--read-only`, `context-workspace--permission-unavailable`
- `context-workspace--deleted`, `context-workspace--revoked`, `context-workspace--expired`
- `context-workspace--retention-hold`, `context-workspace--delete`, `context-workspace--restore`
- `context-workspace--conflict`, `context-workspace--unknown-outcome`, `context-workspace--confirmed-reread-unavailable`

Theme and locale also use globals; these fixtures make no native or visual approval claim.

## Relation contributions

The relation editor starts with its Subject and the admitted return. A signed-out visitor can sign in and come
back to the same editor. Review names the selected relation, target and role when disclosed. Technical details
retain the exact slot. Returning to the draft moves focus without changing the comparison or sending a command.

Work Parts and Character Relationships keep each open draft independently reachable by a local number.
Numbers are private to that mounted page and never become route operands. Work Parts links the current list
to its addition form and active position review. The Character editor groups its selector by appearances,
relationships and cast credits. After a group change, only the successful current stream supplies corrections.
Unavailable fields stay in a separate disclosure. All existing holder, consent and command checks still apply.

Decision: the public relation entry carries one closed `origin` observation with the admitted Subject, actual
Context, optional admitted Realm, locale and one immediate public Subject return. It is visit intent only. The route
checks its complete address against 2,048 characters and UTF-8 bytes, using the installed Subject return validator;
malformed, conflicting, foreign, wrong-locale, wrong-Subject, recursive and oversized input is refused without
truncation. The generic observation stays separate from `realm`, `via`, `creditHandoff` and `relatedWorkHandoff`;
mixing it with a specialized handoff is invalid. The menu retains its existing no-Realm eligibility and sign-in
handling.

An observed non-Global Context or Realm stops before Subject, page, label, editor or session reads and offers its
compatible public return plus a separately named general public Subject visit when the route cannot represent that
Context. A fresh Global choice drops the observation and keeps only the validated public return before using the
existing current Global read and advice. Direct Global and existing via-only visits retain their contract. Return and
browser history reacquire the current public reading; this entry carries no assertion locator, so only the current
Subject heading can regain focus. The local guard adds zero native requests; chosen Global sessions and public
returns use their existing bounded reads.

The canonical Global overview links to `/{locale}/subjects/{id}/{slug}/relation-edit`. The route keeps the
subject's canonical identity and shared frame; Realm readings do not expose a Global writer. There is no browser
Context override.

After session preparation, contributors choose an effective released relation property and a real target through
the existing subject picker, or edit one of the public reader's existing relations. Classification properties stay
in descriptive-field review. Qualifiers use released property meanings and item pickers for roles and declared
keys. Decision: admitted relation fields come from the exact Type descriptor; qualifier definitions missing from that
projection are filled from the same pinned release. Existing qualifiers, original names and reference parts survive
replacement proposals. Citations are attached
to the immutable statement submitted through native candidate proposal, not to a presentation document.
Relation draft edits synchronously retire their callback lifetime before advancing its revision; retained target, qualifier, staging, citation and consent callbacks cannot restore a replaced property/source or removed qualifier, while current callbacks keep editing mounted controls.

Removing a populated qualifier or replacing a populated relation draft uses an in-form cancellable decision; blank
scaffolding stays immediate, Cancel preserves values, sources and consent, and confirmation is valid only for the
current editor, reading and field. Restore focus after resolution only if it has not moved outside the decision.

Review addresses exactly the property plus target, or an existing unresolved `sameAs` IRI, and the declared item
qualifier key when present. Target and `sameAs` are mutually exclusive. Twenty candidates and their continuation
belong to that address. A failed candidate read retries its exact slot, cursor and session token; a separate
restart opens the first page. Starting a read retires the previous comparison as decision authority, and changing
slots retires the retry destination and late results. Empty intermediate pages retain deliberate continuation.
Decision: candidate More, exact failed-page Retry and explicit Restart/Reload orient only the same admitted focused keyboard intent; preserve a surviving focused opener, otherwise use the current page, empty or failure boundary. Pointer/background reads, movement away and back, Tab, window blur and replaced or retired reads cancel orientation permanently.
Initial standalone or embedded keyboard Open focuses the admitted property control,
or the truthful empty, unsupported Context or failed/denied boundary; pointer opening, automatic reads, moved focus
and retired intent stay quiet. Composition opening and mutation readbacks retain their existing focus behavior.
The comparison shows the public selection for that slot, proposed qualifiers, evidence,
source details, decision and selected rank. Unresolved references remain unresolved; unavailable summaries never
become invented identities. Related labels come from supplied summaries or the existing bounded suggestion response.

Accept and reject use the observed candidate decision head. Adoption uses the observed slot adoption head and
replaces only that target/key slot with one normal or preferred selection. Retracted and deprecated suggestions
cannot be selected. Each confirmation has its own idempotency key; uncertain retries keep the exact request and key.
A 409 retains both draft and comparison, requires a reread and another explicit confirmation, and never silently
resubmits against a new head. Current denial removes review data from display; missing or hidden remains concealed.

An Edition date's rejected Global proposal can supply a fresh correction draft once its exact contribution
lifecycle confirms the original author. The draft copies the submitted date and citations beside the current
selection, and the rejected decision remains in its original review. Sending requires the changed-set review.
A newer Subject revision or changed date slot refreshes that comparison and requires another explicit review
while preserving the author's draft.

Successful commands reread the ordinary public subject with session continuity. Only the exact candidate in that
slot at an admitted selected rank confirms public selection. A committed adoption with no confirmed public result
stays pending. The canonical reader is refreshed and linked after confirmation; private proposal JSON never replaces
its data. The editor's page stories use the shared shell and locale/theme/viewport globals.

Work Parts explicit keyboard opening focuses the admitted private editor heading, including an already open draft; pointer opening, moved focus and retired opening intent stay silent.
Work Parts lets contributors close one opened correction or staged addition while other private drafts stay mounted.
Cancel preserves picker summaries, statement, citation and focus; confirmed close returns focus to its source action,
and reopening starts a fresh editor from the admitted reading. A changed correction requires confirmation; an
untouched staged addition also confirms because its selected target is authored input, while an untouched correction
closes directly. A submitted, uncertain or stale command and an already proposed relation cannot be discarded here.
Composition Close and Cancel settle only the current question for its original draft holder; cancellation, confirmation, draft replacement and reading replacement retire that question synchronously, and stale callbacks neither close a draft nor dismiss a later question.
Work Parts More, Restart, Reload and explicit read retry orient only a still-current focused keyboard intent: preserve a
surviving meaningful opener; otherwise focus the count-bearing current slice (including empty/no-stream) or the visible
failure alert. Movement away and back, pointer or Tab interaction, window blur, replacement reads and retirement cancel
orientation permanently; independent corrections and exact unresolved commands remain intact. A read action attempted
while busy cancels pending orientation without starting duplicate transport; retired reads stay silent.

The Organization compact frame and Contribute menu add **Producer history** at
`/{locale}/subjects/{id}/{slug}/producer` without widening the shared View enum or replacing `$view`. Parent `wdt:P749`
and predecessor/successor `wdt:P1365`/`wdt:P1366` bind only when the active release admits their direction, range and
inverse; unreleased requested fields stay named unsupported. Display predecessor, successor, parent, subsidiary and
credited role as distinct meanings. Do not infer mergers, chronology or identity equivalence from a name, a date or a
symmetric edge. Repeated credited names do not create organizations. The page is one native bounded relations/links
window with current qualifiers, references and independently readable related subjects; continuation is explicit and
incomplete history is not a complete genealogy. Date precision and unknown status are preserved. Editing opens the
existing admitted relation/fact workflow with exact subject, statement and return context; returned proposals remain
awaiting review. A stale selected assertion requires explicit reselection. Concealed endpoints stay concealed. There is
no inferred global company tree and no per-card fetch loop. Native producer APIs, publication, authorization and durable
semantics stay with their existing Goal; missing producer capability is named unavailable. Decision: this release admits parent `wdt:P749`, predecessor `wdt:P1365` and successor `wdt:P1366` as independent
directed organization relations with start and end qualifiers; Semantic owns configuration and Imports owns
identity/source mapping.

The Producer history page names its page controls separately from correction. An incomplete page without a native
continuation still reports partial coverage and offers no Next action. Keyboard pagination and retry focus the newly
admitted heading when the outgoing control disappears. Moving focus elsewhere, leaving the window or retiring the
reader cancels this handoff.

### Ordinary Organization history

The ordinary Organization overview reads history without entering the People editor. It names the released grain,
retains multilingual descriptions, and groups admitted authored/text facts, dates and outgoing organization or credit
relations. The People profile read and biography affiliation model remain shared with correction; the producer model
binds requested predecessor, successor and parent descriptors. Unconfigured predicates are unsupported, not empty
history. An admitted field with no assertions is empty; an independently concealed destination is withheld; a missing
native document presentation is unavailable. No date, label, redirect or repeated credit creates an inferred edge.

Each assertion can open its rank, original statement identity/revision, start/end qualifiers and grouped citations.
Partial date precision remains with the native value. A disclosed destination visit carries a bounded Organization
field/assertion locator in the existing Subject visit address. The return reads the current page and restores only the
same holder, Context, property, candidate, revision and release; a changed, concealed, removed or no-longer-admitted
assertion reports the change and focuses its current field. The address retains no authorized reading snapshot or
nested return chain. Browser back/forward preserves inspection intent and reacquires current reading authority.
Only the currently displayed Organization path with compatible Context and Realm may replace its browser address.
An embedded reader keeps the inspection and its exact destination links local to that reader. Inspection returns
focus to its surviving opener within the same field and offers the exact statement correction address with the
selected Context and Realm. Facts, Relations and Works remain the full reading/correction routes and own their native
continuation and command recovery. Replacing the source, locale, provider, session observation or exposure retires
values, links, open inspection and its return controls. Delayed profile reads cannot revive them; authority retirement
needs a fresh Subject observation.

Decision: the ordinary overview uses one fresh shared People profile observation, and delegates inverse relations and
continuation to the existing Relations/Works readers rather than inferring incoming edges from outgoing facts.
Decision: use a validated Subject fragment containing the exact Organization field assertion and Context; on return,
reopen only an exact match from the current page read and focus the field when the assertion has changed.

**Cost:** One People profile read per admitted composition observation (one Subject GET and the existing active
definition pointer/release GETs), with one request in flight; no per-row hydration, session/exposure reads, commands,
polling or automatic retries. A failed ID-only fallback offers one explicit full-page refresh of the current Context.
The accepted public response is at most
2 MiB of serialized UTF-8 JSON; admission temporarily serializes it once. At most 32 released fields and 20 assertions
per field are presented, with at most 32 qualifiers, 16 reference groups and 16 parts per group per assertion. An
oversized assertion is withheld intact and the overview explicitly directs the reader to full facts/relations.
Only one evidence inspection and its opener are retained in the mounted view. The return fragment is capped at 2,048
characters and retains at most nine fixed locator values; exact resolution examines at most the selected field's 20
assertions. Browser history carries no assertion payload, authorized reading or nested return chain. An explicit
refresh reloads the current page Context; it does not repeat the incapable ID-only fallback read. Work is O(released
fields + accepted public bytes); retained UI references share the one admitted public response and release.
JSON/string/object overhead remains additional memory. Locale strings wrap and all actions have 44px targets in the
existing phone390/desktop1280 theme layouts. Source stories are illustrative, not native or browser verification.

### Producer-history correction entry

Decision: the existing public Organization entry carries the observed Subject Context and one immediate same-Organization return; unsupported Context or Realm visits offer that return and a separately named fresh Global visit, while an oversized exact history return falls back to the overview with an explanation.

The entry remains inside the existing public `renderedActions` and Realm gates. The route admits only a closed same-locale Organization overview return with matching selected Context/Realm where supplied; it rejects nested returns, duplicate fields, contradictory selectors, other origins and intents over 2,048 characters or UTF-8 bytes across the outer query. A supported Global visit drops selected Context/Realm and keeps only that immediate return. Direct legacy `/producer` visits remain Global. The return rereads the current public Subject through the Organization reader; only its existing history locator can reopen a current disclosed assertion. No producer row is selected from that locator.

**Cost:** no entry read is added. An admitted Global visit performs the original fresh producer-history read and its existing operation advice. Returning starts the existing public Subject/Organization observation again. The address retains one immediate return, capped at 2,048 characters and UTF-8 bytes across its query; an exact history locator that does not fit is not shortened and uses the overview return instead. Existing producer stream/page/detail limits and Organization reader bounds are unchanged.

## Statement consent

A pen name can identify the person or organization behind it. Before either decision show both names and the
relationship in reading order. Use the admitted identity labels and the property's name from the statement's
pinned release. If either name or the relationship cannot be bound to this exact statement, offer a fresh read
and disable both changes. Public labels cannot fill gaps in the private review.

The relation editor follows the released `disclosure: sourceOrConsent` rule.

- Adding a citation submits the relationship for ordinary sourced review. If selected, it can appear publicly
  without the account's consent. Require the contributor to add or clear a typed citation before proposing.
- Without a citation, the contributor declares that the target is the identity linked to their account. The
  native proposal checks this. Proposing keeps that statement private. Show the selected target at confirmation
  only after the exact participants pass disclosure checks. Offer the returned statement's consent link separately
  from editorial decisions. An existing unsourced statement in the same slot can offer the same review entry.
- Authorship, creating the subject and source provenance confer no consent authority. The current linked account
  must also have the required Global permissions. A readable candidate alone proves neither permission nor consent.

Open `/{locale}/subjects/{id}/{slug}/statement-consent` with only the property, candidate and exact relation slot.
After session hydration, explicit opening starts a bounded private candidate read and a separate anonymous subject
read. Let the reader continue past a sparse page, retry the same cursor and session token after failure or restart
from the first page. The exact `GET /v1/statements/{id}/consent` read supplies current operations and the owner's
disclosure decision for an eligible unsourced statement. Show this decision only when supplied. Report public
presence independently. Consent given and absent from the current public view can both be true.

Keep **Leave unchanged** beside the sharing review. Explain that sharing could expose the connection between
these names to anyone. Retraction is a separate, permanent decision for one statement. It leaves the contribution
in place and has no undo or 30-day restore. Each decision requires a fresh confirmation of the linked identity
and its own explicit action. Keyboard review moves focus to the relevant result or confirmation, and cancellation
restores the initiating action in the same reading. Pointer use, moving focus or retiring the holder cancels
deferred focus. A public refresh never moves focus or clears a current confirmation.

The session BFF retains CSRF protection, current credentials, native idempotency keys and session-token continuity
for `POST /v1/statements/{id}/disclose` and `POST /v1/statements/{id}/retract`. Each write checks current authority.
An uncertain response retains the exact operation, identity and key for retry. Withhold earlier consent and
public status until resolved. Denial or concealment of a command clears prepared values. Invalid or conflicting
requests require fresh review and confirmation.

After a confirmed write, reread the anonymous public subject using the native session token. Public refresh never
repeats a write. Confirmed retraction clears the assertion payload, including a lagging public value. Report
pending removal until the anonymous result no longer includes the statement. Keep private data in component state
and no-store responses, outside public SSR and dehydrated query caches.

Leave unchanged and Back to subject use the canonical public subject address without the consent query.
Why this value opens the Global explanation only when the anonymous result includes that exact property and
statement. Withhold it during a command, an uncertain outcome or a terminal retraction. Neither destination
carries the consent slot or uses a private label for its slug.

## Principles

- **Readers first.** A page shows covers, titles, people, scores, what people say and what to do next, in words
  readers already know. Contexts, revisions, identifiers and provenance sit at the end of the page or behind
  "Details".
- **Nothing raw.** No value is ever shown as an internal identifier, a media id, a document id or a property CURIE.
  A value the page cannot present is left out of the reading view and remains available in Details.
- **Every list is traversable.** A preview shows a few items, an exact or "at least" count, and a link to the full
  view. A full view pages with a continuation, never a fixed slice.
- **One type system.** The presentation template and admitted data supply views and sections. Family layouts place
  those sections and their controls for the reader's task.
- **The page works without JavaScript.** Every view is a server-rendered URL; personal controls hydrate on top.
- **Honest states.** A section whose read failed says so in a sentence with a retry; it is not silently empty and it
  does not break the rest of the page. A contested fact shows as unresolved, with a link to the competing claims.

## Views

A subject page is a set of views, each with its own URL under the subject's address:

Decision: Overview and configured named-view aggregate reads follow the lifetime of their exact Query observers through the server request; another exact observer retains shared work, while final retirement prevents later continuation, overview, Terms advice and author hydration stages, and a fresh visit starts current native work.

The anonymous Global subview visit asks the public Overview for its canonical
address before opening the named view. A stale address returns the canonical
destination and preserves the visit's search and fragment. An admitted Overview
supplies the frame, navigation and previews to the named-view response. The named view
and each continuation still run their own current read and must agree with the
Overview's Subject and Context. When the Overview supplies a Book type frame,
the same response carries it. The exact loader Query owns the composed visit.

| View       | Path          | Shown when                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview   | `/`           | Always                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Editions   | `/editions`   | The type has editions or releases, and at least one exists                                                                                                                                                                                                                                                                                                                                                                                                        |
| Contents   | `/contents`   | The type has ordered parts (volumes, episodes, chapters, routes) and one exists. The work-parts editor can review explicit native-string positions for memberships on the loaded page; each change is an independent proposal. A TVSeries parts view can open episode creation with that series as a confirmed membership suggestion and return to highlight the new child on the current stream page, or show its located identity without scanning later pages. |
| Characters | `/characters` | At least one appearance exists                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Credits    | `/credits`    | At least one credit exists (staff and cast)                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Relations  | `/relations`  | At least one relation exists in either direction                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Reviews    | `/reviews`    | An open read exists (shown with an invitation when empty)                                                                                                                                                                                                                                                                                                                                                                                                         |
| Discussion | `/discussion` | An open read exists (shown with an invitation when empty)                                                                                                                                                                                                                                                                                                                                                                                                         |
| Lists      | `/lists`      | At least one public collection contains the subject                                                                                                                                                                                                                                                                                                                                                                                                               |
| Details    | `/details`    | Always: every fact with qualifiers, sources, identifiers and history                                                                                                                                                                                                                                                                                                                                                                                              |

A person or organization shows Works (their credits, grouped by role) instead of Credits, and Characters (roles
they voiced or played) when any exist. A character shows Appearances (works, with role and cast) and Relations.
A Realm-routed page adds nothing to this list; it changes the population of scores, reviews and discussion (see
[Realm context](#realm-context)).

Repeated previews of the same planned list, including different limits, contribute its strongest supplied count once (an exact total before a lower bound); any unknown total stays unknown, distinct lists add as before, and every preview must independently fit before its link is hidden.

Separate available destinations from the few links promoted for readers. A closed feature has no link and its
URL redirects to the overview. Omit empty views except Reviews and Discussion, whose open reads invite the first
contribution. When an unfiltered list fits in its overview preview, omit its navigation and See all links. Its
direct URL still renders. Keep a defined but temporarily unavailable list reachable without an invented count.

When Overview is the only panel, place the admitted destinations next to the facts as ordinary links.
Start with Details and the available Editions or Releases. Follow them with the remaining views in directory
order, with their counts when known. Let the links wrap and omit the group when there is nowhere to go.
Leave destinations already offered in the community section there, alongside their counts and Questions.

For multiple panels, follow the [Overview order](#reading-first-overview). Keep the remaining admitted links
in More in directory order, with their counts when known. A template can label Contents as Episodes or Volumes.
Keep the sticky controls below the shell header and preserve the [Book cover handoff](#read-a-literary-work).

A named view starts with a small cover and a title linking back to the overview. Keep the full accessible
title and show up to two lines while the Subject tools are closed. Opening the native disclosure reveals the
full title, original title, type and date when supplied, admitted destinations in order with their counts,
Library and other available actions. Keep explicit return links and the task’s own actions outside it.
Use ordinary links with `aria-current` for the current destination. The links work without JavaScript.
Escape closes the current disclosure and restores focus to its control.

A single paged list owns its heading and continuation. The frame adds a page heading only for documents with
several groups or without a list heading. It never repeats a list's continuation.

Relations retain one native page per stream: successful More replaces it, pending or transport failure preserves its exact retry, native refusal removes it, and repeated cursors or 64 successful requests (including the supplied page, excluding retries) require a native first-page restart; empty pages follow their actual continuation and announcements count only the accepted window.

Decision: an owned relation continuation passes its TanStack abort signal through the server Request to the native page fetch; retirement is best-effort, and current owner, representation and admission checks decide whether a late result can install.

Members continuations reject conflicting native subject IDs, route template keys and available account identity reads before projecting rows; the DTO cannot independently prove a handle-to-ID relationship without an account identity read, a generic fallback's route or the selected view, so those remain with native target resolution and canonical changes return to ordinary route handling.

## Agents

People, organizations (studios, publishers, bands, groups) and automated agents are agents, whether they arrived
as catalogue subjects (an author imported from a source), as accounts, or both. Every agent has exactly one page.

- **One agent, one page.** An account is an agent. When an account is verified as a catalogue person or
  organization, the two are one agent with one page at the account's `/@handle`; the subject's address redirects
  there. An agent without an account keeps its subject address. The page is the same either way.
  While the account is suspended its page is not served, and the subject's address serves the subject page.
- **Views.** An agent's page is a subject page: Works (credits by role) and Characters come from the graph; an agent
  with an account adds its public posts, reviews and collections; an organization adds its members and, if it
  chooses, the accounts that speak for it. The view rules above apply unchanged.
- **Speaking for another agent.** A person's account acts for an organization through membership in that
  organization; what it publishes as the organization is the organization's speech and appears on the
  organization's page. A pen name or a collective name is its own agent, related to the people behind it; a link
  that is not already a sourced public fact is shown only when the people behind it make it public.
- **Who controls what.** The agent controls its self-presentation: display name, avatar, bio, links and which of its
  activity views are public. Sourced facts about the agent (dates, credits, affiliations) stay under the ordinary
  edit and review process with their sources; the agent can dispute them there but cannot remove them by owning
  the page. Its own statements about itself are accepted with the agent as their source.
- **Verification before merging.** An account becomes a catalogue agent only through verification. An unverified
  claim never merges pages or changes attribution.
- **Separate personas are separate accounts.** A person who wants a reading life apart from their author page uses
  another account under the same controller; ratings still count once per controller.
- **Never inside a Realm.** An agent's page is never routed inside a Realm or Zone. A Realm is a venue where the
  agent speaks, not where its identity lives.

## Overview

The overview answers "what is this, is it for me, and what do I do next" in the first viewport. The default section
order below supplies stable anchors. The [reading-first layouts](#reading-first-overview) arrange the admitted sections
for Book, Screen, Game and Software. Omit sections that the type does not support.

Render the composition-owned identity and primary actions once before specialist readers. Both a top-level
`SubjectHeader` and the `header` slot supply this identity. Keep the remaining nodes in their supplied order.
Put Atlas and secondary discovery in **Subject views and actions** after the main reading. Start the optional
map check only when its disclosure is open and the viewer has map access. Its live permission refresh can retire an active reading
even when the link is hidden.

1. **Identity and next action.** Available artwork, title in the reader's language with the original title quietly beside it;
   type and date; principal creators, linked; the headline score with its population and count; the reader's own
   status, progress and rating with one primary action (Continue, Start, Add). On phones the cover is a thumbnail
   beside the title. The primary action area follows that row on phones. The [Collections panel](../apps/web/src/library/subject-collection-journey.md#like)
   holds the Subject Like, its audience and the reader’s curated destinations. The progress shortcut
   shares a row with status. Both progress and copies remain available in status management.
   Follow and Contribute retain their own controls.
   Public reaction counts include both audiences. The overflow menu carries copy link and report.
   Signed-in readers can retry a failed own-reaction read from the header; each retry starts a fresh
   page-scoped observation, stays disabled while pending and keeps public counts visible.
2. **About.** Show the synopsis, key facts chosen by the type's template, genres, the most-used tags
   and content warnings. A standalone About section can show the short Summary if it has no synopsis or
   identity header.
   Long synopses start with a plain excerpt of at most 420 characters and two paragraphs, excluding spoiler-marked
   text. A native Read more / Show less disclosure preserves the complete rich document, links and inline spoiler
   controls without clipping focusable content. While other sections load, the same reader keeps the selected
   synopsis, disclosure state and keyboard focus for the same supplied response. Its evidence link returns to that
   exact selection and expansion. A replacement response starts a new reading unless an exact return applies.
   Keep the unavailable state when a document cannot be read. A short description may accompany it.
   The first eight template-selected fact groups show at most three values each, with
   up to six ordinary tags and six spoiler-gated tags. Link shortened fact rows to the complete Details, including all
   additional values, qualifiers, references and tags. Spoiler buttons name their current Show / Hide action.
3. **Parts.** For types with parts: the next part for this reader, then the ordered list preview.
4. **Relations.** Related subjects grouped by relation group (order, derivation, world, membership), each with
   cover, title, relation label and date. Series order is shown as order, not as a list of links.
5. **Characters.** Main characters first, then supporting, each with portrait, name, role and cast.
6. **Credits.** Principal staff by role, in credit order.
7. **Ratings.** The score distribution, count and population, the reader's Realm scores, and a link to Reviews.
8. **Reviews and discussion.** Public Global and native Realm review/discussion windows retain Content's order,
   bylines, canonical thread links and bounded continuation. Current cards mount only the controls admitted by
   Content's selected-card advice on the exact thread and first-post revision. Recorded value, historical scale, question revision and original
   target remain independent of current question, personal vote and selected population, including zero, retired
   questions and merged targets. A citation without its own complete native provenance stays unavailable.

Content's `listSubjectThreads` and `SubjectThreadsResponseSchema` add current context and reaction freshness; the
retained producer's `reviewContext` supplies a current question, not a historical scale snapshot. The generated
client still declares ordinary ThreadView rows. The default reader consumes Content's installed current card through the existing generated method: disclosed
thread authors, document language/spoiler presentation, opening-post-owned media and public activity coverage.
Its exact/lower-bound reply count remains independent of nullable last activity; missing coverage is unavailable.
The optional versioned `card` seam separately binds historical citation, media and activity to the exact first-post
revision without changing generated declarations. It remains a historical interface, not evidence that the installed
producer supplies historical scale, lifecycle or original-target facts. `recorded` must exactly equal the first post's citation. `question` supplies its own historical id, revision,
label and min/max/step; current lifecycle is separate. `originalTarget` retains its id/label even when `mergedInto`
names the current Subject. Withheld citation has no partial provenance. Media must belong to the same thread and
be declared and referenced by that exact document; it uses the existing media renderer without hydration. Native
activity, reaction counts/freshness and citation disclosure use their existing owners. Runtime selected-card action
advice is parsed separately from historical presentation and retained only as four control states; generated
declarations and `reviewContext` grant no actions. Accounts retains Realm membership, Semantic retains
identity/context authority, and Content remains the action authority.

Decision: Bind controls only to Content's current selected-card advice on the exact thread and opening-post revision; `post.create` opens that thread's existing reply owner, and new-thread creation stays unavailable until Content supplies a concrete Board target. Current `reviewContext` grants neither historical provenance nor action authority.

Decision: render Content's current card disclosures independently of historical citation; retain exact/lower-bound
public activity and at most two opening-post-owned images, and never fill withheld native authors from the public author batch.

The native card's media container is the opening post and each image must be declared and referenced by that exact
document. Spoiler content stays behind the existing disclosure. Admitted overflow uses the existing report menu,
original canonical thread target and route verification configuration; absent configuration links to the thread owner.
Selected opening-revision replacement retires the complete card even when control states happen to be equal.
The historical extension alone retains its thread-container contract; current native cards never fabricate it.

Community reading cost:

- **Session:** Session/CSRF and exposure replacement uses the existing cache observers and adds zero reads.
- **Page:** One native page per region (five overview/twenty full-view rows) and at most one shared author batch for ordinary rows; zero
  added question, vote, media or per-card reads. The page supplies each card's current reaction/viewer baseline and
  watch baseline. Sparse continuation never refills. Retry repeats the opaque cursor. A full region mounts at most
  twenty reaction controls and twenty watch controls.
- **Commands:** Each deliberate reaction change sends one exact-thread write with one idempotency key; an
  unresolved intent retries that same key. Each watch toggle sends the one desired-state PUT/DELETE currently
  admitted by the page, and exact retries repeat the same desired state. A confirmed watch transition spends that
  page's advice, so the inverse control waits for a fresh native page. There is at most one pending reaction command and one pending watch command per
  card: twenty of each in a full region. Reply opens the existing thread `post.create` owner. Overflow opens the
  existing thread report owner. New-thread creation has no concrete target and is not mounted here.
- **Readbacks:** Neither reaction nor watch reads on mount. A successful reaction write performs at most one exact
  thread readback; a deliberate reaction recovery check also performs one read. At most twenty current reaction
  snapshots are retained, each with at most seven counters, one viewer slot and one freshness pair (140 counters
  total). Watch performs no automatic readback; each deliberate Check again performs one GET, and at most twenty
  one-boolean watch states are retained. There is no read history or action polling. At most twenty reaction and
  twenty watch readbacks can be in flight for a full region.
- **Bound:** Source row ≤2 MiB + 64 KiB JSON bytes; page ≤`limit * rowBytes + 64 KiB`, or 43,319,296 at twenty;
  card extension ≤32 KiB; normalized thread ≤48 KiB. Text fields ≤4096 UTF-16 units, excerpts 280, licences 128,
  language tags 64, timestamps 40, decimal source/freshness positions 20. Realm title ≤2048 units/4096 UTF-8 bytes.
  Native media admission inspects ≤32 supplied images within 32 KiB and retains the first two in supplied order.
  Each retained card has ≤2 images with ≤12 derivatives each, hence ≤40 images/480 derivative entries per full region;
  media credit text ≤1024 units, credit licence ≤80 ASCII characters, ≤4 unique obligations, dimensions ≤65536,
  placeholders ≤128/64 units. Seven reaction counters per thread are never summed. Counts are safe integers,
  scale units 0–4096, revisions positive int32. Action advice is capped at 512 KiB JSON per card, two references,
  256 operations per reference and 64 UTF-16 units per action/operation-id string. A twenty-row page inspects at
  most 10 MiB of action advice. Web retains four fixed control states at ≤128 JSON bytes per row, ≤2560 per region;
  operation lists and command history are discarded. Cursor ≤4096 units,
  ≤12,288 UTF-8/24,576 JSON-escaped bytes; local observation UUID 36 ASCII characters. Byte admission caps are
  stricter when several text maxima coincide; oversized extensions withhold only dependent presentation.
- **Memory and Growth:** One raw accepted window, one normalized window (≤20 × 48 KiB), one context/cursor,
  ≤20 author keys, ≤2560 JSON bytes of action state, ≤20 pending reaction intents, ≤20 pending watch commands,
  and ≤20 reaction snapshots (≤140 counters) per region, and no retained prior card tree or source registry. Watch
  status retains at most twenty booleans. Admission temporarily creates
  page JSON/UTF-8 copies and one row/card/normalized-row copy at a time. Parsed-document and JS object overhead
  remains additional; these are logical admission bounds, not exact heap measurements or a transport-input cap.
  Native author display name/handle each retain ≤4096 units, presentation language ≤256 units, and activity one public count/source pair. Projection/rendering/source comparison is O(N + admitted bytes), N≤20. Consumer checks at 1/5/20 rows do not
  establish Content's raw80 or independent 256/1024/4096 growth evidence. Control concurrency remains bounded at
  one owner of each action type per row; repeated network attempts require deliberate user actions and add no
  retained command history. The [page reader contract](../apps/web/src/features/pages/README.md) defines the closed seam.

Connected Current Reading stories cover anonymous/member/writer, admitted actions with truthful recovery, zero,
changed current scale, retired/merged targets and concealed context. 390px/1280px light/dark browser review remains
for the controller; frozen acceptance entrypoints are unchanged.

9. **Lists.** Public collections and reading orders that include the subject.
10. **[Sources](#selected-fact-sources).** Notes, references, further reading, external links and credits.
    The full reader opens from this section. External identifiers stay with their facts in Details.

Community pages decode only against their planned native request and its row limit; missing request metadata or malformed rows make that region unavailable. The DTO omits place, so native board placement remains authoritative.

Decision: every completed community read starts a fresh local visit even at the same URL; retired cleanup cannot
retire its replacement. Local visit identity grants no native authority. Continuation and retry retain the opaque
cursor within Content's nonempty 4096-character bound; continuation and recovery links have 44px minimum targets.
Decision: a retired native observation stays unavailable through an away/back browser epoch; only a fresh native
observation may admit cards again. Mounted regions observe the existing session/CSRF and exposure caches, retire
their cards, media inspection/retry, citations and activity on replacement, and return a removed card's keyboard focus to the surviving heading.

Every preview shows at most twelve items (fewer for reviews, threads and lists) and links to its full view when
there are more. When the title is the only known fact, lead with that name, invite contributions and keep
Discussion available.

Section anchors use their stable composition node IDs. Reader headings and full-view links use familiar localized
view names, while relation labels still qualify the rows. Subject identity and page/view headings use Manrope;
serif remains for document Work titles and cover placeholders. These bounds reuse the native aggregate and existing
continuation URLs; Overview performs no extra reads or per-item hydration.

## Covers on pages

A general Subject identity without artwork uses the full title row. Omit the empty image column and avoid
printing the title again on a placeholder. Collection cards, list rows and the dedicated Book cover layout
keep their reserved frames. Use the released frame ratio where supplied, with a portrait 5:7 default.
Keep wide artwork whole. Preserve placeholders for loading, failed or concealed images within a reserved frame.
On a Subject page, the cover opens the original image and its credit. Sources collects credits and notices at
the end of the page. See [Cover](../packages/ui/README.md#cover).

## Disclosed artwork facts

An ordinary non-cover media fact retains its original statement, role label, qualifiers and Sources/correction
handoffs. Its media ID is resolved through the original `threads/document-media.ts` reader and displayed through
`NativeDocumentImage` and `DocumentImageInspector`. Nullable credit and placeholder stay nullable. The selected
header cover remains on the Cover family and is not repeated as another assertion's image. A canonical media ID
without an admitted image stays unavailable; other media values have an unsupported state with no guessed URL.
Omitted metadata cannot distinguish denial, absence or the producer's expired empty envelope. It never proves
that the subject has no artwork or that a source was uncited. Image credit belongs only to its delivered image;
statement references remain on the exact original statement through Facts and Sources.

Decision: each visit uses one explicitly selected artwork window, loaded on View/Show artwork; selecting another
fact replaces its summary and inspector instead of accumulating thumbnails or issuing automatic per-row reads.
This reversible presentation choice retains one image while using the existing batch operation with one ID.
Statement spoilers must first be revealed; suitability `blur` separately requires Show artwork without claiming
that the image is classified sensitive. Neither gate mounts an image or resolves metadata before reveal. `show`
uses the reader's deliberate setting. Hiding an image unmounts its inspector. A new Subject, Context, release,
reader/credential observation, source object or original statement retires its state, including A → B → A.
After a credential observation changes, artwork needs a replacement page source before another metadata read.
Ordinary dialog close restores its trigger; retirement with an open dialog focuses the current Subject group.
Failure offers a section-only retry and leaves the remaining facts readable. Media success supplies no correction
authority; the existing original-candidate/editor handoff remains independent.

### Artwork composition cost

The native page retains `MAX_PAGE_READS = 16`, `MAX_PAGE_COST = 128` and the original admitted decoded Subject
payload; artwork adds no Subject, history, citation or related-object reads and does not copy a candidate payload.
For original decoded bytes D, rendering is O(D) and the retained current assertion identity is at most D. The
artwork window is N = 1 (within `DOCUMENT_MEDIA_LIMIT = 32`), one metadata request per explicit selection or
failed-section retry, one summary and one inspector. No lookup or retained index depends on unrelated subjects,
media or obsolete statements. The native producer enumerates N exact `(route, media_id)` keys, at most 12N
variant rows, and at most 2N derivative verifications, preserving its existing bounded parent/source/final anchors.
The current producer returns one largest WebP, or AVIF fallback; the renderer uses only returned slots and the
existing site `/media/<id>/<format>-<width>` transport.

`ARTWORK_RESPONSE_BYTES` derives a 23,272-byte receiving ceiling from the closed `DocumentMediaPageSchema`:
three 1024-character credit strings at six bytes per JSON-escaped code unit, an 80-character licence, four bounded
obligations, twelve variant records, the nullable 44-character hash and a 2048-byte allowance for closed keys,
identities, punctuation and numeric tokens. Oversized wire envelopes are rejected before JSON decoding; injected
decoded envelopes are checked again without truncation. A supplied transport TimeoutError remains a timeout;
missing requested metadata remains unavailable. At 64/512/4096 unrelated objects/history this composition still
adds one request, at most that response ceiling, no citation bytes, and one retained image. Focused composition
tests exercise the real client/reader boundary; they do not claim native SQL growth or mounted native seed success.

## Gallery, system requirements and software releases

The current definition release determines where the Gallery, System requirements and Releases tabs are available.
The ordinary Subject route retains its canonical address and selected Context. A matching published presentation
view takes precedence over the built-in document. Each built-in view has its own bounded read plan.

Gallery combines uploaded images, independently named artwork and video works. Select the occurrence
by its statement. An artwork or video title opens its Subject even when no file is available. Show
the supplied caption, credit and purpose on this occurrence. Apply spoiler and suitability controls
before revealing the entry. Keep uploaded screenshots and their media credits on the attachment.

Playback requires a separately admitted source. A video can have a REZICS delivery, a file selected
on the device or an explicit external watch destination. A supported embedded player can resume near
its last position. A provider failure leaves the internal title and other available choices intact.

The game filmstrip keeps one ordered selection across the inline and expanded views. Readers can move between
screenshots and trailers without closing the viewer. The thumbnail rail scrolls horizontally and follows the
selected item. Only the current video mounts a player. Expansion and navigation controls sit outside the video.
The shared [media viewer](../packages/ui/README.md#gallery) also enlarges
[photos in a post](../apps/web/src/threads/README.md#document-image-inspection) within that post's own disclosure.

An exact Game release supplies its own minimum and recommended requirements for each named platform. Each statement
carries its component facts and citation together. The release view filters by platform. A Game or add-on work
shows the current twelve-row window of its disclosed release links, with platform filters wherever the current
release cards disclose those facts. The reader opens the exact release's System requirements tab and can continue
through the native relation cursor. See [Game system requirements](../apps/web/src/features/catalogue/game-requirements/README.md).

The Software application shows its own cited license and an explicit current release after About. The overview
checks the current selection against one exact visible release and its application association. The Releases tab
uses the same native twelve-row continuation as other Subject relation views. An exact upstream release shows its
version, application, publication date and its own cited license. Each license appears with the evidence for that
Subject. See [Software releases](../apps/web/src/features/catalogue/software-releases/README.md).

## Relations, characters and credits on pages

Open evidence immediately after the Subject identity, before the relation groups. Each reference retains its
parts and typed values. An unknown or unavailable value remains distinct from an absent citation. Close returns
to the same window. Switching groups clears the previous evidence selection. A property-only visit offers the
full relations destination and retains the admitted opener on continuation and restart.

The [graph interaction contract](../apps/web/src/features/pages/graph-browser/README.md#selection-and-return)
keeps a single selection across both presentations. As in the [October 31 cross-media comparison](research/subject-page-ia-current.md#comparative-product-evidence),
separate destinations let readers follow related works without mixing credits into the Subject header.

Decision: ordinary relation readers and Subject history share one exact node, property, direction and cursor selection on retry and return. Omitted native counts stay unknown. Franchise navigation stays with the existing franchise journey.

Relations are shown from the reader's side of the fact: on a sequel the original appears under "Prequel", using the
property's inverse label. Symmetric relations appear on both sides under the same label. A relation group shows its
count, and the full Relations view pages through each group.

Characters, credits and relations come from the subject's facts on every page; they never depend on a wiki Zone,
a Realm or any other site having been set up for the subject.

Characters and credits retain native order within each role. A credited name
that differs from the subject's display name is shown with the credit. Spoiler-level qualifiers hide the
character, role or relation behind a reveal control according to the reader's spoiler setting.

Relation reveal consent follows the statement occurrence, delivered content, page subject, selected Context and reader gates; indistinguishable duplicate occurrences use their occurrence order, while unchanged relations retain consent across rerenders and reordering.

Custom relation types from a selected Context appear in their own group under their own label, after the bundled
groups, and are labelled with the Context they come from.

Semantic must admit sourced work-specific Character identity and main-character linkage in an active Definition
before Web presents it. An appearance role is not that identity, and generic relation transport admits no new
vocabulary. The [core-page audit](research/page-needs-api-render-audit.md) supplies supporting source evidence,
without establishing native execution, rendered, accessibility or publication acceptance.

## Character appearances and relationships

The Character page composes adopted work appearances, Character-qualified performances and exact document previews. The visit retains at most two assertion windows of twenty rows each and 256 related-reference summaries, subject to tighter installed caps. The selected page and its evidence remain current; it does not drain cursors or hydrate each row separately.

Decision: Character public preview, credited-work continuation and credit inspection consume Semantic-owned page, read and navigation slots installed by `PageData` through `character-reading-binding.tsx`. The application public entry is `character-reading-application.tsx`; the TSX port vocabulary lives in `character-reading-port.tsx` because it owns the React slots provider. Those operations no longer value-import overview, data, cover-list or subject-connections. Disclosure, continuation, receipt and work-budget semantics stay on the existing native windows. Search pages import the application entry. Adapters copy only defined optional fields between CharacterPage and OverviewValue so `exactOptionalPropertyTypes` holds. Tests: `character-reading-ports.test.ts` plus the existing Character/credit visit suites.

Decision: the mounted Character profile presents two twelve-row association windows through the existing Connections
reader, window controller and whole-association spoiler renderer. Target and original-evidence returns enter the
selected Connections window, whose Previous and focus behavior remains authoritative. Context, Realm, locale,
caller or release replacement retires the local reading synchronously; retry reads current evidence without restoring
a retired payload. Work language is shown only when supplied as the work's released `schema:inLanguage` fact.

Decision: an appearance that still names a merged original Character keeps that exact assertion only when the supplied related.redirect identifies the surviving selected Character; without that redirect the qualified statement stays absent. Person and Character receiving routes follow `canonicalRedirect` from the load-subject public entry, including `accountHref`, preserving locale, view and query. An unfollowed 308 to a subject id is a subject survivor, not an account handle. Isolated Subject markup keeps DefaultReaderProvider so QueryClient exists without a RouterProvider. Full-view continuation repeats that selected stream on the native `pages.read` together with its node cursor. Focused tests pin those behaviours plus operator concealment, native stream windows and competing sourced facts; worker proof is Web, Client, Composition and Kernel typecheck. Native, served and browser acceptance remain deferred. Library entry conflict display uses captureEntryStateBasis; full state, revision and incarnation comparison is unchanged.

Appearances are inverse readings of admitted schema:character statements on works. Role, credited name, spoiler, part and appearance-specific quantities stay on that exact work statement; they do not become timeless Character biography or identity. Voice credit wdt:P725 keeps the Person or Organization performer as its main value. The released wdt:P453 value is the Character qualifier and slot key, not a second assertion. Forward Work cast and inverse Person credits retain distinct holders and evidence.

A source spoiler gates the whole association, including href, label, evidence and accessible name. Direct native Character reads may request includeDocuments=true; aggregate pages keep their dependent document plan. Content owns the shared public document schema and mapper, current HTTP disclosure and erasure. Only an exact document, Subject, candidate, digest and language binding with an available validated body is readable. Mismatched, erased or invalid bodies remain unreadable and never supply biography.

Character relationships remain separate from appearances and credits. The existing relation reader owns inverse behavior, examined-key cursors and same-Character degree/history bounds. Continuation resumes the selected node after its last examined key, including suppressed or ineligible keys. A changed reading or missing row offers the existing current restart; other groups keep their independent state.

The Character correction entry preserves its current Subject Context and optional Realm through read admission, then uses the existing Global-only editor rules in [catalogue editing](catalogue-editing.md#sources-correction-visit). A visible fact, validation, citation or historical revision does not grant correction authority or provenance.

Seed evidence requires reconciliation of the actual source key, current Subject and database record, followed by proposal, separate acceptance and adoption, and independent readback. Counts and walkthrough UUIDs are not portable publication evidence.

## Person cast credits

The Person page keeps inverse wdt:P725 voice credits and wdt:P161 acting credits separate from author, contributor and other work credits. A voice statement's main value is its Person or Organization performer; wdt:P453 is its Character qualifier. Each direction retains its exact holder, statement, release, qualifiers and current disclosure. An explicit language qualifier describes that performance. A work language alone cannot identify the language of an individual performance.

Decision: a credited-work Character/People query emits each selected language as its own `language` parameter in preference order. Subject destinations return through that executed URL and the installed route parser; a JSON array is not a language operand.

### Inspect and return to a Person credit

`creditVisit` admits only the Works view's native LINKS page and the exact released inverse direction. It supplies
current Definition labels for that window's original properties, qualifiers and reference parts; no creator alias or
forward cast admission is added. `CreditInspectionSession` and `CreditInspection` retain the exact holder, assertion,
revision, release and slot, shared value rendering, citations, revision metadata and native bounded correction editor.
Public inspect reads the page's current session cache and does not start another session fetch; a failed or in-flight
session read cannot dismiss the original credit window.
Inspect, close, original-work title and Sources wrap at phone width with 44px targets.
The readable inspection links the original work and Sources, keeps Character-qualified voices separate, and uses
released field labels rather than property identifiers. Partial dates keep the shared renderer's exact precision.
Missing field labels have an unavailable label; identifiers live only in explicit technical details. Unknown source
values, an empty disclosed citation list, refused correction and unavailable correction remain distinct.
Return metadata preserves the native caller's link decision for an unlabelled work; it never substitutes a new anchor.

The disclosed Person link in the original assertion lands at the biography. **Return to this credit** appears
beside **Credits across works** only for an admitted Works address for this Person, locale, Context and Realm with
a named window and a complete assertion locator. It preserves the address, including its cursor and any admitted
public return. The general credits link remains local. A fresh window must identify one disclosed assertion and
one surviving inspection control. Equal names, list order and work titles never select a credit.

Person credit return carries one bounded assertion locator and reopens only an exact current holder, property, assertion, revision, release, slot and Definition pin. Return rereads the public window. Whole-association concealment gates inspection, links, labels and evidence together. Public reading and return intent grant no mutation; current native advice and the existing exact editor own correction. Current selection, replacement, disclosure and keyboard entry stay pinned by `person-credit-visit`; no extra stories.

### Person credit visit Cost

This presentation starts zero additional reads and decodes zero additional network/document bytes. It shares one
already selected native LINKS window (planned limit L, at most 100; the normal Works page uses its supplied limit), its
original assertions and related summaries. Let B be that supplied JSON page's UTF-8 bytes, P its distinct property IDs,
Q its qualifier count, R its reference count and S its reference-part count. Retention is O(B + P labelled strings),
traversal O(L + Q + R + S); it never accumulates continuation pages. The native statement contract bounds each assertion
to 16 qualifiers and 16 references with 16 parts each, hence at most 273 Snaks per row. Labels reuse only the current
caller's finite Definition projection, not a catalogue scan. Original work/Character summaries are already supplied;
there is no per-row hydration or background authority probing. Unsupported document values add zero document bodies.

Each destination retains one address, no body, label, source snapshot, draft or authority. Its opaque cursor keeps the
existing 8192-character envelope, the local locator is at most 4096 characters, and the existing validated complete
return address is capped at 32768 ASCII URL characters/UTF-8 bytes.
Encoding that address once in a destination’s `via` costs at most 98304 ASCII bytes plus the destination path/query;
the existing parser permits only one nested hop. The credit handoff keeps its assertion locator and at most one
admitted public origin. An oversized or deeper chain drops the extra origin before the locator. Explicit return repeats the ordinary current-page
reader once; opening revision metadata adds one exact revision request, and correction uses one existing exact slot-page
read. Sources and destination pages retain their own current reader costs. No engine query, native index, polling or
new growth-sensitive producer is introduced.

## Work cast comparison

An admitted forward `wdt:P725` or `wdt:P161` page groups the current returned credit window by the disclosed `wdt:P453` Character
qualifier on each exact original statement. Each performance keeps that statement identity, the Person target, the
Character target, and independent role and credited-as qualifiers. Multiple Character values on one assertion remain
separate pairings; duplicate names do not merge assertions. Appearance membership never supplies a voice credit.
Unlabelled or undisclosed Character targets stay unpaired and non-clickable. Regular staff credits and appearances keep
their existing groups. The Character grouping and original credit order are both local presentations of the same native
window; the scope label names that window, and the native continuation remains unchanged.

Decision: inspect the exact forward cast holder/property/statement through the existing ValueExplanation entry; open disclosed Character and Person targets in the same tab and locale with a validated Context/node/presentation/focus return carrying up to 16 opaque cursor addresses (16 KiB URL-encoded history cap), never old page data; each return or Previous route re-reads its selected current page, and a row that no longer qualifies reports the changed window and offers the current restart. An unlabelled or concealed target has no link.

### Work cast Cost

The adapter reads only the selected native relation response. A relation page is capped at 100 original rows and one
current page is retained by the mounted relation stream. Native statements admit at most 16 qualifiers, so a page can
produce at most `100 × 16 = 1,600` Character-pair references (or fewer when qualifiers repeat the same Character).
Each pair retains the original row identity and references its already returned summaries; the page contains at most
256 related-summary inputs. Grouping is linear in returned rows and qualifier values. A rendered pair can repeat at most
15 non-Character qualifier notes beside its Person, for a structural maximum of `1,600 × 15 = 24,000` note rows.

Those values are the native response values: qualifier strings stay subject to the current Definitions limits, and the
UTF-8 byte charge is the exact existing relation body, with no cast fetch or second response serialization. A summary is
the existing disclosed `SubjectSummary`; its cover is null or the current cover summary, with at most 12 variants and
the native imported rights-text limits (8 KiB for cover-credit metadata). No missing summary is repaired from a cover
or identifier. The Web adapter test charges typed calls, retained rows, and UTF-8 body bytes at 64, 512, and 4,096
unrelated Subjects and historical assertions; those scales do not change this loaded window. This is not native SQL
growth evidence; the directed-credit native growth acceptance remains separate.

For one complete visit, the mounted controller retains only the selected current page (at most 100 original rows, 256 related summaries and 1,600 pair references) plus at most 16 cursor strings; encoded cursor history is capped at 16 KiB, and the full validated return remains under the existing 32 KiB address bound. Target return and Previous each resolve one selected page from the current native reader; More requests only its one next cursor. Original inspection reads the exact holder/property/statement through the existing value reader, and Sources uses its current selected statement; no prior authorized payload is retained in navigation.

## Scores on pages

Edit the standard work rating with five stars. A quarter-star is half a point on the visible 0–10
scale. Hover or drag to preview. Release to choose a draft, then save it with the selected audience.
Arrow keys move one quarter-star at a time. Select the number to type a score. Enter or leaving the
field accepts the nearest half point in range, rounding ties up. Escape or invalid input restores the
previous draft. Only Clear removes the answer. Zero is a valid vote. Custom questions retain their own scales.

Decision: an uncertain personal score or clear retains one immutable original question/Subject/units/key envelope,
sender, credential and owning mounted reader lease. Explicit replay uses that command even after question or answer
observations change; a new choice creates a new intent. Reloading the current answer preserves the unresolved request
and useful private draft, labels the reading separately and never confirms the command. Reader retirement releases
private intent and callbacks, including account/credential replacement and A-to-B-to-A. Each explicit action sends
one original command with only its existing exact readback, or one current-answer read; there is no polling,
persistence, per-row hydration or shared private intent cache.

The compact headline uses the standard question's eligible Global figure. Show the public 0–10 value to two decimal places. The accessible name includes the
maximum. A numeric score without stars needs a visible scale. Display the rating count and any exact
review total independently. The initial Overview and Reviews reads request the bounded
[review count](../services/kernel/src/content/README.md). An incomplete count supplies no total.
Keep the published average and distribution together. On phones use one row of ten bars beside the
standard score when they fit. The ticks mark upper bounds. The first covers 0–1 and the ninth covers
8.5–9. Keep the exact range and vote count in the accessible label and show the selected range in Reviews.
A bar finds reviews that cite a score in that range. Its height counts votes, including votes without
a review. At wider sizes print the intervals, counts and shares. Custom questions keep their original scale.

Compare Global with named Realm members side by side for the standard Work question. Show each score,
scale and vote count together. Keep other questions separate with their own wording and native scale.
A Realm visit selects its own admitted standard result when present. Global stays labeled Global,
including after fallback. Keep provenance and additional population choices in the expanded details.
The rating covers eligible current members, wherever they post. Reviews in that Realm follow the
publication place, including admitted visitors' posts. Either can exist alone.

From a comparison, open the same work's Reviews with `reviewPlace=<Realm UUID>`. This choice
starts a fresh Content window without selecting an editorial Context. Preserve the place through
search, ordering, continuation and return from writing. Show the actual publication destination by
the writing action. Offer Global reviews of that same work even if the placed read fails. Never
substitute Global rows or writing advice for a refused Realm read. See [ratings](../services/kernel/src/rating/README.md#display).

### Independent reading and population comparison

Decision: all remaining rating, reaction-count and personal reads carry their exact Query signal outside serialized input through BFF preparation to native GETs; Query observers own shared transport, while the existing admission registries retain reader and write fences. Population cache mutation events alone replace admission: observer-result notifications preceding success preserve the accepted directory, including terminal empty pages. Public count Retry is localized, manual and independent of private recovery; focused retry settles on its surviving action or current counts group, and reader movement or replacement retires focus intent.

The [first-scope audit](research/first-scope-remaining-backlog.md) is adopted for this Subject journey. The old
all-siblings-or-null read and first-three-memberships comparison are superseded. Question, published public figure,
Global aggregate/distribution and imported source statistics have independently settled serializable outcomes and
separate public query keys. Each failed source has its own explicit retry, which reads that source once and keeps
successful siblings and the personal vote draft intact. A focused Retry that is removed for idle or
ready returns keyboard focus to that source's named group when the Subject, selected population,
locale and source incarnation are still current and the reader has not moved focus. An absent, failed, unavailable or terminal source is never
a successful zero. Genuine zero, privacy suppression and native updating/as-of observations remain distinct.
Imported scales, dates, source names, licence and attribution come from their own source DTO; they are not Realm
populations or community votes. Public head and JSON-LD consume only the eligible anonymous published figure.
A healthy Global distribution can remain readable when that figure's request fails; it still requires the real
question scale, threshold, supplied mean/buckets and a non-updating aggregate. When a headline is supplied, its
eligibility and matching count continue to constrain the distribution. No buckets are inferred from a mean.

A reader opens the installed `GET /v1/subjects/:id/ratings/populations` directory for the exact Subject
and question. One native page examines at most twenty candidates. It may be sparse or empty while carrying `next`;
the consumer preserves that cursor opaquely and offers explicit Next, Start again and Retry, with no automatic
refill, text search, membership enumeration or history accumulation. Global is explicit and read separately.
A pending or failed transport read, including an explicit first-page restart, keeps the currently disclosed directory
window; a current refusal removes it. Repeated/cyclic cursors or 64 successful reads (including the first, excluding
failed retries) require an explicit fresh traversal. Directory moves and restarts preserve ordered comparisons and
their independent disclosure and source-local retry.
The reader can select up to twenty Realm populations across pages. The selected aggregate request carries the exact
complete selection in one call; it never silently truncates it or includes Global beyond the native twenty limit.
Removing a selection retires its held response and callbacks. Page transitions and removal place keyboard focus at
the next useful field or legend; native labelled checkboxes, shared fields and wrapping actions support phone use.
Directory and comparison queries carry cancellation through the BFF Request to native reads. Each comparison's
aggregate and bounded Realm label reads share one signal; retirement prevents later stages and aborts started
siblings best effort. Superseding a comparison preserves the observed directory window and public sources.
Cancellation is not a cached failure or automatic retry; deliberate retry reads only the current selection.
Response and visit fences still apply when native transport ignores abort; vote writes retain uncertain settlement.

Private directory and selection readers live only in `subject-rating-populations.ts`, its actions and its view.
Each BFF read prepares the actual Request once, derives actual reader provenance from its credential/subject and
returns a serializable envelope. Expected reader only compares the result; it supplies neither authentication nor
a browser authority stamp. Current Realm identity/labels come from generated `client.realms({realmId})` reads,
bounded to the current page or selected items. A masked aggregate zero alone never establishes readability.
Refused Realm names/counts disappear from comparison and current choices, including after clearing; only a fresh
matching private response can restore them. Signed-out readers use a fresh anonymous envelope, as the native picker permits; signing out retires the prior
private visit before that read. Healthy same-subject signed-in observations with null CSRF may read.
The original non-null-token native vote command, bodies, rollback and finally ownership remain unchanged.

Browser keys separate actual readers and visits. The cache listener subscribes before async work. Observed session
Query replacement/removal, every committed session success (including equal data), sign-out, Subject/question,
QueryClient, transport and visit replacement and unmount retire old work monotonically. Selection/page versions
prevent ABA restoration; source successes replace callback ownership before React commit, and explicit source
replacement/removal requires a fresh private response. Useful ordinary fetch, invalidation, observer and non-success
notifications preserve current work. Ownership is checked before reads, completion/publication, dispatch, focus and
retry; late responses or queued callbacks cannot revive the old visit. Private payloads/provenance never enter
public aggregate caches, loader head operands or JSON-LD.

Cost: four independent anonymous source reads, one per requested source; targeted retry touches one. A private page
uses one native directory call and at most twenty exact Realm reads. A selected batch uses at most twenty aggregate
operands and twenty exact Realm reads concurrently, with no per-render requests or hidden page loop. Global has its
own call. Mounted metadata retains only current/selected keys; unrelated members, votes or imported history do not
increase the request count. Native examined-work and physical cost remain the producer's verification obligation.

### Population reader ownership and evidence

Population admission keeps its per-client `browserObservation` and incarnation-bound visit lease, and captures the
public session owner's monotonic active-QueryClient revision. Server rendering stays unknown until hydration.
Replacing that owner retires the previous comparison even when the same reader later returns. Source-isolated
caches, actual-reader comparison, fresh anonymous/null-CSRF admission, route/Context/view binding and bounded
current Realm labels remain part of the real generated-client BFF boundary.

Content retains questions, privacy/math, aggregates and native vote authority; Accounts/Auth retain session and
Realm disclosure authority; Search retains public composition, canonical frame and its shared-file regions.
Reaction and personal-vote consumers keep their existing contracts. Public figure/head receive no private credential,
population payload or provenance. Subject assessment, provider SourceStatistics and enjoyment remain independent.
This consumer installs no Sales, Home, provider-review, redirected-population maintenance, Library retained-preparation
or whole-selection bulk capability; those depend on their own producer, confirmation ABI and inclusive cost.

Eight-locale copy and full-page phone390/desktop1280 stories cover selection, removal, sparse continuation and source
failure. The first-scope source handoff recorded connected assertions for native wire operands/refusal, independent
recovery/public head, selection bounds, delayed work, equal-success and ABA replacement, QueryClient/visit/unmount
and ordinary notifications as authored **UNRUN**. Source presence and local typing do not establish whole-feature
acceptance; native, browser, growth, physical and integration verification remain separate obligations.

## Classification assessment on pages

Decision: the installed work-tag reader pages twelve disclosed assertions at a time and returns to the exact
property and statement through its Concept link, including later windows. A changed reading consumes the old focus
intent; missing or newly concealed selections focus the section. Unknown spoiler evidence contributes no row, count
or unavailable-status hint. Source weights retain exact decimal range comparisons and their original citation groups.

A person assesses one currently disclosed canonical Global classification association from the ordinary Subject page.
This is never classification proposal, fact acceptance or native enjoyment rating. Semantic classification editors and
the current-reading owner stay authoritative. Realm-local associations are named unavailable until native disclosure
admits them. Display labels, redirected subjects and a concept alone cannot identify a ballot.

Association identity binds subject, candidate (`associationId`), released property, concept target, Global context,
qualifier key (including spoiler) and optional release/revision supplied by native admission. Inspecting meaning reuses
the existing value-explanation and Changes destinations. Matching property and concept labels carry a short
association reference through selection. Association and provenance gives the exact reference, property,
and supplied release and revision. The private assessment keeps its original operands when a linked summary moves.

Installed typed methods, bound after the native ballots and SourceStatistics producers landed:

- `PUT /v1/subjects/{id}/classification-associations/{associationId}/assessment` (`classification_ballot:set`) with
  `{ assessment: "support" | "oppose", falsePositive: boolean }`. Response `{ associationId, revision, delivery }` where
  `delivery` is `enqueued` or `unchanged`. Acknowledgement does not establish committed own state or a new aggregate.
- `DELETE` on the same path withdraws the whole ballot (`204`).
- `GET` on the same path (`classification_ballot:read-own`) returns only the authenticated person's slot:
  `{ associationId, hasBallot, assessment, falsePositive, revision, pending }`. Own `pending` compares that person's slot
  revision with their retained contribution.
- `GET /v1/subjects/{id}/classification-associations/{associationId}/aggregate`
  (`classification_ballot:read-aggregate`). Below five eligible ballots the aggregate is `{ associationId, state:
  "suppressed", pending: "unknown" }` with no count, denominator, fraction, flag count, progress or ordering hint.
  Missing numbers are not zero. At five or more, `state: "published"` includes support and oppose counts, an independent
  false-positive count, `supportFraction = supportCount / (supportCount + opposeCount)`, `asOf`, `generation` and
  `pending: "unknown"`. Public pending is unknown, never a current published aggregate. The native suppression threshold
  stays five; Web invents no confidence, weighting or threshold adaptation.
- `GET /v1/subjects/{id}/source-statistics` remains the independent provider array, now bounded to at most VNDB and
  Bangumi. Each row keeps provider, alias, record, scale, mean/count, asOf, licence and attribution. Additive optional
  `observation={kind:"unversioned",digest}` is provenance, not a version promise. Bangumi uses canonical numeric IDs and
  a 0–10 scale. A valid zero mean differs from a missing or cleared figure. An absent provider is not a zero count.
  Providers are never averaged, normalized into native enjoyment units, turned into classification votes or treated as
  per-person ballots. A concealed VNDB row cannot remove an independently disclosed Bangumi row. Record links use the
  admitted Subject Sources route, never an arbitrary URL.

The generated KernelClient nested types do not yet export `classification-associations`; Web binds the installed HTTP
paths through the same seam used for own reactions, and names the producer unavailable when the handle is missing. Native
authorization alone admits controls. Ballots never enter `rating.vote`, the public headline, JSON-LD, ranking or native
rating counts.

Own states: preparing, signed-out, absent, acknowledged, actor-local pending, denied, concealed, unavailable, conflict
and stale. Subject, association, viewer or session replacement retires public/private rows, callbacks and effects.
Concealment never leaves a stale own ballot or public aggregate visible. An uncertain write keeps the original sender,
credentials, idempotency key and operands; explicit retry replays that command. A new edit is deliberate only after
native outcome is reconciled.

Decision: native classification aggregates have no delivered `updating` state; public `pending` stays `"unknown"` as
installed, and write-pending is actor-local only. Decision: source statistics retain the existing independent array
bounded to VNDB and Bangumi, with optional unversioned observation provenance.

Cost: for one selected disclosed association the fixed installed components C are current-reading, own-ballot, native
aggregate and source-statistics. The provider array has at most two independent rows. Web projection/retention is
O(one bounded association response + one own ballot + one aggregate + two bounded source rows); calls are at most C,
independent of eligible voters N or provider observation history H. A deliberate set/delete uses one addressed native
command plus a fixed reconciliation sequence. Acknowledgements do not authorize unbounded aggregate polling. Growth
acceptance is `apps/web/tests/subject-classification-assessment.test.tsx` at 20, 200 and 2,000 eligible historical
ballots with the selected association and two provider rows held fixed. Unknown native scan bounds remain unknown.
No engine adapter is added; existing native engines stay producer-owned.

Mounted source-classification transport extends this existing assessment/provenance owner independently of native
ballots, provider SourceStatistics and enjoyment. Internal factories alone establish no usable transport. Readiness
requires delivered generated types and reached native outcomes, followed by inspection of the existing interface;
the source handoff creates no additional frontend owner. The [core-page audit](research/page-needs-api-render-audit.md)
is supporting source evidence and does not establish that acceptance.

## Provider source observation inspection

The provider record link in Subject ratings and the selected Global classification assessment opens the same Subject
Sources route with the admitted provider and the exact `observation.digest` supplied by the current public source row.
Rows without that optional digest keep the existing generic Sources destination; the Web consumer never invents or
accepts a guessed digest from an input field. The route retains its current Realm context and uses the canonical
Subject identity. The URL carries only the provider and digest. The mounted reader retains the
alias, record, payload and signed history cursor. Keep the provider’s record code intact on the link. A digest
shown beside a report copies the entire value. The imported score’s source details show the complete digest.

Sources search validation preserves the URL's `provider` key through repeated router validation; conversion to the
reader's `source` operand happens only when mounting the observation panel.

Decision: provider observation inspection keeps the existing `source_statistic:write` admission; a displayed record
link grants no read or write permission.

Decision: returning from the observation panel preserves the current Realm query and targets the Subject Sources
heading for keyboard focus.

The reader presents the current head beside the exact selected retained observation. Empty head, clear tombstone,
published payload and unavailable payload remain distinct. Provider date and committed native order have separate
labels; native order is local commit order, not provider chronology. The content digest is labelled unversioned, not a
provider revision. Positive payloads show provider, alias, record, as-of date, original scale/mean/count, licence,
attribution and any supplied figures without filling missing bins or deriving a rank denominator. Public statistics,
classification ballots and native enjoyment remain independent.

History is an explicit one-page action. An empty page with a cursor is continuing, including a page whose candidate
was concealed; it does not refill locally or claim exhaustion. A page with no cursor is exhausted. Selecting a row
retains one selected observation beside the page's current head. Continuing replaces the page and retains that
selection. Exact or current concealment stays indistinguishable from missing, and failures show no provider identifiers.
A `409` retains the original request and cursor for explicit retry. Protected responses use private no-store delivery and stay in the
mounted reader. Subject, provider/digest, route, locale, viewer or CSRF-session replacement retires the reader, and a
late response cannot restore its contents.

The native `GET /v1/subjects/{id}/source-statistics/{source}/observations` is mounted and protected by the existing
importer action. Its response contract supplies the current head, exact selection, one history row, payload version,
legacy marker and unversioned digest meaning. Native history is ordered by committed `nativeOrder`; provider `asOf`
is not that order. The current `@rezics/client` generated declaration does not yet expose this mounted GET. Web keeps
the named unavailable seam `KernelClient GET /v1/subjects/:id/source-statistics/:source/observations`; it does not
hand-build a request or cast the generated client. Thus the current production route opens with an unavailable state
until generated delivery is installed. The component caller, response admission and illustrative stories are not
generated delivery, native authorization proof or the frozen acceptance.

Cost:

- **Touches:** One exact selected read returns the current head and selection. One explicit history action reads the
  current head and at most one native row. Every continuation is one further explicit request with the same opaque
  cursor on retry. No row hydration or importer recovery command is added.
- **Bound:** One mounted reader retains one head, one selected payload and one history page of at most one row. The
  Web admission matches the native limits: each payload at 32,768 bytes, the response at 68,000 bytes, the cursor at 512 characters and
  figures at ten bins. The current public provider array remains at most two rows.
- **Growth:** Projection and display are O(rows + admitted bytes), with rows at most one per history page. There is no
  accumulated history, local refill or per-row request. `apps/web/tests/subject-source-observation.test.tsx` pins
  ten-bin payloads, the native one-row page, withheld continuation, retained selection, exact 404, retry inputs and
  retired late results. Stories pass native-shaped examples through admission and the existing Sources page; generated
  transport, native acceptance and browser geometry remain pending.

## Subject Discussion and Questions

Offer Questions alongside the open Discussion preview on the general Subject overview and as a link at the
mixed feed. It filters that feed at `/questions`. Keep it out of the overview bar and the view directory.
The mixed feed links to Questions and Quotations. On Questions, link directly to Discussion beside the work
identity and place the admitted Ask action by the heading. Each page names the task once, without an active
filter linking back to itself. Offer newest first (default) and oldest first beside the heading. Order the
entire feed by first publication. Switching order restarts only the feed and keeps the Realm directory and
publication place. Keep the ordered window in continuation, publication and question returns.
The [reply search](../apps/web/src/threads/README.md#search-replies-across-discussions) following the
current list uses that same window. A question result carries the original question anchor. Quotations
stay out of the search.
A rating question defines a score, and Realm question management configures rating questions. Neither belongs
in reader Q&A. The overview link adds no feed read and carries no question count.

On wide screens show related Realms beside Discussion. On phones put the feed first and link to the directory
below it. Each list keeps its own continuation. The Questions page shows only the filtered list. Choosing Ask
in a related Realm selects the publication place without restricting the list or granting permission to post.
Switching back to Global keeps the question cursor. Use current publication advice for the composer.

From a Global or Realm discussion list, a reader can ask about a Subject directly or browse its existing
questions first. Both routes preserve the original list filters and page for the return after composing.
A visitor who cannot post can still return from Questions. Only a discussion list in the same locale and
publication place qualifies. Changing the place drops that return. The list address stays in navigation
and never changes the Subject feed query or grants posting access.

An adopted Realm can appear in the directory. Subject editors can mark one associated Realm as official and
opt in dedicated Realms as additional feed sources. Within the feed, opening discussions, reviews, questions and
direct quotations link to their existing details. A Realm with multiple subjects contributes directly
referenced content through the ordinary Subject index. Questions lists classified openings for the same
Subject. A reader can ask from that Subject with the selected publication place and return to Questions
after posting. Opening a question preserves its Subject, publication choice and cursor. The Thread return
focuses that question’s primary link in the current window, or the Questions region if the row is gone.
A discussion preview links its heading to the full list. A sparse page with a continuation still offers
a way forward. Keep the opening licence with the author and date. For discussion, question and review
cards, the reply count opens the readable conversation at Replies, including for guests. The mixed feed
retains both cursors, order and place in this return. The thread must reference that Subject and match the
requested row. Restore focus to the same reply link if still present, otherwise to the feed. Browser Back
uses the original history entry and reader. A later choice of focus wins.

The [Thread reader](../apps/web/src/threads/README.md#accepted-answers) owns the gated answer preview and
announces selection after confirming the exact reply revision.

Quotations uses current direct work and speaker relations on the general Subject page. A selected Context
can still expose quotations through its declared relations. Source references, speaker and credited creator
remain independently disclosed on the quotation reader.

[Content feed contract](../services/kernel/src/content/README.md#subject-community-feed) ·
[Quotation candidate contract](../services/kernel/src/semantic/README.md#subject-community-quotation-candidates)

## Realm context

The same subject page is reachable from the general site and from a Realm or Zone. The facts come from the
selected Context, inheriting Global except where that Context accepts, replaces or suppresses a value. Current
Context selection and population labeling use the native contract below. Realm ratings, reviews, discussion and
lists require their own population bindings before a page can consume them; a label alone does not establish those
producers. Existing Global output must never be relabeled as Realm output.

### Native page request and response freeze

`POST /v1/pages:read` accepts `{target:{subject:<id>,realm?:<RealmUUID>,view?:<existingView>},languages?}`.
Exactly one existing target family is required. Account and route targets reject `realm`. UUIDs, body types,
languages, views and unknown fields follow the existing API validation rules. Neither a raw Context id nor a Context
override is accepted. Realm choice belongs to this request, never to the persisted presentation profile. Existing
requests without Realm retain their response shape and behavior. Agents retain their canonical Global redirect or
Global subject read; selecting a Realm never creates an agent Realm page.

A successful subject response to a Realm request adds optional subject-page metadata:

```ts
context: {
  id: selectedContextUUID,
  population: { kind: 'global' } | { kind: 'realm', id: realmUUID, title: actualRealmViewTitle }
}
```

The actual subject read's `subject.context` equals `context.id`. A Realm population uses the title returned by the
current native Realm view. A fallback has exactly `{id:GlobalContextUUID,population:{kind:'global'}}`; it contains no
Realm id, title, label, reason or guessed publication status. This labels the current facts, not a Realm score,
review or thread producer. The product can offer a Global switch without disclosing why Realm publication was
unavailable.

### Current authority and dispatch

Use `community/publication.ts`'s `readPagePublication` for both opening and closing selection.
First obtain an authorized Realm anchor through the ordinary Realm eligibility and protected-ban
check. An unknown, denied or unconfigured Realm conceals the page with 404 before any publication
lookup. A protected ban takes precedence over an independent grant. A Realm with a null
`contextId` can still discuss a Subject.

Read the publication for the exact Realm and Subject. An occupied slot requires current Realm and
Subject authority in its snapshot. After releasing that snapshot, recheck Realm visibility, bans,
the Context, lifecycle version, revision and publication binding. Use the title from this last
authorized Realm read. An empty slot needs this final check too. Only a verified empty slot on a
configured readable Realm can select Global. The ordinary nullable publication lookup cannot
distinguish that case from lost authority. Authorize Global independently and keep all Realm
metadata out of the fallback.

A publication pointer and a Realm grant do not authorize the Context. Use `readContext`,
`publicContextEligibility` and native Context lifecycle authority. Current Subject deletion, hiding,
candidate moderation and Context deletion remain effective. Apply the selected Context's existing
inherit, replace and suppress semantics.

Repeat selection and Context authority after the Subject and links reads. Compare the exact Realm,
Subject, Context, Realm revision, lifecycle version and publication identity across both observations.
Removal followed by restoration can leave the revision unchanged. Keep this evidence internal.
Discard all page data on a change. A denial conceals the whole page with standard 404 and no private
reason, even if the publication disappeared. On a conflicting binding use typed 503 with Retry-After.
After a withdrawal or rejection a fresh eligible visit can select Global. Preserve native deadline
and unavailability failures. Charge the final checks to the same request budget and include them
at every geometric scale.

Internal subject and links descriptors carry only the server-resolved current Context. That Context participates
in actual probe reuse, descriptor deduplication, dispatched requests and session binding. Subject and links must
use the same selection. Keep the caller's bearer, Actor, Auth, Access and session throughout. No anonymous
substitution, special permission header, second client request or profile/cache permission is allowed. Keep the
existing 16 distinct reads, 128 read-cost slots, concurrency and request deadline bounds; charge actual Realm,
publication and Context points as well as subject and links work within those bounds.

Use the delivered sticky `withPublicStatementReader` export from `semantic/statement-disclosure.ts` for the whole
aggregate. `presentation/reads.ts` applies it to actual probe and planned dispatch through `readPage`. Its sole purpose is to exclude publisher-private candidates and related ids from public page output.
It does not resolve Realm or publication, grant Context access or make protected Realm metadata globally public.
Standalone permitted private hydration retains the same current caller and its existing behavior. The frozen
[aggregate authority suite](../services/kernel/test/presentation/aggregate-authority-user-cases.test.ts) remains
unchanged.

### Native acceptance and remaining bindings

The [native Realm page cases](../services/kernel/test/presentation/realm-context-user-cases.md) use the existing
Semantic driver and its real composed kernel, Auth and Access. They freeze public subjects, distinct Context A/B
facts, actual protected readable Realms and publication, Global fallback without Realm disclosure, current bans,
lifecycle, candidate audience, subject/links/session consistency, validation, agent canonical behavior and the
Context A-to-B race. Four additional during-read schedules cover an early protected ban, late publication
withdrawal and rejection separately, and a late protected ban. Late barriers hold the actual links completion only
after both selected subject and links responses succeeded; they never hold the subject probe waiting for links.
Mutations use native writes outside page observation, with unchanged Realm Context/head controls for late schedules.
All authorization delegates real Access with the same opaque native time, actor, evidence and session. A suspended account uses its genuine pre-suspension bearer: 401 `invalid_credentials` with
`Bearer error="invalid_token"`, never a manufactured bearer.

| Surface                                        | Binding status                                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Subject facts, links and current Context label | Request/response and native acceptance frozen here; production Realm wire still required                               |
| Native Context deletion lifecycle              | NOT YET FROZEN: existing lifecycle acceptance requires DELETE, but the composed Context routes expose only create/read |
| Sticky public statement audience               | Delivered `statement-disclosure.ts` export; `presentation/reads.ts` wraps actual probe and planned dispatch            |
| Realm rating figures                           | Rating question and population reads with a separate authorized Realm label                              |
| Realm reviews                                  | Content subject threads by place with current entry advice, independent of editorial adoption                                                |
| Realm discussion                               | NOT YET FROZEN: require Content's actual Context/population thread export                                              |
| Realm lists                                    | NOT YET FROZEN: require Library's explicit population binding                                                          |
| Global review/thread previews                  | Independent Content/Search acceptance; no duplicate fixture in this freeze                                             |

This specification adds no page, compiler, schema, client, Realm, Context, Source or figure implementation and no
resolver export. It establishes no Source safety or identity acknowledgment, deployment default or main-branch
completion. Manager acceptance requires full native check output and Root, Search and Community review of this
owner contract and its evidence.

## Qualified relation streams

Credits and characters render each current native statement in source order with its own credited name, detailed role and
character qualifiers. Item names and canonical links come from the response's disclosed related summaries. Missing
qualifier fills stay absent. Spoiler markings use the current stored qualifier and reader setting; the entire row,
including title, metadata and links, remains behind the accessible reveal control until explicitly opened.

`OutgoingRelations` selects the existing native forward stream for one property. Each group previews at most 12
rows. In a full view each group owns its cursor, loading, retry and restart state. More resolves the current
template and selected Context again and dispatches only that group's relation read. Other relation groups are
returned as unrequested (204), retaining their existing client state. A continued document opened directly offers
those groups a fresh-start link. No first-page slice or cross-group cursor represents a complete graph or total.
The existing 16-read, 128-slot and native request bounds still apply.

## Mounted cross-media visits

Home mounts the native `/` page's four existing TypeLists alongside the existing Home feed. Books, Anime,
Visual novels and Recipes retain Search's admission, ordering, 12-hit preview and explicit list continuation.
The anime and visual-novel Realm pages retain their delivered native Space page and independently authorized
publication shelf. Native publication membership, not a Realm title or a source record, admits a work to that shelf. Neither
page reads an Imports manifest, invents a featured seed card, or performs a per-hit detail fetch. The authentic
Imports cross-media producer supplies selected identities and statements; a proposed statement is not a public
relation. Its `gaps[].fields`, `gaps[].record` and `unresolved[].{holder,target,property}` remain producer-owned.

Decision: the selected Home Type summary retains the released description's resolved language separately from the
selected label and page locale; removing the chip keeps its exact Type selection.

The mounted Subject overview adds **Connections across works** under the native page composition. It admits its
forward and incoming stream choices from the current definitions release's effective type properties, targets,
inverse labels and relation groups. Work relations include cross-media counterparts, adaptations, sequels and
side stories when admitted. Characters expose incoming appearances and independently filtered character-qualified
voice credits; people expose incoming staff and cast credits. These are the generated native `relations` and
`links` methods, with the original holder, property, selected Context, native cursor and qualifier filter. The
reader never joins another subject's biography into an appearance or treats a qualified character as the voice
actor. Existing character and generic catalogue editors retain all command, admission and immutable retry custody.

Decision: a Work overview's connections keep a released relation target's own kind when it is a person (staff, cast or
performer), an organization (publisher) or an episode, beside the Work's original statement and its citation. Only
works open a Work reader: a person, organization or episode never enters Work mode from such a target.

Each of Relations, Characters and Credits owns one selected property/direction and one current page of at most
12 rows. Changing that selection or choosing Next removes its prior page before requesting the replacement; Previous
refetches the retained cursor under the current admitted reader instead of restoring rows. Each group and selected
stream retains at most eight cursor addresses, not page responses. When earlier pages have rolled off, the oldest
retained address names that boundary and offers a restart from the first page. Stream changes begin at that stream's
first page, and sibling sections remain independent. Native counts may include concealed endpoints. Empty pages with a
native continuation still offer Next; hidden summaries never acquire a guessed title or a raw-ID link. The existing
qualified-credit projection supplies credited names, role, character and part notes from each assertion's
own disclosed related summaries. Spoiler consent remains per assertion occurrence and content. Nothing in a
character's voice-credit result authorizes its appearance endpoint, or conversely.

Decision: Connections keeps at most eight cursor addresses per group and stream; exact assertion returns carry only
validated addresses that fit the 28 KiB fragment cap, with an explicit restart at any omitted-history boundary.

The supplemental authenticated Web loader re-resolves the actual page representation before and after the selected
native reads. It checks the caller's expected Context and current release. A replacement or refused reading retires
all old rows, pending deliveries and cursors; retry starts a fresh visit. Session state, account, CSRF-session token,
page, Realm, Context, locale or reader-gate replacement retires the mounted private window synchronously. Responses
are private/no-store and remain outside public hydration, shared QueryClient caches and metadata. Reads reuse the
installed session authorization helper; writes and unknown-command retry credentials remain with the existing
editors. Loading, sparse-empty, denied, stale and unavailable states retain explicit recovery. Selection, More,
recovery and reveal controls wrap at phone widths, keep a 44px target and return keyboard focus to the section status
when an exhausted action disappears.

Decision: cross-media navigation keeps one immediate canonical public opener; a relation return can restore one validated stream/cursor and exact disclosure fingerprint, while changed readings require an explicit current restart. Native graphs without a Realm Context selector remain unavailable in Realms.

Work links use the current native slot selection; legacy unselected Subject projections apply preferred-then-normal
best rank before the compact cap of 20. An admitted native page window takes precedence over the Subject preview,
including inverse assertions. Only released work classifications already used by the native reader become work
links. Provider identifiers and title matches never supply a relationship. Each work assertion remains separate,
with its original holder, direction, property, qualifiers and disclosed reference parts. The ordinary card and value
renderers supply the reading; work relations do not open the qualified-credit inspector. Empty references mean
that no citations are disclosed by this reading. Facts and Sources remain public destinations even when exact
review metadata is unavailable to an anonymous reader.

Decision: the bounded Connections fragment carries one stream, optional native cursor, SHA-256 reading locator
and optional original holder/statement focus; it carries no row, reveal choice, credential or nested opener. A
stream-only fragment is a handoff to a fresh current window. Restored windows are read again through current
native authority; the locator only compares the exact page, release and delivered section representation. A mismatch
leaves other sections readable and offers an explicit restart of the selected stream. Retry preserves the failed
stream and cursor. A newly selected stream or replaced visit retires its prior explanation and spoiler choices.
The original `CONNECTION_LIMIT = 12`, `CONNECTION_BYTES = 1_048_576`, three selected-stream ceiling and explicit
limit-25 depth-1/2 graph remain unchanged. Fingerprinting and explanation consume only the page aggregate and
returned native window; no history, catalogue index or per-card request is added.

The Character visit is a presentation of the current Relations section, not a second reader. A full initial adapter
read uses two current page aggregates, the active/release pair and up to three selected streams: `4 + g`, at most
seven HTTP calls. It returns at most three sections of 12 rows each (36 retained rows). One selected-stream
replacement, including More or explicit Retry, uses five calls and replaces that section's current page rather than
folding history; Character presentation adds no rows or calls. A successful section charges the exact UTF-8 byte
length of `JSON.stringify(body)` through `TextEncoder`, rejecting any body over 1 MiB; three section bodies therefore
retain at most three separately charged MiB windows. Each returned statement allows one main Snak, 16 qualifiers and
16 references of up to 16 parts (273 Snaks maximum). The released relation DTO carries one target/holder summary per
row and its `related` summaries use the shared summary reader's maximum 256 distinct input IDs per response. The
charge is computed from the actual DTO, including labels, covers, qualifiers and references; no assumed label byte
limit replaces that measurement. This is consumer request/retained-response evidence only: native relation scan rows
and SQL work keep their original producer acceptance.

Character adapter growth case: the same relation visit is measured at 64, 512 and 4,096 unrelated Subjects and
obsolete assertions for calls, current sections/rows and UTF-8 response bytes. Focused mounted cases cover directed
identity and incoming parent meaning, duplicate-target assertion identity, whole-association spoiler and withheld
states, exact return and caller/Context A/B/A retirement. Source review, authored consumer tests and fixtures are
separate evidence classes; actual seeded mounted evidence and native producer growth are not claimed here.

The private Character Relationships editor keeps its visit in the source history entry. Its navigation state is capped
at 327,680 UTF-8 bytes and contains at most eight opaque cursors (8,192 UTF-16 units each), the current stream/work
keys and an exact disclosed holder/statement focus; it carries no page, source, release, session or reveal payload.
Eight worst-case four-byte cursors account for 262,144 bytes; the cap also covers the duplicated origin address and
fixed keys. A target click adds no read. Returning performs one fresh current-page adapter read, and More, Previous,
Retry or restart each perform one read through the private reader. The selected window requests at most 20 rows;
holder descriptors are deduplicated and read four at a time, related summaries admit at most 256 distinct IDs, and
each statement is bounded to one main Snak, 16 qualifiers and 16 references of up to 16 parts (273 Snaks). Only the
current response remains mounted; retained prior-page payload bytes are zero. Missing row or work identity is
announced and offers a fresh read of the current stream.

A `via` return address admits only a same-locale canonical Subject or Realm path, with at most one Realm operand.
No nested return chain, credential, draft or private row travels with it. A bounded Connections fragment may carry the selected native cursor and comparison locator described above. A link from a qualified note has
the same return behavior as its main work/person link. Returning re-resolves the destination under current authority
and anchors at Connections. Native canonical redirects continue to preserve the original bounded search operands.

**Explore nearby connections** explicitly selects up to eight release-admitted properties, depth 1 or 2 and the
installed native limit of 25. It calls the existing native graph reader once through a minimal typed seam for the general Web reading owner; it does not perform traversal in Web.
The current graph DTO has no Context selector or per-edge `qualifiers`/`related` projection. Realm exploration is
therefore labelled unavailable, and Global graph connections use independent reveal controls. Exact qualified credits
remain in the stream lists. A truncated graph says it is partial and links to exact readable destinations, whose
lists start a fresh bounded visit. Semantic owns any future Context-aware graph DTO; Imports owns actual omitted
source fields and unresolved seed endpoints. Neither gap licenses a local graph producer or fabricated success.

### Cross-media visit cost

For a selected page let `P(v)` be the installed native `pages:read` plan's component count, already bounded by
16 reads and 128 slots; its supplied section limits remain authoritative. Home adds one such aggregate: its four
catalogue search components have limit 12, so at most 48 hits enter the existing TypeList projection. The existing
Home feed keeps its own fixed request components and caps. The existing Realm shelf requests at most 20 boards
and 12 publications, with at most 12 independently authorized subject summaries; presentation, membership and
continuation remain with that shelf’s original owner. For that existing route these fixed components and selected
summary window comprise its component bound; this composition adds no search
or detail request per catalogue hit.

The supplemental visit has two page aggregates, the installed active-digest/release pair and one selected stream
per nonempty group: `C(v) = 4 + g(v) <= 7` native HTTP calls, or `2P(v) + 2 + g(v)` underlying components. A deliberate
single-section replacement has five HTTP calls and at most 12 rows. A deliberate graph selection has five HTTP
calls, native depth 1/2, at most eight properties and limit 25 per expansion. The installed graph engine caps its
edges at 500 and nodes at 501; Web does not alter its indexed-row, expansion or statement derivation. This adapter
introduces no database query, engine projection or worker path.

Every successful stream response retained by this adapter is at most 1,048,576 UTF-8 JSON bytes and 12 native rows;
over-limit responses become unavailable. Projection consumes only those rows and their bounded response's related
summaries. Three current sections retain at most 36 rows and three such byte windows, plus fixed release stream
metadata. An explicitly requested graph retains at most one such byte window in addition to those sections; its
nodes, edges and truncation descriptors are processed once. Aggregate and release metadata remain request-local,
never accumulated across deliberate visits. Processing and retained current-page state are
`O(sum L_i + sum B_i)` plus the one selected graph response. Following `k` destinations costs the sum of their
bounded components; unrelated catalogue population does not add calls or retained rows.

`apps/web/tests/subject-connections.test.ts` exercises the actual Web loader/window boundary with native-format
response doubles for work, character and person destinations at catalogue populations 32, 256 and 2,048, counting
calls, processed values and serialized bytes,
including concealed summaries, sparse continuation, stale reading and late-delivery retirement. This is authored
Web boundary coverage, not evidence of native SQL scan bounds or mounted seed admission. Existing native engines
remain their owners' responsibility. The native acceptance uses actual mounted selected seed destinations.

### Final mounted core capture acceptance

`apps/web/tests/native/cross-media-pages.test.ts` reuses a retained native browser/session rather than provisioning
another campaign. `REZICS_CROSS_MEDIA_VISIT` names a private worktree-local configuration containing the mounted
`origin`, retained `cdp` and `contextIndex`, authentic Imports `seedResult`, both actual `realms` paths, independently
admitted `destinations` for Library, Collection, board thread, settings and creator sales, and selected native `edges`
with holder/direction/property, an optional exact character `filter`, target and expected qualifier text. Proposed-only or missing seed identities fail
acceptance; no canned seed or Storybook substitute is admitted. Native producer gaps remain visible.

After the connected native journey succeeds, its last step captures Home, both Realms, one work for each of
Steins;Gate, CLANNAD and Fate, a character, a person, Search, Library, Collection, a board thread, settings and creator
sales. Every page requires phone390 and desktop1440 in light and dark, producing 56 mounted captures whose paths are reported by the accepted run. These captures are required mounted acceptance, not a substitute for growth assertions. The landing policy defers native
acceptance and browser capture to the integration verifier; authored harnesses do not establish executed evidence.

## Explore the bounded catalogue graph

A subject header offers additive companion routes `/graph`, `/quotations`, `/concepts` and `/music-context`. These
do not widen the shared composition View enum and do not replace the generic `$view` route. Ordinary finite
relations, credits and appearance lists remain the basic catalogue journey.

On a readable work, released item-valued facets that point to readable Concepts appear as tag chips. Each chip opens
that Concept on the existing `/subjects/:id/:slug/concepts` host and carries its exact property and the work's safe
overview return path. The visit keeps Concept identity, source meaning and hierarchy fixed while composing admitted
work types, descendant selection, spoiler threshold and additional conditions through native Search. It uses the sole
readable source scheme automatically only when the Concept has exactly one source scheme; multiple schemes require
an explicit choice. Decision: a tag chip carries its exact released property, and a source scheme is auto-selected
only when it is the Concept's sole readable source scheme.

Decision: Concept returns use one validated 8 KiB descriptor with at most eight hierarchy addresses, currentness,
filter intent and focus; the original work address remains separate, and tagged-work returns restart the filtered
Search under fresh admission without restoring a work cursor.

The source Concept reader supports the current Global view. A supplied historical pin remains explicitly unsupported;
it never falls through to a different Concept binding. Its URL-safe `conceptVisit` descriptor remains capped at 8 KiB
after encoding and retains only the current Concept identity, role, release/revision/context/type, work filters,
section/row focus and up to eight hierarchy addresses. Each native continuation remains at most 4,096 UTF-8 bytes;
older addresses are evicted with a visible truncation notice and Restart. The descriptor contains no session receipt,
evidence snapshot, work cursor or nested return URL. The original-work return remains a separately validated local
Subject address capped at 2,048 UTF-8 bytes. The 20-row hierarchy page, 1-MiB/4,096-statement source admission,
Search limits and all of these inner bounds stay unchanged.

Decision: the public Concept/Scheme entry carries one admitted Subject, its actual Context, optional admitted Realm,
locale and one compatible same-locale public return as outer intent. The complete encoded outer descriptor, including
its route path, fits both 2,048 characters and 2,048 UTF-8 bytes. It never nests another return, cursor, assertion or
reading. A missing legacy observation continues the direct Global visit; malformed supplied intent is explained
before any inner read. A non-Global Context or Realm is explained before the Global reader mounts, with a current
public return and a separately named deliberate fresh Global visit. That choice keeps only the validated general
public return and drops incompatible inner selectors, hierarchy/work cursors and selected evidence before mounting
the existing Global reader. Outer admission adds no request and grants no reading or mutation authority. Exact Sources
receiving remains unsupported until its producer supplies admitted Context/document/digest/language metadata.

Child, scheme, association, tagged-work and browser-history returns first perform a current native read. The reader
compares the saved Concept binding and requested role, then uses only the fresh session receipt for the saved native
hierarchy continuation. It focuses a saved row only when that row is present in the newly admitted window; a missing
row is announced and focus moves to its current section with Restart and any currently admitted Next control
available. Filter intent is restored and Search executes again under current admission. Hierarchy and Search
availability remain independent, and native
lagging, preparing, unavailable, unsupported and exact-empty hierarchy states keep their separate meanings.

Decision: visitors page genre and keyword membership independently from the current same-Scheme Concept; exact empty requires caught-up exact-zero evidence, a terminal empty window with unknown or inexact count keeps an unknown total, empty sparse windows continue, and replaced-reader addresses are retired. Membership types and work hrefs compose at the existing Concept view; explorer and reading membership modules do not import graph-browser, each other, or subject-href. Work tag-view type admission is local to that reader and uses the released client SubjectLinks/Subject statement types.

The works request is capped at 24 Search rows, 65,536 serialized request bytes and 65,536 serialized response bytes.
The current public result and viewer envelope share that response cap; the released work-admission metadata embedded
in the Concept read is separately capped at 65,536 bytes. The work-list composition therefore retains at most
196,608 serialized bytes across request, admission metadata and result/viewer state, in addition to the existing,
separately budgeted Concept definition and hierarchy reads. Continuation is explicit and bounded; the visit does not
read work details per result.

The graph reader consumes native `/graph`, `/links` and `/counts`: depth 1 or 2, at most eight relation properties,
25 neighbours **per expansion**, and a separate producer budget of 500 explored edges. Web never crawls, auto-expands
or hydrates every node. Truncations continue through bounded `/relations` or `/links` pages; incomplete differs from
empty. Preserve direction, inverse labels, qualifier/credit slots, cycles and node identities; deduplicate edges.
Reachability neither authorizes access nor proves identity.

Decision: Subject graph entries carry one bounded public origin containing the admitted Subject, actual Context,
optional Realm, locale and one validated immediate return to the Subject heading. The full encoded graph address,
including its native selection and return, stays within 2,048 characters and 2,048 UTF-8 bytes. Missing intent keeps
legacy direct visits; malformed supplied intent never becomes an implicit Global read.

The keyboard-selectable diagram has a readable table equivalent. Routes carry only the closed native property,
direction, depth and selected node/edge tuple alongside that public origin. The native graph and counts continue to use
their existing Global contract; Context is never forwarded to them. A non-Global Context or any Realm is explained
before the graph session mounts. The reader offers the validated public return and a separately named fresh Global
visit; that choice clears node/edge selection and continuation intent and retains only the public return. Valid route
changes keep the compatible origin. Observation replacement, locale, session epoch, read refusal, anchor or source
replacement retires obsolete nodes, continuations and pending results before they can paint. Redirects, stale cursors,
concealed endpoints and unavailable graphs never leak previous labels. A general return focuses the current Subject
heading; it does not restore an inferred edge or assertion.

Decision: each read owns cancellation through the server request and native stages. Replacement or source retirement
aborts work and prevents later stages; result fences reject ignored aborts. Retry preserves the exact selection or
expansion under fresh native admission. Session tokens belong only to the mounted source.

Selecting a node issues at most two explicit native reads (the selected subject, and one quotation, concept or music
companion page). Correction uses the existing facts, relation and authored-document editors and returns to the same
bounded exploration address.

Decision: Facts and ordinary Subject destinations admit the graph's existing closed 2 KiB public address through
the graph route parser. A separate `returnTo` keeps correction property/statement operands under Semantic authority;
ordinary Subject visits normalize that graph operand to `via`. The editor budgets this separately encoded return
alongside its existing fixed-field limit. Facts public origins may return to the same-locale graph anchor, including
when the corrected Subject is a neighbour; Context and Realm still match the public observation. Return links use
the current graph reader, preserve normal browser history and retire withdrawn selections instead of restoring rows,
session tokens or correction authority. Native and mounted acceptance execution remains with the verifier.

Decision: Music-context relation and correction returns preserve only the selected public stream and its bounded
native cursor; the reader keeps at most eight page addresses and returns without rows or session tokens.

Decision: every initial, stream, continuation and retry MusicContext window first admits its selected Context through
the native Context GET, including Global. A denied or unavailable Context produces no Subject or relation read.
The Context observation's session token carries forward into the Subject and relation stages; request cancellation
stops subsequent stages. This adds one bounded Context read per deliberate window and publishes no new identity grain.

Decision: keep creatable `schema:Place` and `schema:Event` as distinct broad identities; `schema:MusicVenue` and
`schema:MusicEvent` specialize them, `schema:AdministrativeArea` is a Place, and `wd:Q34379` is the exact instrument
identity. `schema:Quotation` stays named unavailable until Semantic admits it; unknown source roles stay retained
evidence.

### Cost

Let G be one native graph response at the chosen depth with limit 25. That limit bounds each expansion's neighbour
page, not the catalogue and not all three of vertices, edges and work. The producer edge budget of 500 is a separate
engine cap. Let D be the explicitly selected detail components (at most two) and L_i / B_i their installed row and
byte caps: quotation, concept and music-context pages use 20 rows; a selected subject/document body is bounded by the
existing document contract, retained here at 262,144 bytes for the composed detail. Web projection and retention are
O(G + sum L_i + sum B_i), independent of catalogue N. A further user expansion pays the same formula once and replaces
the corresponding truncated page instead of accumulating history. Local origin admission and an unsupported-origin
notice add zero native requests. A chosen Global graph visit or public Subject return performs only its existing
bounded current reads. Missing native bounds stay unavailable. Growth acceptance is
`apps/web/tests/subject-graph-browser.test.tsx`.

## Specialist reading and correction

The [2026-10-31 comparison](research/subject-page-ia-current.md#comparative-product-evidence) and
[2026-12-12 browser review](../ref/web/reference-structure.md#outside-references) inform these routes.
Goodreads keeps the work identifiable while readers open separate details. Douban puts compact facts near
the work and gives quotations their own destination. Keep the released title, type and way back in reach.
Put source details beside the assertion they explain. Let long names and citations wrap on phones.

- Literary and manga corrections separate bibliography, membership and credits from relation and authored
  work. A literary inspection still requires a fresh match for the selected assertion. A story arc has its
  own facts, classifications and relations. The selected work owns its order.
- Section buttons focus the current heading or disclosure without changing history, loading a closed editor
  or resetting drafts. They retire with the owning reading. A private recovery holder supplies no navigation,
  permission or public identity.
- A recipe keeps each current occurrence with its qualifiers and citations inside the same spoiler boundary.
  Selecting a correction keeps that occurrence distinct from equal values. Review pairs current and proposed
  details side by side when both fit and in reading order on narrow screens.
- A concept separates direct genre and keyword memberships from filtered discovery. Each membership keeps
  its own continuation and distinguishes exact zero, unknown totals, hidden works and partial pages. Return
  focuses a matching work link only when unique, otherwise the list heading. Search keeps controls with the
  results. During continuation or recoverable failure only public rows from the same selection can remain.
- Quotation comparison uses two versions already supplied for one selected quotation. Each retains its own
  language, availability, spoiler gate, attribution and inspection. Following an inspection from either version
  resumes that exact statement through the existing one-use return. Comparison and reveals expire on reread.

Section focus, version comparison and citation disclosure add no requests or stored route payloads. All
correction actions retain the applicable reader, Context, current observation and proposal checks.

## Read an admitted quotation

Native admission: `schema:Quotation` is a released Thing with a document-valued `schema:text`, `schema:inLanguage`, a
`schema:about` work-context, `schema:spokenByCharacter`, a credited `schema:creator` and an optional `schema:actor`.
The ordinary subject `POST /v1/pages:read` carries current viewer state and Access-derived correction actions for this
type. Historical pins without the type keep unsupported reading. Quotation class, text, about, creator and actor live
in `works.yaml` with `schema:spokenByCharacter`, so labels stay in the eight works presentation files. Work-context is
`schema:about`, not episode `schema:isPartOf`. Credited creator and performing voice use association, not credit.
Decision: the ordinary overview includes admitted `schema:text` in the existing document composition; `Summary` still
hydrates only `schema:abstract`. Catalogue file and release-group pages keep viewer
`{ state, context, statementPropose }`; admitted quotation pages keep `{ kind }` plus correction `actions`.
Decision: direct quotation routes carry Context; one-use receipts pin Context, caller generation and assertion across `via` returns; corrections use exact Subject/Context permission and stay unavailable when Global-only operation advice cannot serve the selected Context.

Decision: Subject exploration carries `context ?? frame.context` into the canonical quotation address. A malformed Context or an observed Realm is explicitly unsupported at this entry and never becomes an implicit Global reading. The entry retains one same-locale, same-Subject public origin only when the local return parser accepts its route, its Context matches the observation when present, and the complete encoded address fits 2,048 characters and UTF-8 bytes; otherwise it labels exact return unsupported and offers a separately named fresh general quotation visit. The entry carries no selected quotation or assertion.

The public `via` address remains a bounded path plus quote intent and a one-use marker whose public Context suffix is
only a recovery address, because the shared Subject return validator does not admit Context inside a nested quotation
address. A lost receipt restarts with a current read. Accept and adopt stay on their Context commands. A hidden speaker stays omitted from statements and related,
matching ordinary subject disclosure, while `somevalue` remains the withheld unknown speaker.

The `/quotations` companion follows only relation targets whose released type extends `schema:Quotation`. A quote's
text comes from the first released `schema:text` or `schema:abstract` property on that type and one unambiguous
best-ranked statement. The reader keeps that statement ID, its exact language, permitted qualifiers and reference
hashes together. It never uses a relation label or a different text property as quotation text. A document value is
read through the existing exact authored-document operation and rendered with `DocumentBody`; statement spoilers use
the existing spoiler gate.

`schema:spokenByCharacter` supplies a speaker. `schema:creator` supplies a credited person and never a speaker.
`schema:isPartOf` and `schema:about` remain separate cited-work identities, as do recorded voice identities and the
quotation subject itself. Missing roles remain unknown or missing according to the released field; restricted,
withheld and unsupported values remain explicit. If quotation text configuration or the current subject's list
property is absent, the companion explains that reading is unavailable and links back to the ordinary subject facts.

Decision: quote sources come only from references attached to the exact admitted text statement; item-level source
records do not imply textual attribution, and only a current release-admitted absolute HTTP(S) destination is linked.

The reader retains each native reference hash and its admitted parts on the same text statement. It does not copy
source prose or hydrate providers. A missing or withheld reference has a visible state and no destination link. A
selected quote or source observation is retired while the bounded read is refreshed; a stale relation or quote
address exposes no former attribution or source controls. Returning to the subject remains a stable, keyboard-visible
link, and selecting a quotation moves focus to its detail region.

### Cost

Reading a quotation from a work uses one current Subject read, at most one relation page of 20 entries, one exact
selected-quotation Subject read, one exact Subject/Context `viewerActions` request for a signed-in caller, and at most
20 exact authored-body reads. Direct quotation routes use one Subject read, skip the relation page and separate
selected-quotation Subject read, and retain the same viewer-action and body ceilings. `ItemSchema` uses unbounded
string records for native labels and neither native Subject, relation nor viewer-action responses have aggregate
byte caps. Web therefore rejects each such JSON over 1 MiB, any displayed UTF-8 label over 1,024 bytes, and any
composed reading over 8 MiB. These post-response caps bound Web retention and rendering, not native database work.
`checkDocument` enforces the existing 2 MiB serialized document limit. The admitted evidence ceiling remains
`20 * (1 + 32 + 32 * (1 + 32)) = 21,780` entries. No database or native response-byte bound is claimed. Native
growth measures the selected quotation page, outbound relation reads, document bytes and retained UTF-8 size.
Qualifiers and reference parts come from that same selected subject response; they add no provider or
per-reference requests. Continuation replaces the visible 20-entry page. Focus revalidation repeats the same bounded
read and hides old source controls until it completes.

The Subject exploration entry builds one canonical local `/quotations` address and retains at most one admitted
same-locale, same-Subject origin whose Context matches the observation when present. The complete encoded address is
capped at 2,048 characters and UTF-8 bytes; opening the entry makes no producer request. An unsupported Realm,
malformed Context, rejected origin or over-budget address shows a local state instead of a selector-dropping link.
A separately named general visit carries no Context or quotation selection and starts only after an explicit link
activation.

## Work title variants

The ordinary work overview exposes the labels and aliases in its already admitted Subject reading, grouped by
supplied language. Exact duplicates share a row within one language while retaining title and alias roles; spelling,
punctuation and diacritics remain unchanged. The disclosure does not replace the page heading, cover or action bar.
The selected title uses the existing composition language selection; a fallback is explained locally. Original
language remains unknown without native evidence. Sources retains the Subject and selected Realm.

Decision: the public disclosure admits at most 262,144 serialized UTF-8 bytes of labels and aliases as a whole;
above that presentation budget it shows unavailable rather than a partial list advertised as all supplied names.
This is a Web admission limit, not evidence of a native producer bound. No requests are made per name or language.
Session observation changes retire the reading until a replacement page source arrives.

The ordinary work disclosure checks the current admitted release descriptor and its ancestry; `summary.types`
repeats the release descriptor's bases but does not establish that the descriptor is currently available. Missing
or unsupported descriptors grant no work identity. The page aggregate includes the existing Global mounted Terms
operation advice (`statement:propose`, `subject.terms`), independently of public disclosure. Advice distinguishes
loading, failure, refusal and signed-out state. Only failed advice has one explicit refresh; replacing the page
reading starts a new visit. It never retries the Subject or each language. Terms re-reads its original native
candidate and authority and retains its existing draft/uncertain-command recovery.

Decision: one bounded browser-history value and the validated same-locale `via` restore work/people names expansion,
mounted groups, group/row windows, filter and Terms/Sources focus. Filters stay out of URLs. Binding includes Subject,
actual Context, selected Realm, locale, release/revision and session-cache incarnation (including weak query identity).
Changed bindings refuse restoration. No credentials or editor state are retained. A fresh page may restore; retired
source objects never revive, including A-to-B-to-A, locale replacement and session refresh. Late copy/advice cannot
update them. History owns the value, without a registry, retained catalogue or former reading list.

Decision: exact-name focus carries language, label/alias role and SHA-256 identity of the exact JSON spelling,
without copied spelling or row indices. Validate against fresh finite names and connected copy controls. Removed,
moved-language, changed-role or unmounted names show changed-reading recovery at the current language summary,
or names summary if absent. Connected visitor focus wins. Presentation exposes current group/name targets only.

Decision: Sources uses validated same-locale `via` with the selected Realm. Back, Forward and explicit
`SubjectSourcesPage.returnTo` share the closed history descriptor through the Names return adapter. Without state
(including new tabs or over-budget descriptors), navigation still works; return focuses fresh names and restarts
the window. Sources owns native disclosure and provider selection.

### Supplied names Cost

The native input producers are `checkSubjectStructure` (`packages/definitions/src/validate.ts`: at most 512 total
terms/statements, 250 UTF-16 units per text, 32 aliases per language) and `patchTerms`
(`services/kernel/src/semantic/terms.ts`, validating the complete resulting term set). `FACT_LIMIT = 512` in
`write-facts.ts` bounds one fact write; it does not by itself bound examined revision history. The native language
pattern has no maximum tag length. `DEFAULT_BODY_LIMIT = 1,048,576` bounds ordinary HTTP input, not an aggregate
Subject response or all import producers. `MAX_PAGE_READS = 16` and `MAX_PAGE_COST = 128` bound a composition plan's
reads/Subject cost; `RELEASE_LIMITS.bytes = 4,194,304` bounds one released definition artifact, not the whole page.

Let R be actual serialized UTF-8 page response bytes, T its labels/aliases bytes, E encoded name/language entries,
and A the actual bounded-operation action-response bytes. The response producers `responseResult` in
`services/kernel/src/presentation/reads.ts` and `respond` in `presentation/http/pages.ts` decode/serialize complete
responses without a generic response-byte ceiling. Charge O(R) response decoding and O(T + E) admission/grouping,
including temporary JSON/UTF-8 encodings, even when T exceeds the 262,144-byte presentation budget. Text JSON alone
can use 1,500 bytes per 250-unit term through escaping; language keys add their actual encoded length. Consequently
512 valid Japanese 250-unit names already exceed the presentation budget. Such an admitted response is unavailable
as a whole, never a truncated list. Neither the presentation budget nor input/write limits prove a native SQL or
whole-page byte bound; the complete response remains owned by the existing page reader.

One work visit uses one page projection request plus one existing Terms authority request when signed in (zero for
signed-out); the latter is included in the Web page aggregate. A people visit uses its existing one authority read.
At most one explicit failed-advice refresh adds one action request and its A bytes. Opening Terms adds one original
Subject projection, one current authority read and a definitions read (at most two native requests on a cold cache: active pointer and
released artifact) under existing Terms recovery; charge their
actual complete response bytes, not T alone. No grouping, opening, paging, filtering or copying adds requests.
The exact Terms commands and drafts remain private editor-owned state and are not charged as names-return payloads.

Names retain one admitted O(T + E) projection (T <= 262,144), a filter of at most 250 UTF-16 units, at most
`PEOPLE_NAME_GROUP_WINDOW` (8) mounted language groups and `PEOPLE_NAME_ROW_WINDOW` (24) rows per group (192 rows).
Copy state is per mounted control. Return decoding accepts at most 8,192 UTF-8 bytes with at most eight bounded group
descriptors, the current query/window, and one finite focus intent; browser Back retains one such value in its
history entry, with no traversal of obsolete entries. Sources uses its existing validated `via` address and current
bounded request; returning uses the ordinary current work read. Exact-name departure hashes one admitted spelling;
restoration hashes only names with the current language and role, at O(T + E) cost and O(E) temporary digests.
Connected targets are bounded by the mounted window and released on unmount. Three-scale composition cases
at 64/512/4096 unrelated Subjects and obsolete history charge the same local projection, action refresh and handoff
work. They establish no native examined-row bound or executed browser/visual result; native and browser acceptance
remain integration-owned.

## Character document previews

Direct native Character reads opt into public document previews with includeDocuments=true. Aggregate pages keep their existing dependent document plan and do not hydrate each body twice. Content owns the shared public schema, types and mapper, plus current HTTP disclosure and erasure.

The native read selects only document properties admitted on the Character by its recorded release and current Context. It uses the selected original candidate and reader-language rules. Each body must match the exact document ID, holder Subject, candidate, digest and language, and must be available and validated. Spoiler-bearing candidates remain excluded. A mismatch, erased, invalid, missing or unavailable body renders as unreadable; it never becomes supplied biography.

The direct preview selects at most 15 bodies, with a 262,144-byte per-source cap and a 1,048,576-byte serialized-map cap. Page composition retains its existing 15-body budget and native 2-MiB document limit. Work stays within those selected IDs; no candidate-history, work-population or relationship scan is added.

## Person and Character supplied names

The existing public Person and Character profiles expose one compact supplied-names disclosure. The selected page
label and a supplied fallback are distinguished from supplied labels and aliases. Matching text never joins a Person
to a Character or implies a legal name, persona, romanization, original language or provider verification. Language
groups use native language labels and text direction. Exact duplicates retain each supplied language and label/alias
role. Names have no inferred statement-level source attribution.

The people view imports the work-name grouping/admission producer, with work-only original-title metadata excluded.
It admits the entire labels/aliases response within the same 262,144-byte UTF-8 presentation budget; oversized,
malformed, empty, retired and empty-filter results have separate states. The limit does not establish a native
producer bound. Filtering searches only admitted spellings, without normalizing punctuation, scripts or diacritics.
The names filter, open, copy and continuation controls wrap at phone width and are at least 44px in both dimensions.
Current Person identity, name keyboard entry and unconfirmed recognition stay pinned by `person-identity-credits`; no extra stories.
No catalogue-wide or provider completeness is implied. At most eight groups and 24 rows per group are mounted, with
explicit local continuation. All admitted groups and names remain reachable. Copy results are announced beside the
originating control; late callbacks cannot update a replacement visit.

The finite projection and filter result retain O(B + E) local string/group references, where B is admitted UTF-8 bytes
and E is the number of encoded name/language entries. Mounted name rows are independently bounded at 192. Filter
text is at most 250 UTF-16 code units (at most 1,000 UTF-8 bytes); no filter or name state is added to URLs or shared
caches. Opening, filtering, paging and copying perform no native requests. Current Terms advice uses the existing
bounded mounted-operation authority read once per visit and once per explicit retry. Unavailable, refused and
signed-out advice leave public names and Sources usable. The existing Terms owner reads its original Subject and
retains its own candidate, command and draft state; the names projection is never a replacement edit payload.

Decision: Person/Character names preserve the native selected Context in the validated return address and capture
Realm from the installed page link's final address. Sources and Terms remain unsupported for a non-Global selected
Context; the names stay readable and no Global visit opens implicitly.

Decision: the generic SubjectFrame Terms entry carries a separate bounded public origin and heading return;
unsupported Context or Realm requires an explicit fresh Global visit, while `NamesTermsReturn` retains its existing
exact-name restoration.

The names-specific address remains locale, Subject UUID/slug, native `context`, final `realm` when selected, and
`#supplied-names`. Its destination `via` contains that address, without a nested return or copied spellings. The
generic Terms entry carries a separate closed `origin` containing only locale, Subject UUID, actual Context, admitted
Realm when present and one immediate public Subject return. Its return restores the current Subject heading and never
supplies an exact-name locator. `origin` and deliberate `publicReturn` are mutually exclusive; incompatible, duplicate,
malformed, foreign, wrong-locale, wrong-Subject, recursive and over-budget intent is refused. The complete encoded
Terms search is limited to 2,048 characters and 2,048 UTF-8 bytes. A supported Global observation mounts the original
Terms session. Unsupported Context or Realm displays its public return and a separately named fresh Global choice
before Definitions, Terms reads, authority reads or commands mount. The fresh choice retains only the compatible
public return; it does not carry selected assertions, continuation, reveal state or supplied spellings. Existing
`via`, `returnTo=changes`, `NamesTermsReturn` and `NamesHandoff` retain their current grammar and owners; a generic
heading return never replaces a specialized names return. The entry and menu perform no reads.

The installed `NamesHandoff` and `PeopleNamesView.captureSourcesVisit` carry the query (250 UTF-16 units), page,
expansion, at most eight group descriptors and exact-name or Sources/Terms focus through ordinary history. The whole
closed descriptor is charged in UTF-8 by `namesReturn` against 8,192 bytes, tighter than the shared return address's
32,768-character limit; its destination search budget adds encoded `via` to its fixed 2,048-character allowance.
The final Realm is included in real hrefs before modifier/new-tab activation.

Fresh native admission precedes restoration. Subject/type, actual Context, release/revision, locale and observed
caller bind the visit; reading/release/reader replacements retire old controls permanently. Changed bindings show
current names and recovery, while missing history metadata explicitly restarts the local view. No provider,
spelling or old authorized payload enters a locator. Filtering/copying adds no read; supported advice retains its
single independent explicit retry. Advice always observes the reader in Global, independently of source
provenance; the unsupported-Context notice identifies that scope rather than inventing a native denial. Generic Terms
origin admission adds no native request; only a chosen original Terms session or public return performs its existing
bounded reads.

The Person/Character consumer supplies its fresh finite projection to the shared focus grammar and connects the
shared presentation targets. Sources explicit return preserves only the already validated closed history state;
new tabs still restart honestly. The consumer adds no other handoff, source read or Terms authority implementation.

## Choose a supplied work synopsis

The About section for Visual Novels (wd:Q689445), anime films/series (schema:Movie, schema:TVSeries) and books (schema:Book) shows only disclosed best-rank schema:abstract assertions. Document languages stay separate; fallback selects the initial choice without changing interface locale or implying source language, authorship, verification or translation. Person/Character readers stay unchanged.

Keep each selected document bound under statementDocument to Subject, candidate, document ID/digest, exact language and availability. A filled body needs no request; selecting a missing body or retrying makes one readPublicSubjectDocument request whose fresh result repeats the binding. Empty is success; unavailable references, missing bodies and failed reads stay distinct. Short-description fallback stays labeled. Qualifiers/references stay with the assertion, never a page source record; text and evidence share the whole-association spoiler gate.

Summary Retry owns an AbortSignal. Reader/session, Subject, Context/Realm, release, locale, selection, navigation or unmount retires the attempt; unique identity blocks A/B/A revival and late results even if abort is ignored. Same-language candidates stay separate in native order unless disclosed citation metadata distinguishes them. General Sources and authored-field correction retain only selection, expansion, safe focus and bounded via intent for the current candidate, digest, language, Subject Context, Realm, locale and observed release: at most 2,048 characters and UTF-8 bytes. Store no prose, body, credential or editor state; restore only an exact current candidate. General Sources is independent; exact selected-synopsis Sources carries the original selection through native admission and the mounted Sources visit below.

### Upstream updates on Subject Sources

On the ordinary Global Sources visit, current readers can open the exact evidence URL and source date from the
most recent upstream reports for the displayed Subject. The report list uses a separate current native read.
The page keeps selected facts and their existing correction actions available when the report read is unavailable.

Signed-in readers with current Global permission for `subject.report_source_update` can submit the public
evidence URL and the date shown there. A submission records an observation. Catalogue corrections still use the
ordinary cited proposal and adoption journey. The author sees success after a native receipt, and the report
list uses a fresh native read. An unconfirmed submission can be retried with its original URL, date, and key
during the same visit. Changing the Subject, locale, or reader retires that visit. Exact synopsis evidence and
Realm Sources keep their own scope. [Native report contract](../services/kernel/src/semantic/README.md#external-source-update-reports)

### Exact selected-synopsis Sources contract

Decision: the optional `selectedSynopsis` query on the existing Subject operation compares the original locator through Content admission and a final Semantic selected-slot pass. Its closed result is `matched` with one redacted fact, Context and release, or `changed`, `missing`, `unsupported`, or `unavailable`. Sources carries the original validated synopsis return intent through its loader and current-session refresh; the authored correction inspects the same query and creates no draft. Deliberate general Sources visits remain independent. The native projection and mounted consumer use this contract together; integration acceptance verifies their combined behavior.

Decision: unsupported exact Context/Realm visits stop before Global resolution (native HTTP 409; the Web reader names the unsupported scope). Each mounted request owns a new attempt identity, including A/B/A refreshes. Active term-head and bounded slot probes preserve original support; the existing 256-related-target refusal now precedes Access preparation. The date story fixture supplies its Gregorian calendar explicitly, preserving the existing publication-date assertion. Broader native/browser acceptance runs after integration.

Decision: the optional selected-synopsis query composes with all existing review-identity sources, including cross-media sources; the HTTP schema retains those source variants.

Sources loader data carries only a fingerprint of its original visit, never the comparison operands. The mounted attempt privately retains and verifies that visit before refresh. The existing return anchor keeps synopsis intent in its activation closure; its DOM href names only the current reading section. Ordinary activation rereads and restores the exact current binding; modified activation opens a fresh reading without saved selection. Subject-scoped native fixtures explicitly grant the reader and proposer permissions they exercise.

The comparison binds one original tuple: Subject and holder, schema:abstract, statement, resolved Global Context, Subject release, Content document ID/digest, exact supplied language and observed page release/Realm constraints. Fresh native rank/adoption and Subject currentness must admit that tuple. Never substitute a sibling/preferred assertion, replacement document, merged holder or language. The request is intent, not authority.

The producer compares the tuple, Content independently admits the exact document under current rights/source fences, and Semantic revalidates the selected slot before serialization. Return one redacted fact plus admitted Context/release. Keep document operands, body, identity locators, native revisions and fence evidence server-side, out of DTOs, DOM, accessible names, telemetry and errors. Qualifiers/references come only from the matched statement; admitted empty citations stay empty. Attach no page sourceRecords or sibling citations. Citation does not grant body rights.

Only exact Global selection is supported; non-Global Context/Realm is unsupported before Global resolution. Malformed input is invalid, concealed absence missing, changed binding changed, denial denied, and timeout/dependency failure unavailable; none reveals tuple details. Rank change, retired assertion, replacement digest/language/document, merge, withheld body or erasure cannot bind another row. If a rank change still admits the same row, run native evaluation again. Final Content reference/fence checks remain.

The installed explainSubjectSources projection uses the independently admitted selected fact before ordinary language preference, including a non-default language choice. Its closed native result preserves exact empty citations and omits the document comparison operands. Before Sources or authored correction uses a matched result, the Web consumer compares it with the same current Subject statement: candidate ID, current document locator, best rank, qualifiers and exact references must agree. The mounted consumer also binds this result to its original visit and reader attempt; general Sources continues to project current facts independently.

Decision: phone and desktop selected-synopsis Sources retry and authored current/candidate comparison stories consume recorded native selected-slot responses, keep those exact citations, and return keyboard retry focus to the surviving opener or heading. Source observation on Sources uses the installed KernelClient observations GET.

Decision: the authored fixture answers the optional `selectedSynopsis` query with the closed native component only for the exact statement, document, digest, language and Subject release, and returns `changed` for any other operand, so selected authored cases exercise the native contract rather than an unchanged read.

### Cost and acceptance bounds

Keep selector admission at 512 entries/262,144 UTF-8 bytes; never drop a choice to fit. Native definitions allow 104 properties/Type, 32 slot entries, 16 qualifiers and 16 references of 16 parts. Exact lookup examines at most 32 current slots and emits one fact; one statement has at most 273 snaks and 256 unique related targets. Charge the full exact component, labels included, against 262,144 bytes. Body limit remains 2,097,152 bytes; imported source references remain capped at 128.

Each exact attempt uses one Subject operation, one internal Content document admission and one final selected-slot validation, with no per-reference calls or alternative search. readPage stays within 16 native reads, cost 128 and 15 dependent documents; exact lookup cannot use those 15 to search alternatives. Definitions use at most two uncached pointer/release reads. SSR and hydration are distinct; together the exact path makes at most six external native requests. Pool concurrency is one. Attribute Source records to actual proof points; infer no universal 32/128 cap or broader Sources byte limit.

Growth checks use 64/512/4096 irrelevant same-Subject candidates, slot/revision history and source records while selected fact/document/evidence stay fixed. Require fixed rows/bytes, constant examined rows/statements, logarithmic blocks across native Access/Content/merge homes, and measure removed rows. Repair exercised history, merge support and target fanout within existing authority or refuse before over-budget fanout; do not raise caps.

### Selected synopsis correction visits

Correction retains the exact validated via locator through authored addresses and refresh/review as intent only. Inspect the current Global best-rank assertion after matching active release and exact candidate/document/digest/language. Explain unsupported Context/Realm before Global labels or editor reads; an explicit fresh Global visit drops selection. Inspection creates no draft/action. Authoring owns current advice, proposals, confirmation and uncertain-result recovery. Replaced visits, including A/B/A, retire payload/focus; return rereads and restores only an exact current match, otherwise announcing changed/unavailable. Retained authored search stays within 2,048 characters and bytes; metadata remains 512 entries/262,144 bytes and summary fragments 2,048 characters.

The return reading focuses the current synopsis when its saved binding changed. The spoiler gate controls whether Sources can show correction and sign-in for that association. Imports owns Sources/editor integration, Web owns mounted lifetime/navigation, Semantic owns exact public fact meaning, and Content owns document admission, erasure and publication.

## Person correction current visit

Decision: Person correction returns use one bounded `#person-biography` locator in the existing Subject via address and reread the Person before restoring a matching current assertion.

Decision: a selected public Person origin remains bounded return intent; unsupported Context or Realm correction requires an explicit fresh Global choice before the existing Global editor mounts, and return rereads the same-locale public Person address.

The Person entry carries only the admitted Person ID, resolved Context, optional resolved Realm, locale, effective definition observation, reader incarnation and one validated same-locale public return address. The closed route descriptor has a combined 2,048-character and 2,048-byte UTF-8 query ceiling. A non-Global Context or Realm is explained before the editor or its read mounts; choosing Global drops selected assertion and reveal intent, then uses the existing Global profile read and advice. Legacy direct Global correction and Work credit creation remain on their existing paths. Return uses the public Subject reader and its current disclosure gates; no Context selector or Global fallback is added to that reader.

Decision: the general public Person entry supplies no exact biography field/assertion locator, so return rereads its validated same-locale address and focuses only the current Person reader heading. Explicit return and browser Back/Forward use the existing public Subject reader and its disclosure gates.

The mounted Person correction page presents biography documents, admitted occupations and languages, and released
Organization affiliations together. Admission still requires the released Type and exact property. The shared
Definitions root/browser `chooseLabel` rule selects each Subject, target and property label and preserves the stored
language tag; the native `services/kernel/src/semantic/language.ts` path remains a compatibility re-export.

Authored, relationship and disclosed target addresses carry the current Context. A target visit uses one validated
`via` source address with a bounded locator containing a Context UUID, field, optional assertion UUID and one of the
four mounted section names. Return rereads the current Person once through the existing page transport. It restores the
field, open assertion inspection and focus only when that assertion remains current; a replaced assertion is reported
and focus moves to its field. A concealed assertion never opens its spoiler gate during restoration. Missing related
targets remain unreadable and have no label or href derived from their identifiers. Evidence and document bodies stay
inside the existing value and document readers, including their disclosure and rights behavior.

Readable facts do not grant mutation. Authored and relationship corrections continue through their existing editors,
operation advice and command recovery. The locator carries no draft, permission, credential or nested return address;
it does not change Context resolution or choose a replacement assertion. The browser review at 390/1440, light/dark
and keyboard-only remains an integration acceptance.

### Manga correction public origin

Decision: retain one observed comic origin as public intent; refuse non-Global Context and Realm correction before
mounting the original Global editor, and offer a separately named fresh Global choice. An overview supplies no
occurrence. Its return names the public heading; exact selected-Context return without a representable Realm address
is unsupported, with a separately named general public visit.

The entry and contribution collector carry the actual ComicSeries or PublicationVolume, Context, admitted Realm,
and effective Definition when available, plus one same-locale immediate Subject address. The public visit validator
and Manga navigation admit compatible reader returns. Incoming chains, duplicate or conflicting parameters,
wrong identities, types or locales, external addresses and complete encoded addresses exceeding 2,048 characters or
2,048 UTF-8 bytes are refused. Slug redirects retain intent; changed identity retires it. Public observations never
select correction assertions, infer holders from links or grant authority. A fresh Global choice discards observed
selection and rereads original Global data and advice, retaining only the compatible public return.

The original current-read and candidate lifetimes own replacement and caller retirement. Current Subject, Type,
Context and supplied Definition must match before nested correction composition. Correction drafts, departure and
uncertain command recovery remain under their original owners. Return uses existing public admission and the reader's
focus owner; no inner return effect or focus scheduler is added. Exact Sources receiving remains unsupported.
Cost is one bounded descriptor and the existing chosen profile or public return read: no menu read, extra native
window, membership scan, hydration, history retention or SQL.

## Complete Subject stream composition

### Credits directory

Show the principal names near the work title and the complete available roles in Credits, even if a small list
already fits in the overview. A book and its translation, a game and its port, an application and its release,
and a series and its episodes have separate credits. The selected Subject owns every contribution. Use the
current name and destination of the credited person or organization. Show a distinct credited name, exact job,
part, language, affiliated team or dates only when supplied on that statement. Never infer an employer from a
person's biography, a dub from the work language, or a performer from a character appearance.

The template declares the supported roles. Its forward directory uses the current disclosed Subject previews
and positive relation counts to keep populated roles, retaining explicit node and continuation requests.
Missing counts are unknown. No role scan or per-person read is needed. A healthy empty overview omits the
Credits entry. A direct visit with no results gives one page-level message. Hide a completed empty first
window and its directory link. A cursor, a page still catching up, a positive count, a protected row or a read
failure retains its own continuation, disclosure or recovery. Editing still offers admitted roles with no rows.

Keep the Credits heading and one compact order selector. Each role gets a separated row with its
heading on the left and a single list of names on the right. Stack the heading above the names when
the container is narrow. Show small portraits or initials for people and a square mark for companies.
Within the general contributor property, a single disclosed detailed job becomes a peer heading, linked
when the job has a disclosed destination. Only the remaining unqualified, ambiguous or concealed entries
use the general heading. Omit it when there are none. Never collapse names or statements.

Ordinary rows lead to the credited subject. Keep evidence in Relations and the statement inspector.
Do not append a Sources link after each name. The character view pairs each disclosed character with
its performers and offers a compact inspection action for the exact original performance. Switch to the
performer list to compare credits in their original order.

Use the shared SpoilerBlur for already disclosed credit and performance rows above the reader's spoiler
level. Keep the entire row in flow, blurred and inert, including all links and actions. A single activation
reveals the row in place without following a link. The trigger disappears so readers can select text and follow
links normally. Reloading the page or changing the reading scope or assertion resets disclosure. A hidden role never becomes a heading or a sorting key.
Withheld targets remain absent. Spoiler blur only applies after access and media suitability decisions.

Position controls sequence. Do not print an order field on reading rows. The same selector and stable
locale-aware comparison as Collections offer original order and name in either direction. Sort the loaded
names within each role, preserving ties, keeping missing names last and concealed rows in their slots.
Returning to original order restores the supplied sequence. No option changes an assertion, address or cursor.

The platform requests up to twelve general contributors together since this one property can contain
several jobs. Next page replaces the current group window. Previous page returns to a known address.
A direct continuation without a known predecessor offers a restart. Render no paging controls for a
complete first page.

Large directories execute one role at a time within the existing 16-read and 128-slot budget. An explicit
selection or continuation takes precedence. The native page identifies the selected node, property and
direction. Another role starts at its first window. Keep the Context, locale and exact statement identity
when following a destination and returning. Inverse Works retain their own bounded streams and evidence.

Decision: the Concept control and return corrections and the public metadata date correction are supporting source;
the existing Person correction lifetime is kept. Native stream selection and public rendering are pinned by focused
tests; served 105-target persona journeys remain deferred under the current verification policy. The existing 105-target fixture is written as native statements with current hidden-target moderation. Editions
use released dates, contents use native names, and credits retain released position qualifiers. Recipe and game
release templates expose their released descriptive properties. Relation previews reuse the current Subject, while
full views retain separate forward and inverse windows. Unsupported calendars, precision and uncertainty no longer
produce a Gregorian date in the public title or compact frame. Forward relation previews are declared on work-like
templates only, and the stream directory reads the relation labels it needs without importing Subject internals.

Dates remain single-valued: a competing sourced candidate never replaces the selected date. Candidate comparison opens
only after a current signed-in reading; Changes shows the native revision trail without putting private review data
into public HTML. A static public response does not show both candidates.
An occupation target whose current related summary withholds its Type remains unavailable; a disclosed label alone
does not establish the released Concept meaning. Public identity-operation types derive from installed Subject routes
and travel through normal declaration generation.

Decision: the shared traversal fixture provisions its automated reader through native operator approval and the Auth
creation workflow, then signs in with that account's own credentials; its Subject reads carry its own Auth-issued
bearer and current viewer, separately from the operator. Its catalogue identity is verified through the native request
and approval commands. Fixture governance uses in-process receipt keys and exact
action consent. Native projection, served persona traversal and promoted/browser acceptance remain separate evidence.

Decision: page receiving retains the mounted response's viewer and action variants. Catalogue correction controls
require the catalogue's current statement advice; a quotation viewer identity alone supplies no proposal authority.
Graph destinations use the declared entry result, and an unrepresentable quotation address supplies no link.

Decision: Subject route receiving preserves the typed descriptor even when no Type is available, retains the admitted
account shape during public operator redaction, and omits absent return parameters. Concept and Person destinations
read the router's current location; the native page client keeps the mounted `pages:read` transport address.

Receiving keeps the installed native DTOs authoritative: current Library, Copies, provider-import and account navigation adapters are received from their owning commits; duplicate Search fixture methods are normalized without changing completion hooks or assertions. Subject fixtures use the declared deadline liveness field, and focused native checks execute named script tests. Shared workspace typing is checked alongside the focused Subject cases; promoted acceptance remains a separate integration gate.

Receiving uses current native viewer and recovery fields in shared page fixtures, retains exact command headers,
and keeps validated imported JSON serializable across server functions. Unknown notification kinds such as
`invented_kind` are refused at the native response boundary. A formatter that consumes Realm inventory labels
accepts those labels without requiring unrelated current-entry authority. Byte accounting and native error
projection keep their existing meaning when compiled with the Web consumer.

Receiving retains the returned saved-query page-observation binding and native publication Source semantics, including
the final permission liveness projection. Combined checks reserve the generated client output before preparation even
when the emitter option is immediately followed by a shell operator; the physical source receipt remains required.

Receiving keeps the current native item adapter, routable session-bound placeholder and direct deletion of a final
progress occurrence. The shared native preparation uses the governor for omitted and explicit platform grant targets;
subject-specific grants retain the editor. The current progress migration owns the correction without a duplicate
receiving migration.

Decision: every full-view continuation is a URL-backed `rel="next"` anchor (the view's next page or a paged stream's More link) that carries the same node, cursor and Context, so served traversal and no-JavaScript readers follow native order without a second model.
