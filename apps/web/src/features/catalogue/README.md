# Catalogue creation

## Returning to a recovered proposal

[My withdrawn proposals](../../routes/my/withdrawn-proposals.tsx) opens from Encyclopedia, the withdrawal
receipt or Account settings. The signed-in author sees the first page after the current reader and
credential are available. No background prefetch, directory search or public candidate read supplies it.
Lead with the Subject, field and restore deadline. Keep the short proposal reference beside the field
for matching a withdrawal receipt. Group the exact Subject, property and proposal IDs in the details.
A restoration must address the same candidate that the person reviewed.
The restore receipt settles the original command even if the follow-up read fails. Only a current, visible
candidate on that same reader and address can offer a return. One separate Subject and Global Context action
read checks `subject.list_candidates` for the exact editor link. The editor reads the candidate again.
Checking availability retires old links before reading again. A missing Subject suppresses both links.
The recovery window and public selection remain native decisions.

## Encyclopedia

Discover opens [the encyclopedia](../../routes/catalogue/index.tsx) on desktop and phone. Its
[public directory](../pages/home-catalogue.tsx) reuses the list definitions on Home. A title-only group
has a linked heading and compact list of admitted destinations. Artwork, comparison facts, maps, Library
controls and continuation keep the full TypeList presentation. A heading opens its full list at the
beginning. Next page follows the supplied cursor. The full list shows its configured order.

Find an entry in the **Encyclopedia** scope in the site header. The [lookup](../../search/header-search/subject-lookup.ts)
uses Search's bounded Subject suggestions. The entire response must pass identity, label and summary
checks before any option is available. Equal titles keep separate IDs, type labels and recorded years.
Choose a result with a tap or the arrow keys and Enter. A guest opens the exact Subject directly.
A signed-in reader first gets **Read entry**, discussion, changes, sources and proposal review alongside
the citation and name checks. Each destination reads the Subject again and checks current permissions.

Browser Back from an entry returns to the chosen link on that directory visit unless the reader has
moved focus. The return keeps only the identity and display text in memory for the same reader and
history entry. Editing the query retires the selected actions and preserves the two review lists.
Each listed entry has its own recheck and removal controls. Removing the final entry returns focus
to the lookup. A value explanation links once to Sources, preserving an exact field when available.
A missing decision on a review page says nothing about rejection or publication.

Removing the scope opens a blank global draft. **Search REZICS** with text, or Enter without a selected
option, opens localized Search with the literal query alone. This works after an empty or failed
lookup and when the text exceeds the suggestion limit but fits a search query. Typing alone never
saves a query or changes the address.

A field in the released guide opens in the same tab. A pinned field shows its constraints before the links
to current definitions.

The import queue reads one provider, status and resolved Context. It covers suggestions from that source.
History records past events. An editor who wants to decide an outstanding proposal opens the current proposal
reader for that entry. A decision and a change to the public selection are separate actions.

### A first citation

Choose an entry and select **Find citation tasks for this entry**. The signed-in reader can keep up to three
entries in this tab. Each explicit request uses one current [correction editor read](statement-edit-application.ts)
for the chosen Subject, its active definitions and a single batch of Subject and Global Context actions. The
[task list](encyclopedia-citation-actions.ts) returns up to three fields from that reading. Search contributes
only the selected identity. No per-field requests, background scans or browser storage are involved.

Each field has one disclosed top-ranked scalar statement with a known value, no qualifiers and an explicitly
empty citation array. The [native projection](../../../../../services/kernel/src/semantic/core/item-projection.ts)
maps every citation on that statement. Fields subject to source or consent rules stay outside this list.
An empty result describes this limited selection. It says nothing about other statements, provider evidence
or the completeness of translations. The Subject reader can omit terms whose sources are withheld.

**Why this value** opens the exact Global statement. **Propose correction** appears with current proposal
authority and seeds the ordinary correction editor with that statement. Both open in new tabs. Check the
evidence there, add a citation and return to this tab to check again. Review and public selection remain
separate decisions. Reloading an uncited source allows the missing citation in the original reading only.
Submission still requires the complete native proposal validation.

Rechecking replaces the old links before the read starts. A failure leaves an individual retry. Removal,
page departure or reader replacement retires pending results. A changed or concealed statement cannot seed
another correction under the original address.

### Compare names

Choose an entry and select **Compare names for this entry**. A signed-in reader can keep up to three entries
in this tab, separately from citation tasks. Each request uses the existing [Terms reads](subject-terms-actions.ts)
for the exact Subject and current reader's editing access. The [comparison](encyclopedia-label-read.ts) shows
the name under the exact interface language tag, up to three aliases under that tag and up to three names
under other tags. Each spelling retains its role and language. Only the address may use a fallback title.

An unseen name may have restricted support. A sparse reading says which names were visible. An unavailable
reading clears that row and offers a retry. **Edit the name** opens the current [Terms editor](subject-terms-page.tsx)
in a new tab with this language selected and Name first. The link requires current Terms authority and carries
no draft or patch. The editor rereads the Subject and checks access again. Verified profiles open their account.

Return here to check again after editing. **Reviewed this visit** is a reversible reminder for this reading
only. It submits nothing. Rechecking clears the mark and prior links before loading. [Both lists](encyclopedia-tasks.tsx)
discard removed rows, ignore late responses and clear on page departure or reader replacement.

## Finding a public entry

[Cite](cite/find.ts) and [Compare](subject-comparison/lookup.ts) use one [input parser](entry-lookup.ts)
before asking for suggestions. It accepts exact Subject IDs and local or canonical REZICS overview links
with no scope or a single explicit Global Context. Only the ID reaches the anonymous page reader. Reject
foreign, malformed and scoped links locally. A rejected reference never becomes a title query.
Explain the correction through the [picker](../../../../../packages/ui/docs/identity.md#entity-picker).
A failed request keeps its retry action.

A name uses up to 64 code points and returns up to eight suggestions. Cite keeps the
[Subject picker](../../subject/choice-search.ts) and its Edition or Recording filter. Compare keeps
[Header Search](../../search/header-search/subject-lookup.ts) and its public summaries. Each choice
still needs a current anonymous reading of the selected ID.

The [Catalogue ISBN reader](../../books/catalogue/isbn-intake.ts) normalizes a checked number before
lookup. Keep the format, language and ISBN alongside each disclosed edition. Incomplete coverage
leaves a warning on multiple choices and cannot establish a sole match or an empty result. Cite skips
ISBN reads in Recording mode. One result still requires a deliberate choice. Never prefetch every match.

## Comparing two entries

The [Compare page](subject-comparison/page.tsx) opens at `/catalogue/compare` with two empty
[choices](subject-comparison/setup.tsx). Each uses the shared EntityPicker and the same
[lookup](subject-comparison/lookup.ts) as the page’s replacement dialog.

A selected ID opens one anonymous preview with up to four visible fields. Keep short identifiers
through confirmation for indistinguishable names. A direct `left` or `right` alone opens the same
preview in that position. Omitted fields can be filled in, invalid links get a fresh start, and
equal IDs require an explicit change. Picker drafts and previews live only within the active visit.
Suspension retires previews and returning checks each selected ID again. The final **Compare entries**
action always reads both records afresh. Only an admitted pair may publish a link.
Choose **Compare** in the header to start a new comparison. Invalid or unavailable pairs also
offer a new comparison beside the recovery action.

**Compare with another entry** opens on an ordinary Subject overview. Pick an entry by name,
site link or exact ID. Both [page reads](subject-comparison/query.ts) must still return the selected
Subjects in the same Global or Realm Context. Replacing the selection, closing the panel or retiring
the page or viewer clears the comparison. Account, Board and embedded pages have no comparison entry.

The [comparison](subject-comparison/projection.ts) uses the disclosed, top-ranked statements and linked
Subjects in those two readings. A shared target keeps each role, position and statement. Equal names
on distinct IDs receive separate identifiers. Text retains its language, dates retain precision and
calendar, and quantities retain units and bounds. A one-sided row describes only these readings.
Relation previews can be incomplete. Spoilers, inaccessible targets, unsupported values and fields
without a disclosed label stay out. Each side is limited to 512 facts and 512 KiB.

**Open comparison** takes an admitted Global pair to the same page.
The shared [address](subject-comparison/address.ts) carries two distinct, ordered Subject IDs and an optional
view (`shared`, `different` or `single`). A Realm reading supplies no public sharing decision. Keep
it inline and reject scoped, duplicate or unexpected parameters on the Global route. Picker text,
evidence, viewer details and results stay out of this address. **Copy link** includes the selected view.

### Comparing stories

[Find a story for me and Routes and endings](subject-comparison/endings/README.md) start with
`story=find` or `story=routes`. Both accept the public Subject IDs above. Omit the ordinary fact view
and requirements on these visits. Reader-supplied guides, preferences, checklists and disclosure
choices stay out of the address and the public comparison export.

### Choosing editions and software

An edition shopper needs the right binding **and** the right translator. The differences filter
alone hides a shared translator. For a public pair containing an edition, software application or
software release, [Requirements](subject-comparison/requirements-editor.tsx) offers relevant fields
from each pinned type. Compare a field or request one of its visible values. Keep both sides and all
their occurrences in the selected fields, including unknowns. A field with no public values on
either side can still be reviewed. Returning to the previous filter clears the requirements.

The [requirements reading](subject-comparison/requirements.ts) aligns by property first. A shared
target in a different role cannot satisfy a request. Count a requested value once per side, even if
several statements show the same platform in different markets. Show each statement’s conditions
and explanation separately. Other values stay visible. A count describes visible matches only.
Check application and release licences separately. A version belongs to its release, a client link
identifies a service and a distribution link identifies a listing. Components, manuals and release
notes can help answer feature questions. None of those links proves system compatibility.

The optional `needs` parameter requires a distinct pair. Use unique hyphen-separated
[field codes](subject-comparison/address.ts) with an optional dot and the SHA-256 hex digest of the
JSON pair of property ID and native comparison key. The digest makes a stable, bounded selector
across swaps and locale changes. Choices are public. A known value can be checked against the digest.
Keep picker drafts and cached values out of the link. A digest absent from both current readings remains unresolved until the reader changes the
requirement or returns to a matching pair. Preserve the underlying view for the way back.

Filtering and previewing an open pair do no new reads. The first missing field now needs a row even with zero
facts. Examine the same two bounded projections for a fixed set of fields in catalogue order.
Hash each distinct option synchronously within the reading, never in an asynchronous selection
callback. Keep at most one selector per field and at most one row per field. The
[stories](../../stories/catalogue/work-relationships/subject-comparison.stories.tsx) reuse the
book and software fixtures, including two releases with the same title.

#### Evidence behind the choice

- [Open Library Search API](https://openlibrary.org/dev/docs/api/search) distinguishes a preferred
  language from a language restriction. The
  [edition subquery](https://github.com/internetarchive/openlibrary/blob/dba9e7e017cbc072ba1a95f9f6e66e9f89d6700c/openlibrary/plugins/worksearch/schemes/works.py)
  ([AGPL v3](https://github.com/internetarchive/openlibrary/blob/dba9e7e017cbc072ba1a95f9f6e66e9f89d6700c/LICENSE))
  applies compatible field constraints to the same edition. Keep requested values together on each
  exact record here. Never combine the language of one edition with another’s binding.
- [AlternativeTo’s GIMP alternatives](https://alternativeto.net/software/gimp/) separates task
  categories and licence choices. Its platform list for Krita mixes operating systems and stores.
  Take the reader’s criteria seriously, keep distribution separate and leave popularity out of the
  decision. The indexed page supplied this evidence. Live interaction was unavailable.
- [F-Droid’s client entry](https://f-droid.org/en/packages/org.fdroid.fdroid/) groups architecture,
  Android minimum, source and permissions by version on desktop and phone. Keep version-specific
  evidence attached to the release. REZICS cannot derive a supported system from a filename, or
  installation readiness from a listing.

### Comparing edition contents

When both anonymous Global readings identify released editions, [Chapters](subject-comparison/edition-panels.tsx)
uses the [literary comparison](literary-reader/README.md#finding-and-comparing-editions) independently
of the Details filter. Each edition must admit its own forward chapter relation at its release.
Use the same anonymous client scope as the pair, even in a signed-in browser. The [read](../../books/reader/subject-contents-read.ts)
restricts this mode to direct Global catalogue placements at spoiler level zero. No work membership,
hosted publication, body or additional right follows from comparing these IDs.

The first match beyond the eight-entry window needs one continuation on that side. Reuse the
[bounded search](../../../../../services/kernel/src/semantic/chapter-discovery.md#bounded-continuation)
and its preparation checkpoints. Each reveal regroups the displayed placements in linear time and
space. Index the pair’s bounded statement previews by statement ID for **Show sources**. Offer a
current explanation only for a matching holder, assertion and target. A missing preview cannot
remove a placement or supply a citation. Back rechecks the pair and indexes before restoring the
selected placement or source. Keep the cursor and display order local to the history entry.
[Why a shorter edition can list more material](../../../../../docs/research/product-visits/toccompare.md)

#### Following a split chapter

In **Chapters**, choose **Select chapters**. Mark one to four entries per edition, using
**Show more** independently. **Review** keeps them in selection order. Switch either side
while holding the other fixed. The first choice on each side starts the comparison.
**Compare chapter records** opens those two Chapter IDs. When both placements point to
one Chapter, each still has its own **Open entry** link. Check the placement there for
**Read online** and its language. From the Reader, use browser Back once for the Chapter
and again for the selected pair. The Chapter and [Reader](../../books/reader/contents.md)
check publication and access. See the
[worked split and page boundary](../../../../../docs/research/product-visits/editiondesk.md).

[Choices](literary-reader/edition-selection.ts) belong to this visit. They carry no assertion
of equivalence. Editing retains the group. Clearing discards it. Keep them out of the public
URL and Details export. The existing history return keeps only coordinates and display
choices for the exact session, route, ordered pair and releases. Browser Back rereads
the pair. The [selection view](literary-reader/edition-reference.tsx) requires a current
holder, placement statement and Chapter for every destination. Never replace a lost entry
with its neighbour. Edit to remove it or restart from the directory.

A split spanning entries eight and nine needs two windows on one side. Reuse the loaded
indexes while choosing. On return from review, read the first window per edition and reopen
each distinct additional selected cursor through the same anonymous chapter search. Returning
from a source in the picker opens that placement’s window instead. At most eight extra
windows can be selected. Each holds at most eight placements and retains the ordinary
preparation checkpoints. No intervening pages or chapter bodies are needed. The group covers
only selected occurrences, even if no further catalogue page is available.

#### Keep the reading order

Open [Reading plan](literary-reader/edition-plan.tsx) under the selected chapters.
With two choices, start on the left and move either step to change the order. With
more, **Active pair (2)** keeps the current left and right entries, in that order.
**All selected** starts in the order you chose them. Move any step up or down without
changing which entries you are comparing. Browser Back restores the group
and its order. Adding or removing a selection starts a new plan.

For [two entries printed as 3](../../../../../docs/research/product-visits/groupplan.md),
the order can matter even when one of them has the same Chapter ID as the other
edition’s entry. Keep each distinct placement. The [review](literary-reader/edition-plan-read.ts)
reads the exact public windows when the plan opens, on a scope change and again before
each download or private save. Each pass makes one request per distinct holder and
cursor, at most eight windows of eight entries. A preparation response,
interruption or missing, changed or ambiguous entry stops delivery. Retry or correct
the selection. Never substitute by position or skip a stop.

The [Lists handoff](../../library/collections/README.md#chapter-plans) takes only the ordered
Context, holder, placement statement and Chapter coordinates for the file. A signed-in
reader can also name and create a private list if admitted. Lists checks its own
permissions and destinations. After **Review plan**, matching labels have distinct
statement IDs. Use **Show chapter titles** on the saved list to distinguish
identical numbers. No reading progress or text is needed.

### Taking away a comparison

**Export** appears only for the admitted pair on the standalone page. The [table and text](subject-comparison/reading.ts)
use the same ordered rows, localized labels and per-statement explanation destinations. The
[plain text](subject-comparison/text.ts) identifies both entries, the active view and when the reader
prepared it. Each occurrence keeps its side, language and displayed notes, including distinct roles for
the same linked entry. A missing side or empty view preserves the table’s uncertainty. Numbered links
open current explanations. They carry the statement address alone, with no source payload or viewer data.

Opening the [preview](subject-comparison/export.tsx) formats the admitted reading in memory. It needs
no additional read and keeps no server or browser history. The work stays within the two existing
projection bounds, with at most one explanation link per displayed occurrence. Copy and download use the
same text. If either fails the text stays available for manual selection. Closing the preview, leaving
the reading or changing the pair or view retires it. The downloaded file is under the reader’s control.

Entry, Back, retry, resuming the document and returning from **Why this value** each request the two
current overviews in parallel. Global rows use anonymous admission even for members. Suggestions and
value inspections retain their own reader checks. **Change** keeps the opposite column and view,
then admits the new pair before pushing its address. **Swap** makes the same check in reverse order.
Cancel preserves the old reading. Filter the two
bounded projections in memory. Switching views replaces the URL without reading again. If either
entry fails, retire the whole result including its titles, links and copy action.

**Show sources** exposes a **Why this value** link for each displayed occurrence. Closing the dialog
restores focus to that Subject, property and statement if still shown. Otherwise the view selector,
requirements editor button or overview picker receives focus. Try the [direct editions and music examples](../../stories/catalogue/work-relationships/subject-comparison.stories.tsx)
for a filtered arrival, two different roles and a return to a specific credit.

### Export a comparison

A trusted Bun host in this workspace can call [`exportComparison`](subject-comparison/sdk.ts)
without opening Web or generating its translations. Pin the Kernel and public Web origins, a
[Web locale](../../../project.inlang/settings.json) and the approved ordered pair. Accept
only the [public comparison fields](subject-comparison/address.ts) from the selection.

```ts
import { exportComparison } from './subject-comparison/sdk.ts';

const selection = { left, right, needs: 'format-language-translator' };
const host = { kernelOrigin, webOrigin, locale: 'en', signal };
const preview = await exportComparison(selection, host);
if (preview.status === 'ready' && (await reviewWithReader(preview.text))) {
  const current = await exportComparison(selection, { ...host, review: preview.review });
  if (current.status === 'ready') showReviewedText(current.text);
}
```

Each call makes two concurrent [anonymous Global reads](public-overview.ts) via `pages.read` under one 15-second
deadline. The shared [projection](subject-comparison/projection.ts) keeps the same limits of
512 facts and 512 KiB per side. A missing field stays unknown. An unavailable entry, redirect,
account, Realm or oversized reading withholds the whole pair. The host receives the displayed
text, ordered IDs and revisions, and a review receipt. The operation stores nothing and grants
no permission to write or share a file.

Keep the receipt with the approved selection. Passing it back repeats the reads and checks
the origin, revisions, releases and exact text at the original preparation time. A linked name
can change even when both entry revisions stay fixed. On `changed`, start a new preview and
review it. On `invalid`, correct the selection or host inputs. On `unavailable` or `cancelled`,
retry the pair when appropriate. Never substitute a cached side. Only `ready` returns text.

## Choosing a fact to correct

Keep the public work, volume or release and its context visible when choosing a correction. A Realm book
visits the literary editor with its own return address. Opening Global starts a separate read. The release
page requests correction access on demand for the same Global subject, type, revision and definitions.
A mismatch before editing requires a fresh release read. A change of reader or target ends that access.

In the literary editor, open **Published values and sources** to choose an estimate by its disclosed
quantity. Equal amounts keep their numbered positions. **Inspect original assertion** checks the selected
statement again before showing its qualifiers and citations. Choosing a different statement clears the
previous evidence. See [Count Sources](../../stories/catalogue/literary-works/catalogue-literary-profile.stories.tsx).

Use `CorrectionSubject` for one linked identity in a correction header. `WorkIdentity` and
`SubjectEditHeading` share the public cover, title and type. Only the current matching summary can
supply artwork. Keep inspection details separate from the name, and keep the name independent of the
proposal. In a mixed form, show current facts before unfilled fields. Keep any stronger edition or
identifier ordering and never reorder a field because someone opened a draft.

In the indexed facts editor, keep public statements, targeted fields and drafts in place. For three or
more fields, offer unstated choices through [Add a field](subject-edit-layout.tsx). Search by translated
name or property and keep the current editor mounted. A permitted choice starts a private draft.
Otherwise reveal the row for inspection or sign-in. Keep it reachable after removing the draft.
Preserve the dedicated release and identifier layouts and all recovery messages. See
[Add Missing Field](../../stories/catalogue/literary-works/catalogue-literary-profile.stories.tsx).

A signed-out reader can check the same published subject, current value and citations before choosing
the usual correction action. Link that action to sign-in in its normal place. Read public evidence without
viewer advice or a private draft. Keep scoped public visits intact. For direct edits, carry the exact field
and selected statement. Bare profile routes can instead restore a public field by fragment after the fields
load, unless the reader has moved on. A fragment is only for orientation. Recheck authority and the current
value in the returned session before opening a proposal. Never submit from the return address.

For game, add-on and screen workspaces, keep the same task rows and order across sessions.
A guest follows the chosen row to sign-in. After the authenticated read, return focus to the matching
disclosure without opening a draft. Keep the full visit query for validation. Only the known task fragment
is local to the interface. In the game platform list, preserve separate actions and citations for each
selected platform. Named targets carry their exact IDs under the resource menu.

The field chooser searches localized names and property codes only within the admitted form. Choosing a
result opens its enclosing disclosure and focuses its heading without replacing the route. A manga volume
leads with existing publication facts. Inspect membership and creator evidence separately.

A field with one selected statement on arrival opens that exact statement directly. Multiple selections
retain their numbered evidence and require an explicit choice. When a refresh removes the chosen source,
keep correction unavailable until the editor chooses its replacement, even after an intervening empty read.
Adding another value remains a separate action for fields that allow it. Empty editable fields offer the
action immediately. Once editing starts, the comparison distinguishes an absent baseline from an assertion
that explicitly has no value.

For character classifications, show the names beside numbered choices when available. A proposal for
another target in a separately keyed relationship keeps the original selection. Compare with the
chosen starting evidence before submission. Keep the current selection available inside the editor.
An empty target needs a choice before submission. A changed field can open the shared review directly
beside the discard action. In the result, show the submitted value beside the current source if
their targets differ. The resulting proposal compares only its own target and role.

Display supported dates at their recorded precision in the reading language. The editor keeps the signed
year in the statement and accepts the ordinary unsigned form for positive years. Keep each source group
with its assertion. Expose known property codes on demand and show an unknown code where the name would be.
An included change can open the batch comparison from its field. Returning to edit closes that comparison.
The results board links back to each available draft and flags uncertain delivery before replay.

Book publication actions belong to the signed-in literary editor. Reading placements is optional and limited
to the book’s partition. A known Realm destination can be checked independently. Only the prepared publication
controls can confirm a change or retry an uncertain command.

## Add-on creation from a work

A supplied work is a suggestion. Show it before the initial name and allow creation without it.
Using it and searching for another work share the same exact target and current release checks.
Only an explicit, checked choice contributes a base statement. Failure leaves the draft intact.
Keep the checked work, evidence and original suggestion distinct through review and removal.
The fixed add-on Type is inspectable. The base statement can be reopened from review.

## Catalogue reading and creation decisions

Open a reference or evidence panel to check the exact address behind a name. Use
[`IdentifierDetail`](../../resource-identifier.tsx) in a details list. In game and music evidence,
[`StatementEvidenceDetails`](statement-evidence-details.tsx) pairs the statement with the release
that accepted it and keeps its recorded rank. Show each address once in that panel. Keep copy controls
outside action links and disclosure triggers. Published identifiers, units and licence names stay readable.

When adding an edition, show the selected work and its cover with `CorrectionSubject`.
Keep the link to existing editions beside the choice. Put identifiers and alternative names in
the identity details. Explain access when a decision, pending check or recovery needs attention.

Use `CatalogueNameFields` for the first name and translations. Start with the name when the
language is supplied. For an additional translation, lead with the language and retain a stable
address for the row. The localized language menu offers shortcuts. A contributor can still enter
any supported language tag directly. Changing a tag never translates text or changes the site locale.
Owners keep their validation, identity checks, review and submission state.

A release can occur more than once in one relation list. Keep each assertion and return link independent.
For repeated titles, distinguish different releases from separate assertions about the same release.
Only use readable, unspoiled peers for hints. Show the source or rules when useful and use a short,
copyable reference for any remaining ambiguity. Keep the full evidence with its assertion.

When the surrounding creation form already names a property, pass `heading="parent"` to
`StatementFields`. The editor supplies the guidance and fields. Keep one legend per citation group
and show its number when several groups need distinguishing.

Decision: Screen profile and episode continuation construct through the Semantic-owned reading application (`screen-reading-application.tsx`). Navigation descriptors in `screen-episode-reader/navigation.ts` are dependency-free values. Search installs the page-value, spoiler, href and visit-return port at `OverviewRoot` and `ScreenReadingBoundary`.

Decision: episode ordering uses only an admitted `schema:isPartOf` `schema:position` qualifier; source episode number, work kind and completion stay separate, and the historical recording remains unchanged with position unadmitted.

Music context, catalogue file and Concept creation use `creation-host/use-creation-host.tsx`
for the mounted metadata reading, last good release, retained term/fact types, archived choices,
refresh exclusion and review revision. Profiles retain native preparation, commands, field admission
and labels. `CreateSubjectForm` remains the term editor and review/command authority.

Creation receipts identify the subject by its submitted name, even when the reader is unavailable.
`CreatedSubjectIdentity` uses the frozen submission and the acknowledged ID. Show the compact
reference for inspection and exact copy. Links and further commands always use the complete ID.
When adding an edition the header identifies the existing work. The relation field repeats its
title and only needs the ID as a fallback for an unlabelled work.

New empty date fields show the Gregorian calendar when the active property accepts it. Editing a
date keeps the selected calendar, including a deliberately cleared selection. Opening a supplied
record never fills in missing calendar data.

Decision: a refresh attempt retires review authority even if recovery returns the same digest;
archived choices remain available during a failed refresh so retained drafts can be recovered explicitly.
The existing `useCatalogueLifetime` boundary fences reader/address replacement without another observer.
Concept owns classification return and leave confirmation; file hash/codec explanations remain profile notices.
The shared statement summary projects values through `PartValue`, preserves evidence order, and renders
translated normal, preferred or deprecated rank meanings without reconstructing command operands.

Album, Character, People, Literary, Screen, Addon, publication and changed-fact reviews adopt
`statement-summary.tsx` directly within the catalogue UI boundary. Lead with the released labels on the main assertion, ordered qualifiers and each original
reference group, including empty groups. Keep names and dates in the proposed column when a person picked
a new target. Never use draft labels as current facts or as command operands. `PartValue` owns value states,
time precision, calendars and uncertainty. Missing labels retain their property identifiers. Keep exact
field IDs and normal rank in the technical disclosure. Keep preferred and deprecated ranks visible. Each reference value is labelled by its own citation number and disclosed field in
that review. Only the caller's value renderer supplies links, even when a source title looks like a URL.
Consumers retain their profile headings, admission notices, related labels and exact
field-return controls. Album and Character still apply `creationStatement` before rendering; changed-fact
review projects the current native rank separately so deprecated assertions remain deprecated without changing
editable operands. Current and proposed assertions remain independent, with an explicit absent baseline.
Review is a projection of the caller's captured draft: it neither prepares commands nor renews caller authority.

### Recording an album

Choose Album in the subject directory to open `/catalogue/album`. The existing-subject lookup opens
the entered title in another tab. Data language describes the title and aliases. Album language is a
separate fact. Artist, release date, genre and album language are shortcuts into the same released
field chooser. Show a shortcut only while the field is available, including repeated artists.
An empty editor makes no statements. Tracks and individual releases have their own identities.

A release date retains the chosen precision and calendar. Expanding the time options exposes offsets
and uncertainty, and the closed summary keeps any entered values visible. Each credit retains the
chosen artist and role names in the editor for as long as the corresponding targets survive.
Review presents those names, the submitted sources and each exact editing destination. It groups
technical identifiers and ordinary ranks in one disclosure. The native command contains only the
submitted terms and statements. Refreshing definitions, revising values or leaving review retires
the previous approval to send.

Only explicit confirmation can send a reviewed album. An uncertain response keeps the same item and
key for retry. Preserve a known validation reason when a request is refused. A withdrawn field
remains inspectable until the contributor reconciles the draft. After success the confirmation uses
submitted credits and date alongside the created ID. Only the independent reader check supplies an
Open subject link. Retrying that read never sends another creation.

### Album editions

Album Editions keeps the composed released album facts independent of its native windows. Deliberate Next and
Previous reads retain at most eight previous exact addresses, one admitted page and one pending request; server
tokens stay opaque. Previous rereads its address instead of caching page bodies. A retryable continuation failure
marks the retained page and retries only the failed address; withheld and invalid reads clear rows and offer no
retry. Sparse windows retain native order, continuation and caught-up availability without refill or target
hydration. Source, session, locale, catalogue and Context retirement discard window history and fence late replies
without restoring focus. Mounted acceptance covers navigation, failure/retry, bounded history and retirement;
stories add only the ordinary paged, sparse and retry states at phone and desktop widths.

Decision: fewest tests pin user-visible publication behaviour and named-state stories only; the grant-controlled workspace is `/catalogue/definitions/publish`. The definition guide does not import kernel exposure; it shows the publication link as ordinary navigation, and the workspace remains the grant gate. Stories cover only review, build continuation, reconciliation and completed publication. Kernel `expansion.test.ts` remains the ten-Type and one-hundred-manifest measurement. The route imports workspace/actions public entries; session uses the existing definition-guide actions port; imported-document inspection stays off the release barrel. Native import preview and extension readback use the generated Kernel client, with a local typed seam until emission publishes those methods.

Recipe creation and correction also consume `StatementSummary` unchanged for ordinary assertions. Recipe keeps
its field meaning, exact term/row return and authored-document presentation local: the validated `DocumentBody`,
language and licence appear once per supplied side. Only a supplied proposed originality declaration is shown;
current readings do not infer historical originality. Local document evidence uses the same `PartValue` semantics
and retains property identifiers, fallback languages, ordered groups (including supplied empty groups) and rank.
Correction lists render the existing `recipeEvidenceChanges` current/next observations independently, including
replaced and removed groups, without claiming stable citation identities. Returning to a field retires unsent
review; explicit revised review uses sanitized evidence while an uncertain command retains its original operands.

Decision: Mounted Zone editor lifecycle is one session-owned intent against the current resource reading; the fewest tests pin Delete1/Restore2, save-then-lifecycle, repeated activation, uncertain replay and owner replacement on the actual route/editor. Helper fixtures do not establish a mounted native/browser pass. A replacement capture remounts the admitted editor on admission and session signature.
Decision: publication uses the generated native Kernel client and the existing catalogue session port. Release/source
imports publish immutable Release1 bodies; an installed versioned catalogue pin starts its native build, continues by
returned root, and activates against the separately read catalogue head. A missing artifact keeps its exact digest
visible. An uncertain command locks replacement imports and retains its original body and key for explicit replay.
Focused tests preserve current profile/route assertions and exercise native transport and mounted publication;
persona, ten-Type/hundred-manifest growth, installation, independent publication readback and held browser journeys
remain capability-row acceptance after product landing.

Reading319 receiving uses `catalogueEntries.quotations` as the navigation producer, including its bounded-address
unsupported result. Graph inspection keeps exact returns when admitted and offers an explicit general quotation
visit when the combined address exceeds that budget. Album stories consume the editor type from its exporting
view; Game stories construct statements against the generated native Subject read type. Existing interaction
assertions remain unchanged; one graph test pins the over-budget return behaviour.

The exported catalogue session port is server-only: publication handlers retain request/session preparation and
private response headers without admitting Cloudflare or server response APIs into the shared route client bundle.
Contribution lifecycle actions import only the server APIs used by their handlers; an unused server import must
not pull those APIs into the common Subject route client graph.
