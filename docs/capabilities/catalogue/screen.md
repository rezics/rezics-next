# Film, television and online programme profiles

A film, series, season, episode and edition have separate identities. Follow the supplied membership and
order, open the exact episode, and return to the same window. Edit a classification on the work that owns it.

[Catalogue guide](README.md) · [Edit work parts](relationships.md#work-parts) · [Cast](credits.md) · [Publications and releases](releases.md)

## Watch a video

[Choose the form](create.md#create-a-video-work) for the video itself. A trailer can appear in a
film's gallery or in a post. The post keeps its reading and reply controls. The gallery opens the
video's own page. Duration, host and playback availability do not choose the form.

- A [regular video](https://storybook.rezics.dev/?path=/story/pages-library-games--video-work)
  opens with playback, title, Like, Save and inline comments. Expand the description for details,
  reviews, topics and questions. Save leads to collections and viewing records. On Global, More
  opens a personal rating. Read the question and private vote on demand. Keep playback mounted.
- A single current, selected `rezics:videoForm` of `standalone` gives a
  [video essay or one-off special](https://storybook.rezics.dev/?path=/story/pages-library-games--standalone-video)
  prominent ratings and viewing status. Missing or conflicting forms keep the regular layout.

Both forms share the [watch tools](../creation/video.md#watch-a-cut) and the
[Post comment reader](../../../apps/web/src/threads/video-comments.tsx).
Each top-level comment opens an independent reply thread on the current video in its publication
place. Use the [comment range](../../../services/kernel/src/content/thread-reading-contract.md#video-comments)
to sort and continue. A gallery placement, another topic about the video or a Post quoting it
cannot supply the comment target.

[Recommendations](../../../apps/web/src/features/catalogue/subject-gallery/README.md)
use disclosed gallery placements, series, credits, topics and direct work relations. Check delivery
before offering another video. Citing Posts link to the original passage. Reading the comments and
playing the current video stay available during a recommendation retry.

The released Library profile, exact rating question and reader permissions determine which actions
are available. Page layout only determines where they appear.

## Watch an episode and choose another

A TV or web series can have seasons, direct episodes or both. Series and seasons have separate scores,
viewing status and episode lists. An episode opens with viewing, nearby episodes and discussion. Show
the parent score on its own page. On a season or episode, the parent name and
rating link identify whose reviews will open. Choose **Season ratings** for the season’s own score and
reviews. **Series ratings** opens the programme, including for a special directly attached to the series.

Open [episode 21](https://storybook.rezics.dev/?path=/story/pages-library-anime--episode) in the sample
season. Choose episode 22 in the carousel or choose **See all** to open the list beside discussion.
On a phone the list comes first. The title, selected episode and discussion change together. The list
stays open and progress remains independent. **Back to seasons and episodes** reveals the exact
membership. On the [season](https://storybook.rezics.dev/?path=/story/pages-library-anime--season),
the range carousel scrolls to **21–22** and the selected row has a soft background. Swipe or use the
arrows to browse ranges. Selecting **16–20** replaces only the rows below the carousel.

On [an episode with video](https://storybook.rezics.dev/?path=/story/pages-library-anime--episode-with-video),
**See all** opens the watch panel. Switch between episodes, chapters and the transcript when available.
Choosing a chapter seeks within the current cut. Opening the list alone starts no playback.
Close the panel with its close button or Escape. Every episode uses the [usual site navigation](../../../apps/web/src/shell/README.md#global-sidebar).
Collapse the desktop sidebar to give the picture more room. On phones, open navigation from the header.

A [shared episode link](https://storybook.rezics.dev/?path=/story/pages-library-anime--direct-episode)
can open without a list visit. Show the current position and a route to the parent when the episode has
a clear disclosed membership. Show nearby episodes only when that exact occurrence is visible in the
current window. Keep competing placements in Details when the source does not identify which one to use.

## Imported screen works

Use the [shared import rules](imports.md#imported-music-and-screen-profiles) for field labels
and disclosure. Type6 maps pinned movie platforms to Movie and pinned TV-template platforms
to TVSeries. Ignore unknown platform codes. Movie and TVSeries expose the
existing `anime.film` and `anime.series` Library controls. Opening an admitted `schema:TVSeason` or `schema:Episode`
subject uses that grain's released fields and Library pin; Bangumi episode family bootstrap stays unpublished on the
series page. A Screen work reader can still browse already-admitted TVSeason and Episode members from the released
work-parts relation; this does not create an episode family or imply personal completion.

TVSeries and TVSeason episode browsing uses only the released inverse `schema:isPartOf` link window.
Overview and Season Contents preserve the native order and show a position beside the title only when that exact
membership discloses one admitted, nonblank `schema:position` string. Keep special labels such as `SP 1` literal.
Leave missing or ambiguous positions unnumbered on every page. Never infer a season position from the title,
row, page offset or series number, or infer the episode kind from any of these clues or the position itself.
Extra episode facts open the exact Episode or Season page.
If the assertion projection is withheld, its title, link and evidence stay hidden.

Movie, TVSeries, TVSeason, Episode and `rezics:AnimeRelease` publications retain separate Subject
identities. A season or series owns the full episode list, including continuation and evidence.

Screen profile and episode continuation construct through one Semantic reading application. Navigation
descriptors stay dependency-free values; Search binds page values, spoiler gates, `subjectHref` and visit
return at `OverviewRoot` and `ScreenReadingBoundary`.

### Screen episode reader cost

Read one screen profile and one inverse link window. A consecutively numbered season may read
one neighbour to join five-episode groups across the boundary. Join only when the earlier cursor
leads directly to the later window and all positions are disclosed and consecutive. Keep each
group's own cursor for opening an episode. A failed neighbour leaves the requested window available.
Each `/links` request uses `WORK_PARTS_PAGE_CAP` (20) rows, up to 40 rows and 2 MiB for a joined season.
The public link response has no aggregate UTF-8 ceiling. Before retaining evidence, the adapter measures
the complete decoded page and refuses it above 1 MiB without dropping qualifiers or references.
Native statement admission bounds one statement to 16 qualifiers, 16 references and 16 parts per reference.
This retained-page budget does not claim a native query or wire-byte bound; the adapter
does not enumerate unrelated subjects, hydrate members or read historical membership versions.

An Episode reads one inverse page on the linked parent, using the admitted source cursor or the first
window on direct entry. A membership has to match the current episode, parent and selected statement.
A wrong or withdrawn target cannot select the rating destination. The carousel and panel share one
projection of episode IDs, membership IDs, titles, language, positions, summary covers and spoiler
thresholds. A page turn replaces that window and retains only recent cursor addresses. A page without
visible entries can still supply a next cursor. Never walk the list to find a missing occurrence.
The parent list remains available for evidence and recovery.

TVSeries and TVSeason readers use one active-release work-parts stream, preferring inverse
`schema:isPartOf` and otherwise the released default; they show only disclosed TVSeason/Episode identities, retain
native relation order and position strings, and return with the same context and cursor.

### Screen work membership cost

A TVSeries or TVSeason visit uses the [reader bounds](#screen-episode-reader-cost) and the active
and released definitions. Each continuation uses its issued cursor. Avoid refilling sparse pages,
hydrating each member or traversing a season's episodes from the series. The native relation page
supplies each disclosed member summary, its admitted order and any string `schema:position`; absent positions remain
absent and specials keep their exact identity and position. Withheld, stale or unavailable membership remains distinct
from an exact empty page. An empty continuation with no count ends only that cursor window when `next` is
null. Keep the left arrow available to return to earlier entries. Personal completion, current advice
and mutation stay with the existing progress checklist. No Screen reader
read or navigation grants checklist authority.

## Create and correct a screen work

`/{locale}/catalogue/screen` is the released film/series/season/episode creation journey, linked from ordinary
catalogue creation. Existing work headers and compact view frames offer the profile in their Contribute menu at
`/{locale}/subjects/{id}/{slug}/screen` for corrections. The private, noindex routes use the existing shell,
session BFF and current canonical subject reader.
Complete Screen creation, recovery and long review examples render that shell with the
production editor; independent field examples stay supplementary.
The entry follows the existing contribution menu's Realm restrictions.

From [Video](create.md#create-a-video-work), open the editor for a film, show, season or
[episode](https://storybook.rezics.dev/?path=/story/pages-catalogue-film-television-and-episode-editor--programme-episode).
The `type` query preselects a released screen Type and leaves it editable. A visit from an existing
series or season keeps its own parent and part. A private classification visit also takes precedence.
For a film or an episode, **Add a watch link** records one destination and its citation on that entry.

The active emitted release decides the four available Types and their effective properties, labels, targets,
qualifiers and units. The editor groups dates, quantities, creators/cast, parts, classifications and text. Metadata
uses the interface locale's normal fallback with its actual language; subject term languages remain independent.
Duration uses the released seconds unit where offered, date precision is explicit, and episode position is text,
including specials and fractional ordinals. No season-number property or parent-season relation is invented.
An independently identified publication belongs in the existing AnimeRelease/publication editor. Language,
format, files and viewing progress never manufacture an edition or transfer a work's credits to it.

A correction for a single Screen fact value links to its exact control and uses the live field heading once.
Refreshing definitions updates the label and its language without changing that target or the draft. A missing
translation uses the localized field fallback when no display label remains. Repeated facts and nested parts
retain their distinguishing row and part labels.

Creation uses the common profile and multilingual initial-terms form. Only explicitly added rows enter the native
`POST /v1/subjects` body; blank added rows are invalid until changed or explicitly removed. Subject targets use
the existing picker, with released target admission. Each row reuses the shared value, qualifier and grouped-reference
controls, with a URL-first part and explicit Add part/Add reference actions. Qualifiers, reference part datatypes,
units and multiplicity follow the exact admitted release; populated references preserve group boundaries, order and
stable holder identity. Untouched citation scaffolds are omitted without losing typed zero or false values. Optional
qualifiers and citations retain their native shape.
Standalone Screen creation reviews the exact prepared item before sealing: selected type and its label language,
every multilingual term and alias, and every admitted initial assertion with its qualifiers, rank and grouped
references. Confirmation seals that same item; an edit, type switch, reference copy or successful metadata change
requires a current review again. A season can link to a series. An episode can link to a series or
one of its seasons. Choose the parent and add any known position to the membership. Review that link
with the initial facts or add it later in [work parts](relationships.md#work-parts). When starting
from a parent, confirm the offered link before creating the entry. Contributors may copy one complete reference group onto up to sixteen other
initial statements in this creator; copies are independent, leave each destination's existing groups in place, and
never copy values, qualifiers, rank or authority. Incompatible, removed, sealed and uncertain holders cannot receive
a copy. Source or destination edits while copy review is open make it stale; Cancel leaves drafts unchanged.
Type-keyed drafts survive a type switch; only the current type's prepared item enters review or a sealed command.
Unsupported or retired fields stay visible as repair needs. A failed current metadata read is not an empty baseline.
Initial creation facts are selected in Global and use the native `normal` rank. Confirmation retains the exact
returned subject ID, and only an ordinary read of that ID supplies its reader address. Failed readback offers a read
retry of that UUID without another creation. Ready, denied or concealed, missing, stale or redirected, and unavailable
readings stay distinct. Uncertain delivery freezes the full terms/facts command and key; a definite refusal can
return through explicit repair and re-review, and a timeout cannot. Stale metadata refreshes without discarding the
draft, and key conflicts require explicit review before a new confirmation.
The native API validates the submitted command. An uncertain retry reaches that same native idempotency path
without replacing its payload or key after a metadata change. Complete-item review visits admitted holders and their
structured parts; one confirmation uses one create command and its exact-ID current read.
Creation eligibility is the current Global Context `subject.create` observation on that existing parent. A readable
series, later relation transport, or the future UUID cannot confer creation, membership proposal, or selection. Guest
is session-derived. Admitted Screen types, public targets and series context stay readable when creation is
unavailable. Commands reauthorize at execution.

Screen identity creation uses the shared current parent `subject.create` observation, independent of series
context and later relation commands.

### Create a Screen identity

- Touches: one current Global Context `subject.create` observation, admitted Movie, Series, Season or Episode descriptors, optional series context, one sealed create command, and one exact returned-identity read.
- Bound: reuse the existing parent action observation, independently bounded definitions, and existing target/suggestion readers; no permission request per field or suggested identity, history scan, or polling. Retain existing field, statement, qualifier, serialized-command, and held-retry caps.
- Growth check: hold one Screen type, one optional series context, and one create command fixed while unrelated subjects, grants, and relation histories grow; charge native authority preparation with the existing Screen create fixture.

Initial Screen metadata retry replaces the failure with a pending status, keeps one read in flight, and
preserves the Retry action on another failure; successful keyboard recovery orients to the creation heading
only while focus intent survives movement, pointer use and caller retirement.

Corrections compose the common multi-field editor and qualified relation editor. Unchanged fields and unedited
languages, qualifiers and references survive; each changed scalar field has its own result and retry key. A
submitted proposal is still awaiting review and selection, and review follows the exact returned candidate ID.
Creators, cast roles and part relations keep their emitted slot semantics. Existing original-text/licence and
multilingual-terms editors remain distinct companions; a `schema:name` candidate cannot replace the term map.
The terms entry uses the shared native writer and reports its actual availability, refusal and conflict outcomes.
Ordinary forms send no ingestion Source metadata and confer no prose, cover or other reuse rights.

Original long descriptions are contributed through the existing authored-document editor after creation.
Classification facts may be entered at creation when emitted. Correction reuses the shared item-value
classification control for those emitted fields, with independent drafts and explicit candidate
decision/selection. No substitute writer or Concept seed is supplied.

### Editing initial facts and qualifiers

Screen creation resolves submitted assertion indices to stable row and nested-part identities, links only
supported value, qualifier and citation controls with human field labels, and preserves sibling assertions
and citation groups when correcting; a blank citation remains editable until explicitly removed, unknown
addresses remain technical details and uncertain commands stay sealed across metadata recovery.

A keyboard-added initial assertion focuses that row's primary value control after admission; pointer additions leave focus at Add.
Screen creation confirms removal of an unsent initial fact containing a value, meaningful qualifier or
citation content; Cancel restores trigger focus and preserves the complete row, while removal focuses the
next usable control or a preceding survivor and obeys the current draft lock.
Screen creation confirms populated qualifier removal by stable part identity; Cancel or Escape retains
picker summaries and restores the trigger, while confirmation focuses the next qualifier, a preceding
qualifier or the parent control, in that order, and obeys current command locks.
Screen citation removal confirms populated URLs by stable part identity, preserves the complete draft on
Cancel or Escape, and focuses the next citation, a preceding citation or a parent control after
confirmation; blank citations remain editable until explicit removal and current command locks apply to open confirmations.

Existing Screen correction reloads retire the public reading before transport starts. Only a fresh matching
result restores public fields and proposal admission; mounted private corrections retain their drafts and
exact sealed retries, while callbacks from the preceding reading stay retired after equal-subject recovery.

## Screen classification correction

On an existing Movie, TVSeries, TVSeason or Episode, the Screen profile offers only classification properties admitted
by that subject's current emitted type. The existing classification controls coordinate the complete changed set,
allow deliberate independent copies of complete citation groups, and propose each holder separately. Editing one
holder leaves its siblings and their outcomes intact. Candidate acceptance and selection remain explicit native
decisions. After selection, the exact current subject read updates both the classification values and the Screen
profile reader through its existing observe path; a proposal alone does not change current values.

Screen classification correction binds the same opt-in changed-set review and evidence reuse coordinator as
Character. Album and Manga writers that share the field control keep immediate per-field confirmation.

Appearances and credits are statements on the selected existing work. The existing relation editor retains separate
emitted properties, the native `wdt:P453` character qualifier and exact target/key slots, credited names, roles,
order and citations. Choose `schema:character` for an appearance, `wdt:P161` for an acting credit or `wdt:P725`
for a voice performance when admitted by the work. Use a dedicated role when available. Otherwise specify a
detailed role on `schema:contributor`. Add the contribution language, part, team and dates only to the
statement they describe. A release-specific job belongs on that release.
Choosing another work never copies credits. Existing native candidate decisions, adoption, disclosure and
source-or-consent behavior remain authoritative. Invalid input, stale metadata, denial and unavailability retain
drafts. Uncertain requests freeze the original body and key for retry; changing metadata or session state hides
the retained workspace until it can be read again.

## Screen correction visit and return

Selected Screen readings retain their native Context and Realm for inspection and return; non-Global
correction is read-only, and a named Global choice starts a fresh correction admission.
Mounted acceptance follows the installed route from the public overview, treats each A/B/A admission as a fresh
read, and returns through the public reader before restoring exact occurrence focus. Installed canonical slug redirects
retain Realm and visit intent; changed exact occurrences and spoiler-withheld evidence retire the old inspection.

On a read-only correction visit, the selected view details expose the entry ID, Context, optional Realm and
effective Definition release. Citations stay with their exact assertion. If the selected read fails, a valid
overview return remains available alongside retry and the separate Global route. Invalid source addresses
supply no return. See [how the credit and correction target can differ](../../research/product-visits/correctioncontext.md).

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
Screen/Subject/Definition requests including the initial overview. TVSeries and TVSeason overviews add the bounded
[episode reads](#screen-episode-reader-cost) per admission. The correction session adds no episode read.
Existing signed-in correction advice and any deliberate candidate comparison remain with their current owners.
A candidate page keeps its native `limit: 20`. No Screen entry adds per-row hydration or automatic refill.

An exact visit is admitted only when the statement ID, holder ID and property still occur together in the fresh
reading. Equal values remain separate statements. Current rank, qualifiers and each reference group render with
released field labels and the existing `CandidateValue`; the full association, including links and accessible text,
stays behind its spoiler gate. Missing, changed, withheld or concealed evidence retires its old action without
exposing its former identity. Returning carries only the bounded locator, then reloads the public overview and focuses
the surviving exact statement, current correction entry or reader heading. Pointer movement, focus/key interaction,
source/caller replacement or another return intent cancels pending focus. The Screen episode visit still owns its
membership locator, cursor and return focus; correction return does not settle or focus an episode visit.

Screen correction also retains only private editor holders across refusal, including concealment; only a
fresh matching read restores identity, selected evidence, nested editors and explicit sealed retries.
