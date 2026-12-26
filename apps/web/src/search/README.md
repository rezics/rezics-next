# Search interface

AppShell mounts one ShellSearch. On desktop its middle track centres the input independently of the sidebar.
The responsive shell serves its native GET field at both widths. While the client is loading a reader can
focus it, type and submit. A nonce-bound listener tracks whether composition is in progress without storing
text. On mount Search adopts the draft and focus on the same field and suppresses suggestions until the
composition ends. Root hydration removes the listener. After mount below 64rem a compact trigger opens that
field in a full-screen search surface. A primary list keeps its field in the header, with suggestions
above the visible rows. A replacement Zone header keeps the same search mount and draft.
After the local menu fits, the header measures the remaining space. A fitting field shows the actual scoped input
at every viewport width. A narrower slot gets an icon that opens a right-aligned composer on desktop. Either
entry opens the full-screen composer on phones. The header waits
for active search and keyboard focus to leave before switching layouts. Submitting a general search opens the localized results page in the same tab. Selecting a
suggestion with its own destination opens that destination directly. The originating page keeps its own
history entry, including its query, section and continuation.
On standalone Search, following a subject suggestion remembers the prefix and quick type in memory
for one return to the same reader and exact history entry. A new visit, another destination or a reader
change retires them. Returning does not open the composer, replay suggestions or change the applied query.

## Choosing a Subject

[Subject pickers](picker-suggestions.ts) in Studio, discussions, Library and Catalogue use the
[viewer’s native suggestion scope](../../../../services/kernel/src/search/scoped-suggestion.md).
A quotation can select a source admitted by the released `schema:about` targets and then a specific Edition. ISBN intake selects a Book.
Explicit Type and resource filters stay intact, including when general Search is closed.

## Draft, preview and submitted search

The header starts with suggestions and recent searches. Filters opens the full editor over the current page.
The text and filter forms are siblings. Enter in the query field submits the active form, including its
validation and composition guards. Close filters returns to suggestions. Dismissing the composer retains
the draft for this page and reader. Revert restores the initial values. Opening or closing the editor and
previewing a draft leave the URL and committed results alone.

Away from Search, opening Filters loads the editor code and reads options for the initial draft. This
request asks for at most one hit and discards its rows. Editing text does not repeat it. On Search the page
owns the draft and supplies its existing controls to the header, avoiding another read for the same fields.
**Preview** explicitly requests up to three matches for the current valid criteria. The server validates
the native response, bounds the rows and removes continuation and viewer actions. A preview skips the
definition release and facet batch. An edit, dismissal or reader change retires the preview. Distinct
query keys keep option, preview and page reads independent. Protected predicates use the same admission
at all three boundaries.

The results page owns the executed query, active constraints, result types, ordering, windows and sharing.
Lead with the query and its applied constraints. **Filters** opens a scrolling sidebar beside the results
on desktop or a bottom sheet on phones. Keep Apply in reach and carry an open draft across breakpoints.
Changing filters updates the draft until Apply. **Edit search** opens the header with this same draft and
returns focus to its button on dismissal.
The header editor's Search action also commits the current text. New criteria start at the first window.

The desktop form reserves one line in the header. The installed Maia InputGroup paints one border around
the query and details. At the default font size the closed pill measures 36 px including the border,
centred in a 40 px slot. The open panel has 18 px corners. Suggestions, recent queries and trending terms
use a 4 px inset, 14 px corners and a 36 px minimum row height. Frequent targets grow to at least 44 px
on coarse pointers and below 768 px. The input centre and header height stay fixed during expansion. Closing makes
the lower row inert, keeps it mounted for the exit transition and then releases it. Reduced-motion readers
get immediate opening and closing. The phone and advanced composers share the query field.
Query errors appear in the associated message, and buttons keep their own keyboard focus rings.
The query input and compact entry have no style transitions on dismissal.
Keyboard-activated suggestion Retry
restores that input when loading removes the action; the intent retires on close,
unmount, owner change, or a reader who has moved.

The advanced panel and phone composer contain keyboard focus, return it on dismissal and lock background
scrolling. Safe-area padding and the active visual viewport bound the surface while the fields or suggestions
scroll. The lock preserves scrollbar space. Closing removes viewport listeners and restores the field layout.
Query feedback stays inside the open panel. Crossing the compact breakpoint preserves the input and query.

Mixed results show **All** and up to three exact type links alongside ordering and Search options. The links
wrap before the tools on small screens. Reserve places for committed selections, then Book, Account and Person
when returned, then the remaining page order. **Other result types** reveals the remaining links in place,
including before hydration. A subject type such as Book includes subtypes. When Book is the only exact type
offered under that subject filter and its label is available in the current language, label the choices
**Include subtypes** and **Book only**. Distinguish the two conditions on the applied chips. These links change
the exact result types while leaving the subject filter in place. A single current destination has a check and
`aria-current`. Multiple selections stay visible together with no single current link.
If the metadata page lacks a selected type, keep its exact destination and show a numbered unavailable label.
The applied filter details retain the ID. Omit the group when only **All** would remain.

Each link replaces only the committed kinds and clears the hit cursor. Preserve all other Search fields, modified
clicks and the existing history and focus handoffs. Opening the disclosure makes no request. Use **Filters**
to combine types or request more metadata. The keyboard journey in `tests/search-constraint-identity.test.tsx`
covers the disclosure and exact selection. `tests/search-route-session-owner.test.tsx` covers multiple selections,
filter drafts and Back to the original cursor. Check Mixed Cards and More Kind Metadata under
Discover/Search/Results at 390 and 1280 pixels.

Result-kind traversal is keyed by the query, locale and initial discovery checkpoint (`as_of`); a changed checkpoint
starts a fresh traversal. Offer a return to the start when the reader has traversed the directory or reached
a continuation limit. A complete initial directory needs no restart. Mixed DiscoveryResults copy (unnamed-account fallback, verified-as text, empty and recovery
messages, and recovery actions) uses the region's supplied locale. DiscoveryKinds chrome, labels, progress and failure
text use the region's supplied locale. Authored Type labels keep their own language. Generated Search chrome and
invalid-input recovery copy follow the supplied page locale, with English as the fallback for an unsupported tag.
Global search accepts drafts up to 512 UTF-8 bytes; scoped inputs keep their existing 256 UTF-16-unit cap, and
typeahead keeps its independent 64-code-point prefix bound.

Settings owns the control for the browser's Search operators preference, which defaults to enabled.
New header text queries use that preference on routes that accept Search syntax. Committed queries, replayed
history and authored text presets carry their existing syntax. Structured route filters and scopes remain independent.
Ordinary prefixes keep their admitted suggestions in either mode. An operator expression skips the plain-text
prefix loader, and unsuccessful submission shows the shared grammar diagnosis beside the query.
Book catalogue types and Person can narrow a prefix on their own or within a Realm or Collection.
Send one filter containing the type and every scoped clause. Keep the verified resource as a direct
conjunct. Repeated types, unsupported types and fields the prefix operation cannot represent suppress
that read. The suggestion owner retires results when the type, scope or reader changes.

Native suggestion pages are admitted whole before BFF truncation or type-label enrichment; invalid native data is
dependency-unavailable, with no partial ready page. Header suggestion ownership follows query, locale, the full value of
the supplied SearchScope, the active loader and session observation; equivalent scope objects retain ownership. Locale,
scope or loader changes hide old results during render and retire their requests before selection. An unsettled session
or a change to its state, subject or
CSRF observation also retires results; a settled session reloads the retained draft, while isolated presenters without
a session observation use anonymous identity. Trending and header-suggestion retries stay manual: native Retry-After
disables retry until its minimum delay, without polling; session observations (including CSRF changes) and locale
changes retire prior suggestions and pending requests.
A successful manual retry keeps keyboard focus on Retry when that control remains, otherwise the first term or the named
trending region, using the request's currentness callback and without stealing focus if the reader moved away.
A keyboard Search result Retry that disappears while loading restores focus to that action when it remains, otherwise
the named results region of the same committed search, locale and session (unknown omitted as null; signed-out and
admitted subjects stay distinct; CSRF is not this owner), and leaves focus where the reader moved. The Search route
observes the mounted browser session for that owner. Committed identity is SearchPage's existing stateKey (Type, kinds,
facets, ranges, ordered languages, condition, sort, cursor and Realm browsing); unfinished Filters drafts are not that
identity.

Native Trending may repeat a query when distinct sources share a public label; `literalQuery` is the quoted display,
so a repeated query repeats that display, and each delivered `{query, display}` occurrence keeps its own row identity.
Response admission copies that escaping and the 256 UTF-8-byte label bound on the closed `{trendingSearches, next:null}`
envelope; it does not reimplement parseText, and a malformed page is unavailable as a whole.

Search result rows keep their matching evidence in the same list item as the title. Search uses the shared
`EmptyState` for empty results and recovery. The explanation is the live region, and retry, restart and sign-in
are independent controls. Search keeps the executed query and the availability and focus rules for those controls.
The Web [Retry-After parser](../kernel/retry-after.ts) and [wait hook](../kernel/use-retry-wait.ts) share the
minimum-delay behavior with other page reads.

Search outcomes use `ResultEmptyState` for admitted empty result pages. Search's configured Type Lists use the
same feedback and describe a sparse window when the route supplies a continuation destination. Zone scopes keep
their own location and cursor. A failed Type List section in a routed Zone retries the current address.

### Page analysis

Standalone Search offers [analysis of the current page](../../../../docs/entity-analysis.md#compare-a-page-of-results)
for an admitted list of Subjects. The [grouping view](result-analysis.tsx) and the row both
use [the same preview](work-context/facts.ts). Examine at most four date properties and three
values per property, and at most four displayed key facts. Build groups only when opened.
Grouping uses space linear in the current page. Sorting its groups costs at most O(n log n)
for n rows. The initial list shows five groups per breakdown. Expand the rest in place.

[Search return](search-window/result-return.ts) uses the ranked Subject link as the
destination for Back. The same entry can have several links inside the breakdown.
See [shared author and genre examples](../stories/discover/search/result-components.stories.tsx)
and [homonyms](../stories/discover/search/search-work-context.stories.tsx).

### Catalogue presentation

`CatalogueFilterForm` submits a GET from committed field values. Use [GetChoiceField](get-choice-field.tsx) for
fixed choices in these forms. Its HTML select supports visits without JavaScript. When scripts attach, the
shared choice trigger inherits the browser's draft and focus. Both paths read the same options. The caller
supplies the cursor-free action, committed visit key, labels, options and any hidden criteria. Changing
that key replaces the draft after Apply or history traversal. Use distinct active field names and omit position
fields such as `page` and `cursor` from the form. The route owns validation, fixed scopes and clear-filter addresses.
In the public Collection directory, the presentation picker submits a listed kind. A custom kind uses a
text field with the same name. Only the hydrated picker can switch between these inputs. The GET always
contains one kind, the directory order and the admitted curator and Subject criteria. The directory
selection callback validates those values and commits a cursor-free address. Continuation carries
that committed selection and order through the existing anonymous Search reader.
When a reader revisits a public Collection preview with Forward and Back, restore the last opener at its
previous viewport position on each return to that exact entry. Match the directory row and link together.
A repeated title elsewhere cannot stand in for a missing occurrence.

`PublicResultWindow` renders the caller's ready rows or a terminal or sparse empty state. Localized copy and
clear-filter actions can describe the caller's resource. Supply sparse when a next window is reachable. Supply
navigation separately so its controls stay outside the polite status. Existing read boundaries retain unavailable,
refused and retry states and their exact addresses. Result counts come from the producer.

`CataloguePageNavigation` takes an admitted finite page number, a known page count and a function returning the
complete address for each page. Supply `onPageChange` and optional `disabled` to handle ordinary clicks and
typed jumps in place. The links still support opening a page in another tab. Omit addresses for a private
in-memory selection to render buttons. Place the numbers with the result
count and repeat them after long lists. Skipped numbers have a visible gap. Use the gap to jump on narrow
layouts and the inline field on wide layouts. For opaque cursors, use the owning visit controller and its supplied controls.
For example, a preview passes the same committed filter and sort values to every page URL and includes the current
page and source anchor when building a work visit. The shared view never constructs detail or return URLs.
Editorial fixtures retain their local filtering, ordered rows, known totals and scope. Search and Library retain
their native filter and disclosure boundaries.

The UI library's `SearchResultRow` wraps the full title, including long unbroken names. Its single title link
also covers artwork and plain facts such as the year. A mouse drag can select text without opening the result.
Supply linked credits and controls as independent elements in their slots. Raising an entire metadata block
would leave the year outside the link. Keep exact matches highlighted in place and disclose additional match
details inline below the summary. Compare [the matched Book and its author](https://storybook.rezics.com/?path=/story/discover-search-result-components--subjects).

The Web adapter supplies localized labels, covers, match evidence, facts and destinations.
Keep the type, date and key facts ahead of aliases so readers can distinguish same-name works.
Current work details sit beside the date and retain the links and qualifiers of the admitted statements.
When those details cover the results, repeat the selected title with the row's available cover, type and
brief description so same-name works remain identifiable.
Account, Collection, review, Realm and template results use the shared `ContentItem` with their admitted
summaries. The results region supplies reader actions to those rows. The
[public result rules](discovery-public-results.md) cover which facts and actions are useful at a glance. Open the UI library's
**Data Display → Search Result** for the primitive, or **Discover → Search → Result Components** in Web Storybook
for each result kind rendered directly from synthetic data.

## Page presets

Use the shared composer for a single primary list. Overview previews, subordinate finders and pickers
keep their own controls. Register a memoized `{ list: { label, scopeLabel, query, maxLength, onSubmit } }`
with `useRegisterHeaderSearchPreset`. Give the field a localized accessible name and the scope badge a
short localized name. Keep the page form available until the hook reports that the shell field mounted.

Ctrl/Command+K selects the list text. Escape restores the committed query. Submit passes trimmed text to
the owner, including an empty string to clear. The list owns its query grammar and continuation restart.
Optional `conditions` supply `id`, `label`, `active` and `onSelect(text)`. The reader can add inactive
conditions from the focus panel and remove active badges in the field. The callback receives the
trimmed draft so the owner can keep the other conditions and restart from the first matching row.

For an in-place lookup such as [reply search](../threads/navigation.md#search-replies-in-this-discussion),
`list.results` keeps the composer open on submit and displays the owner's scrollable results.
The owner uses `onDraftChange` to cancel stale reads. Switching tabs to read a result keeps this
visit open. Dismissing the panel restores the committed value even on an outside click.

Use the badge’s remove button or a single Backspace or Delete with empty text. Keyboard deletion removes
the last condition before the scope and ignores held keys and composition. Leaving a list opens a separate global draft on the same input. The first visit
starts blank. While the composer stays open, explicitly switching back resumes that field’s own text and
the global quick type. Only the active field supplies form data. Dismissal, page changes and session
changes discard the alternate draft. Exact workspace lookups and Subject pickers always start fresh.
Show the full local matching rule beside the switch action when a scoped list field is active. Dismissing that detour with Escape, the close button or an outside
click restores the mounted list and its committed query together. Keep both drafts separate. A submitted
global visit uses only the text entered after switching. Ordinary list text stays out of
global suggestions, syntax parsing, Recent and saved searches. The pathname, session, committed text and
address identify a list draft. A page with presentation-only address changes can supply `list.draftKey`
instead of the full address. Include every applied query field in that key and omit camera movement or selection.

The public [Encyclopedia](../features/catalogue/README.md#encyclopedia) and [Save to REZICS](../../save-to-rezics.md)
use the [same public lookup](header-search/subject-lookup.ts) through `list.subjects`. The header wraps titles
so a format or year at the end can distinguish editions. A new draft retires the previous destination
without replacing the text being typed. In the generator, pasted page URLs stay in the separate address field.
When an address or exact ID lands in the title search instead, `list.subjects.localAction` names the local
destination check and suppresses public suggestions. Submitting sends that draft to the same address check.

Supply the public loader and an exact selection callback together. Header Search
owns the combobox, phone sheet, request bounds, cancellation and session checks. Selecting an option
commits its display label and passes the Subject and type labels to the owner. Enter without a selection
and **Search REZICS** with title text call the owner's submit handler with the literal query. Removing this
scope still starts blank. Never opt a private list or an exact workspace lookup into public suggestions.

A workspace with additional exact lookups can pass them to `ShellSearch` as `lookups`. Give each
one a stable ID, short localized scope name and an authorized submit handler. These choices appear
inside the focus panel and always start blank. None receives text from another scope. An embedded
workspace lookup without its own page form can pass its active list as `primary`. Retire the search
when the workspace reader changes, and never mount a public fallback for a pending private field.

The current admitted page can register a header search preset with its display scope, local Search action and
the ordinary Search URL parameters. The same contract accepts a text query, nested conditions, exact kinds,
properties, ranges, languages and sort. Search owns parsing, executing and editing those values. Use the shared
Avatar for the scope identity. Keep the scope next to a nonempty query in the phone trigger, reserving
room for both. Without a current name, show the localized resource kind and a short ID. The exact ID
stays in the applied predicate and Search options. Bound the visible return action to two lines, keep both ends of long names
and preserve the full accessible name. Entering a page seeds its draft. A committed result URL, including browser
Back and Forward, supplies the committed values. Presentation changes preserve the reader's edits.

On focus, offer admitted recent Realms and Collections alongside compatible types such as Book and
Person. Global search also offers Account as an exact result kind. An account search goes straight to
results, with no catalogue Subject suggestions. Keep recent scopes available while typing or choosing a quick type. Standalone results can
offer a different recently used resource alongside the current one. Choosing it retains the prefix,
ordered languages, syntax, quick type and Top rated ordering. Keep focus in the field. Offer suggestions
only when the prefix reader accepts the entire predicate. For other searches name the submit action
in the panel and offer Search REZICS to leave a committed resource. Never offer recent scopes over a
private list, an embedded resource, unapplied filter edits or incompatible criteria. Opening Filters carries
that draft into the standard editor. Standalone results provide the first two applied condition labels
and their clear-one links. An embedded Realm keeps its Filters button and count by the catalogue.
Its header offers Edit search once the reader starts a new draft, independent of the embedded count.
Removing the scope keeps compatible conditions and the query text and retires scope-bound facets and cursors.
An uncommitted page draft stays in the same composer. Removing scope from a committed result issues a fresh
query with the remaining values. The current route and its admission own suggestions and actions until navigation
or withdrawal.

A Zone can supply admitted navigation links as local page suggestions. The shared composer shows up to eight
matches and uses the same keyboard navigation as subject suggestions. This reads the bounded route menu in
memory and makes no new request. A page-only scope submits a selected page destination. A catalogue preset
uses the local Search action supplied by its caller. The submitted page carries the actual predicates, type
and language fields. Zone labels and local menus stay on the originating page. Realm catalogue entry uses the native Realm predicate
and current reader admission.

## Correct and save a search

An ordinary title stays literal when the header enables operator parsing. After an empty first page,
show nearby titles from the same admitted search. Choosing one changes only the text, clears operator
mode and starts at the first page. A Book family link remains a separate choice. The filtered Book
fast path offers **Check spelling** to request suggestions with the original criteria on demand.
A denied search never borrows suggestions from a public search.

The results page can offer one interpretation of an explicit request, such as “books about
architecture without manga”. **Try this search** shows the proposed terms, exclusions and any new
Book selector before the reader opens it. Existing operators and ambiguous exclusions keep their
literal input. This uses the same text grammar as the header. The address and results change only
when the reader follows the suggestion. Back restores the submitted text.

**Save as feed** stores the executed search with its name in the reader’s private preferences.
A Feed keeps the ordered languages, predicates, source and sort. Only the continuation is omitted.
Every visit runs Search again under current access. A retired or unreadable predicate fails closed.
The reader can add a Home tab, pin the Feed, or reopen the existing Feed from an identical search.
**Edit search** opens the same criteria in Search. **Update feed** confirms the replacement.
The edit association stays in the current reader’s visit and never enters a shared link.
For property rules supported by Library, **Search options** also offers **Save as a Library rule**.

## Filters and condition authoring

SearchPage owns one Filters draft. Apply submits exact result kinds, Subject type, facets, ranges,
condition and ordered display languages with the composer’s current scope. The editor displays that
scope without a separate resource selector. Closing Filters retains edits. The header identifies unapplied edits
on the Filters button while showing committed conditions. Revert restores the initial
values. Committed URL replacement, including Back and Forward, replaces the draft. Results, selected
constraint links, sort, result-kind navigation and native option reads use the committed search.
Untouched empty ranges add no predicate. Edited blank bounds are invalid. Remove range stages explicit removal.

The [public Book catalogue](../../../../services/kernel/src/search/docs/runtime.md#default-public-runtime-composition)
accepts one positive Type predicate over Book, Book Series and Edition. A Browse link, a family recovery
with repeated `f.type` values and a portable Type leaf all use that same native Subject request.
When a standalone first-page text search is closed, offer a separate link into this family.
Keep the closure visible. A whole ISBN leads to its exact lookup instead. Never retry automatically
or drop a scope, refinement, explicit kind or continuation to enter the public path. Preserve the header's
operator setting for ordinary text. Do not offer this shortcut for an expression with operators.
Keep the submitted text, display languages and native cursor. The header removes the whole Type group.
The results let readers remove individual alternatives. Filters edits the group in one released picker
without requesting facet values. Separate predicates, exact result kinds and scoped searches keep their
own admission. Kernel checks the text grammar and release gates.

A successful catalogue read offers fields for the selected types when all are released. Filters reads
values on demand in the existing bounded batch. The executed predicate belongs to the refinement key so
switching types retires the old options. Mixed results require their own applicability metadata, even when
every visible row is a Book.

Reserve the existing language and type positions in the bounded value preview, then request released fields
with selected values before optional choices. For example, a platform's **Client apps** link needs the
selected platform name even when the relationship falls late in definition order. If a kind, property or
value has no label, say that its name is unavailable. Keep the exact selection, URL and constraint in
labelled technical details. Clear-one and Clear-all, the existing local header authority, closed result rows,
one bounded native request and SSR fences remain unchanged.
A reopened portable link may express a type and selected values together as a condition. For a flat conjunction
of single-value types and direct properties, use that same bounded preview to label each removable condition
before title languages. Removing one preserves the remaining clauses, including repeated properties. Keep nested
groups, qualifiers, inverse relations, concepts, ranges and alternatives together in the advanced editor.

Selected-label presentation belongs to `search.tsx`, preserving the delivered `results.tsx` contract, and adds no
per-chip fetch, substitute constraint or broadened query. New locale keys for this presentation stay within
`search_constraint_identity_*`; Search retains native scope without a competing writer.

Decision: `ConditionMetadata` remains a type-only released projection in `contracts/condition-metadata.ts`; runtime
filter parsing and construction live in the Search application entry `condition-editor-model.ts`. Library readers
that need the projection consume that application entry.

Filters stays at the left of the composer's second row. `HeaderSearchFilterProvider` and
`useRegisterHeaderSearchFilters` connect it to the current editor and active count. A standalone page
renders the same form in the header while the advanced editor is open. Opening or closing Filters restores keyboard focus for the current surface
transition to a still-connected captured owner. Reopen, a new committed search, unmount, and a reader who has
moved retire the request. The header retains the scoped filter through Search submission. Scoped suggestions
require an admitted loader that enforces the full scope. A missing loader leaves the scoped action intact.

A pasted address in a subject chooser stays local. A recognized site link contributes only its subject
identity. Scoped choices must come from the field's filtered suggestions and match that identity.
For unscoped conditions with a current definitions release, the exact reader checks visibility and the
released target types. A label alone cannot establish membership of a Realm or collection.

Decision: condition entity label reads settle independently per exact UUID. Transient unavailable and preparing
outcomes, withheld values and invalid values stay attached to their operand; credentials or release restart retire all
labels for that current operand owner. Explicit retry reads only the affected unresolved UUIDs.

Filters edits title display-language preferences as an ordered list of at most eight: add from the interface locale
list or enter any valid BCP 47 tag admitted by the current API, preserve existing valid authored tags, remove or move
individual entries, and use the page-language default only when the user clears the list. These preferences order
title and description labels; interface copy follows the page locale.

Resource language is a separate Search condition over the released `schema:inLanguage` statement. It uses the
existing typed `subjects.$facets` client and one count-free size-10 page from the current query with only its own
selected facet omitted. Decision: resource-language options omit only their own selected facet, retaining the
complete remaining query, Boolean tree, type/kind/scope and display-language chain. Search keeps the selected codes
in the ordinary statement `in` filter, so several values
form an OR within that dimension while authored Boolean conditions, type, exact kinds and scope stay intact. The
native release controls applicability and currentness; the UI keeps selected absent or malformed codes removable,
uses up to the existing 64 continuations, and preserves the actual `lang` attached to a localized option label.
This does not change title display preferences or the interface locale.

The Revert edits action appears at the bottom of Filters when its draft differs from the committed search or an
Apply attempt needs repair. It restores the complete draft, resets unfinished condition inputs and validation,
and focuses a status announcement in the active surface.

Condition-tree edits recover keyboard focus for the initiating action after the changed DOM commits, using that
session's draft-node identity. A later recovery, external replacement, disablement, unmount, or a focus move away from
the initiating control retires the queued handoff; the live status still announces the edit.
SearchPage retains the editor's bounded operand-draft nodes across Filters dismissal and surface replacement;
reader, release and request replacement still retire them. Native reads, picker inspection and focus remain local
to the mounted editor. Invalid raw operands continue to block Apply after reopening; Revert discards them.

Released filter selection consumes only public definition labels and filters through the existing bounded metadata
projection (at most 1024 released filters). Decision: choosing a candidate stages it for an explicit Add or Replace;
Apply remains the execution boundary. Names use the existing language fallback and retain their language tags;
references remain identity, appear beside names, and survive URL reload and Back without expansion into authored state.
Missing names use the reference. Private Library filters never enter this catalogue.

The picker examines at most 1024 names per narrowing operation, accepts 128 characters of narrowing text, and shows
12 candidates per window plus a retained selection. Only the selected reference can open an inspection. Each
catalogue owns a shared filter-construction snapshot; inspection uses its admitted expansion inside the request's
outer AND, with the same cycle, depth and leaf limits. It grants no execution permission. Full-tree admission still
checks Add, Replace and Apply. An unavailable reference remains explicitly repairable or removable.

The optional current-definition preview uses the existing predicate presenter, showing at most 16 expression nodes,
six operands per leaf, two qualifiers per statement, and 160 characters per displayed metadata label. Omitted
structure and operands say the preview is shortened; range endpoints retain their precision and direction stays
visible. It never reads matching subjects or opens operand lookups. Coverage describes the committed references,
independently of the draft. Locale, public reader/address observation, accepted release replacement, external document
replacement and node replacement/deletion retire inspection and picker state and pending tree-edit focus. Equivalent
renders preserve deliberate edits. Existing saved-reference sharing refusal remains authoritative.

Range controls stage removal with the localized Remove range action; lower/upper strings and units stay local to the
SearchPage committed-state identity across Filters dismissal and desktop/phone changes. Apply validates every edited
range, including a property outside the visible picker window; Revert also resets these range drafts.
Decision: quantity controls use the shared subject unit symbols, keep exact IDs inspectable in control titles and
retained options, label unitless `1` as a count, and ask before changing a unit when a magnitude is present. Search's
released unit roster has no related unit-label projection, so other unavailable labels keep the exact ID in the
display message and control title. A declared `*` remains a marker, not a physical unit.
The current quantity matcher requires exact unit identity and applies present `gte` and `lte` bounds inclusively;
omitting either endpoint leaves that side open. Display labels do not convert values or change admission.
Decision: Catalogue tagged-works mounts Search's public weight control, which uses this numeric grammar and unit
text; native kind labels there use composition pickText over Search kind metadata, not Search results chrome.
The mounted list receives recorded native hits and kind chips; admission type maps are only a pre-page fallback.

Property changes preserve values only when released datatypes and value definitions match, ranges only when both
definitions support the selected unit, and statement qualifiers only when both properties allow the same released
qualifier; incompatible nonempty operands require confirmation before reset to a fresh draft.

Advanced time conditions offer numeric year bounds and explicit Gregorian calendar bounds. Decision: switching
modes always confirms replacement of bounds and unfinished edits, because numeric year projection and calendar
precision overlap are not assumed equivalent. The selected mode never changes on mount or metadata arrival.
Calendar text retains exact signed/extended years and year/month/day precision; `@rezics/filter` alone validates
endpoints and inclusive interval ordering. Empty text opens one endpoint, never both. Invalid or incomplete raw
edits remain on their occurrence and block form Apply without publishing a replacement predicate. Occurrence edits
survive Boolean wrapping and equivalent renders; property/mode, external request and reader replacement retire
obsolete repair state. Coverage describes committed endpoints, precision and possible overlap, excluding missing
dates, independently of raw edits. No date normalization, browser storage or second calendar authority is used.

Refinement property lookup searches case-insensitive substrings of the current localized name or exact case-sensitive
identifiers; options with colliding names include their property IDs.

Decision: Concept tag controls come from current released classification properties targeting `skos:Concept`; suggestion and detail reads stay closed for scoped and reader-bound Search until a matching native scoped loader exists.

Facet More replaces the visible ten-value window while pending and failed reads retain the accepted window. Refinement
keeps windows and cursor progress only for the eight shown properties, then offers a restart after 64 successful
continuations for one property. Explicit Load, More and Retry keep focus on a surviving usable control; a removed
control or a disabled fieldset recovers to Retry or that property or status region, and never steals focus if the
reader moved away. Picker, Load, More and Retry share one native facet-read admission: a current refusal or restart and
a future Retry-After deadline withhold every read; expiry only enables an explicit Retry of the failed facets and
cursor, never a queued request. Local property lookup and shown-set selection stay available during those states. A new
query identity starts a fresh admitted state.

## Library integration

Decision: Search owns saved-filter selection and the Library action host (`library-action-port.tsx`). Library installs
the native adapter (`search-action-binding.tsx`) once on the Library application host. Executed Search results save
through that host; configured Concept pages follow through the same host. The three former private Library imports
(`save-query`, `saved-query-editor/selection`, `follow-target-control`) are removed from Search consumers.

Decision: Search provides the public Collection directory read and row-presentation adapters and the saved-rule
ConditionEditor adapter; the ordinary Collection and new-rule routes choose them. Library owns the request/result
and presentation ports. Search's adapters import those public ports, with no Library implementation dependency.
Pure directory addresses and released condition metadata live in the separately registered Search contract module.
The directory uses one native 24-hit request with its exact frontier and the existing card renderer; no facet,
count, browser filter, refill, secondary renderer or private rule query is added. Shared Collection chrome and exact
occurrence-return vocabulary are shell/Subject public leaves. The [directory](../library/public-collection-discovery.md)
and [rule boundary](../library/saved-query-results.md#rule-presentation-boundary) retain the reader and mutation contracts.

## Route, query recovery and navigation

Decision: Search request assembly and its session-aware query identity live in the module-local Search application.
`search-query-contract.ts` owns the typed request, page result and application port; `search-application.ts` owns the
executed search and result/facet recovery assembly. `search-query-input.ts` validates the external server-function
input. `search-query-options.ts` registers the server function and TanStack Query options, and binds the existing
locale-scoped Kernel client provider once. Each execution creates one client and reuses it for its search and facet
reads. The Search page's secondary server reads use the application request projection, while the mounted query
observer uses the application's query key and pending/unavailable page pair for cancellation and reader-lifetime
decisions. The results region consumes the shared page contract directly. UI, observer and query adapter depend on
the application or its contract; the application has no dependency on the UI or query adapter.

Native GET sort submission uses an empty `sort` value for Relevance. Top rated uses `rating`. Geo searches
can also order by `distance`.

Search Realm discovery owns the rendered window, continuation callbacks and request lifetime by the actual reader,
locale, sort and QueryClient; a replacement hides old rows during render, injected readers keep a private cache
identity, and disposing one anonymous consumer does not cancel another.
A focused Retry or terminal More recovers onto a still-present current action with the same label, otherwise the named
discovery region, only for the current owner and only while the reader has not moved; unactivated loads do not take
focus.

The selected-kind chips and kind picker read released descriptions through the same
`@rezics/definitions/bundled-display` projection. A results visit needs the display strings and their
language tags. Loading the complete definition release and calculating a digest for those chips would
delay every first result, including queries without kind selections.

General Search owns `/{locale}/search`. A direct visit, reload or browser traversal parses that page's
bounded query string before starting a result read. Invalid addresses offer local repair. Specialized
search routes retain their own addresses. Keep the release and character editors mounted inside Edit search.
The summary follows the applied address while edits are pending. Invalid criteria open the editor, as do
character work or role selections that need label resolution before a read. Realm and Collection scope use the existing `filter` tree as one
request-only native leaf, `{realm:{id:UUID}}` or `{collection:{id:UUID}}`.
When replacing a Realm or collection, retain the current choice until confirmation. While any chooser
is open, pause preview and submission. Cancel restores the original filter and confirmation replaces
only that chooser’s operand.
Search addresses use the existing filter grammar's
single resource leaf for scope; display labels never enter native authority. The ID is the only operand sent to
`POST /v1/subjects:search` with `representation: "discovery-v1"`. Result, kind and facet reads keep the same filter;
refinement carries that filter through its existing request bridge. Removing scope removes its one leaf, retains
sibling predicates, clears the cursor and facet fields, and begins a fresh traversal. Changing to a different
resource identity does the same: prior `f.*` values and the hit cursor cannot travel into the new predicate.
Header GET and Filters submit follow that retirement. GET scope is authored intent, not access proof.
Search results, header suggestions and Trending have a 15-second Web read deadline, including response decoding.
When a read stalls, the current surface offers manual Retry and keeps its executed query or language.
Search, typeahead and facet refusals consume the same native families, including `503 semantic_not_ready` as
preparing. Retry keyboard focus binds to the executed request, reader, locale, checkpoint and native page
observation. Realm catalogue More replaces at most 20 rows; failed continuations keep the admitted window; a native
409 restarts the first page. Decision: focused adapter tests pin this journey through installed Kernel clients;
named stories stay unchanged; seeded browser cells wait for stack releases.
The Search route registers only `cursor` as a reading-window parameter. This keeps visited windows available
to Previous while the query, criteria and reader stay the same. Leave room for window controls when the result
region receives focus. Returning from a detail page restores the selected row if it still exists in that visit.
Escape dismisses the active composer or filter sheet without adding a history entry. Browser Back
returns to the previous visit. A direct visit has no invented Home entry.

The page starts its read in the browser and opts out of shared page caching and indexing. Public Search uses anonymous admission.
Resource membership and a selected `ratingPopulation` use a browser-owned personal query. The browser's
reader string is only a cache identity hint. Each protected Search, kind and facet server function calls
`readScopedSearchReader`, which prepares the current cookie session, compares the current subject with that hint,
uses its current viewer credential for the Kernel BFF call, and sets `Cache-Control: private, no-store`. Missing,
changed or uncertain authority yields an explicit session/unavailable state; it never retries as anonymous Global.

The Search page is the wiring owner for request-only resource admission in ConditionEditor, population-aware GET order
in SearchSort, scoped refinement continuations in Refinement, and the expanded response union in DiscoveryResults.
Decision: relation direction names the source and target; direct uses each result as source, inverse uses each selected
operand as source, and both descriptions name the released property and selected operand labels.
GET submission, the shell/header form, refinements, retry/restart links, result-kind navigation and browser history
carry Realm or Collection membership and `ratingPopulation` separately. Changing either basis or order drops the hit
cursor. Removing a membership leaf retains sibling predicates; removing `ratingPopulation` selects Global. Blank or
absent `ratingPopulation` means Global, while malformed nonempty input remains correctable.

The protected Content complete-order adapter for Realm rating figures is not installed in this Web contract yet.
When a Realm population is selected with Rating order, Search keeps it selected and reports unavailable; it does not
send a Global rating request or rerank a loaded preview. The existing native retry/refusal/restart surface remains
available for installed membership reads. The recorded Search stories demonstrate page wiring and response states;
they are not native execution evidence.

Record a deliberate submission or a selected search result. Opening a page or adopting its preset
leaves history unchanged. A scope taken from Recent and the text typed into it retire with that reader.
Link the Recent heading above five entries directly to History. Keep private list queries and unsupported
scopes out of Recent. Confirm clear for the current browser or account, dropping confirmation on owner change.
Show scope, ordered languages and operator mode in both views to distinguish similar entries before replay.
Offer discovery from an empty history only after a successful read. The header and History page share the per-reader document in
`recent-history.ts`. Account sync discards local
visits and pending commands at 90 days. The account document keeps scope references only. Current labels and
actions come from the reader's admitted response. Local Recent keeps exact query text within global Search's
512 UTF-8 bytes or native Recent's 256 UTF-16-unit bound,
never truncates, and leaves longer valid global queries local-only so they cannot block native synchronization.
Recent history reads at most two 20-row pages for its 32-row view; each nonterminal page must contain 20 rows, and
malformed continuations keep accepted local history and pending changes until a fresh traversal succeeds. A native
page is admitted only when every row matches the kernel entry, revision, date, identity and display contract.
A query destination must match the exact query text, ordered languages, syntax and scope filter. History opens
that query on the localized Search page. A scope-only visit opens its own resource.
Failed local writes remain in the memory fallback until a write succeeds. Observed durable removals and
`localStorage.clear()` invalidate cached durable buckets, including inactive ones, while account labels remain
native-hydrated. Keyboard removal focuses the next available row action, including one newly shown at the 5/32-row
limit, then the previous action, and falls back to the labeled history region; explicit clear focuses that region and
announces completion.
Recent server functions admit only native command discriminants and fields before dispatch; unknown kinds and unresolved
`pending:` remove ids fail validation with no native call. Extra adapter journal fields on a pending envelope are stripped.
Native Recent Retry-After is an in-memory, adapter-scoped minimum delay: sync, refresh and retry refuse native I/O
until that instant without polling or persisting a deadline; local remember, remove and clear continue, and an explicit
retry after the delay resends the same attempted command.
A focused Reload recovers onto a surviving current reload action or the named Recent region after the action
disappears, only while the same history owner remains current, and never if the reader moved away; account or
session replacement, Header unmount and a superseded retry drop the request. Header Reload stays while failure remains
even if sync is pending; clearing failure during pending is the existing hide path.

Decision: About these results uses only the executed SearchLoaderDeps and current response labels; private owner leaves are category-only, and an unresolved filter context is never described as Global.

Search text repair follows [the Search text contract](../../../../services/kernel/src/search/text-query-repair.md):
localized bounded diagnostics, retained original text, explicit Apply, request-preserving navigation and focus
limited to a current failing submission. The pure Search text core is shared with native admission.

Native result-window navigation retains at most 12 admitted opaque cursors for the active complete request, plus its
first-page address (at most 131,072 characters). Each cursor is at most 4,864 characters. The address list is carried
only by this visit's browser-history entry, bound to the reader observation and locale; it contains no result DTOs,
labels, totals, credentials or viewer advice. When the ceiling drops an older window, Previous traverses the retained
suffix and First starts at the first address. Label known positions as pages, without a total. On the second
General Search page, Previous alone covers the first address when both actions lead there. Keep First when it
has its own destination. Next replaces the current set of results. A direct cursor link has no invented
predecessor or absolute page number. An ancestor token cannot become a forward continuation. Return and browser traversal
re-read one native address with no-store; a restart/refusal never replays the chain or falls back to Global. Opening
an existing native result route uses normal browser return, which restores the address and re-reads current data.
When Subject titles repeat in a result window, lead with their known types and dates. A single
same-named parent work keeps a direct link without repeating the whole title. Keep the full name
available to assistive technology. The result and its related Subject each own a separate return.
Opening a primary result or a linked fact in the same tab remembers its identity in memory. This
applies to mixed and filtered page results from the first window onward. Back requires the original history
entry, search, reader, locale and cursor. After a fresh read, focus returns once to the unique matching
link and restores its previous viewport position. For a linked fact, match the result, property and
destination together, even when the destination has its own result row. A missing or ambiguous match falls back to
Results. Another interaction retires the handoff.

Keep the first two applied filters beside the edit controls. When both a Subject family and a single exact kind
are selected, keep one more filter visible so the distinction between those two types does not hide the facet.
Expand the remainder in place. Number duplicate
labels to match the exact operands in filter details. Show the current order above the rows. Expanding it
reveals the order and rating selectors, help and Apply. A selected Realm rating basis opens this group
so readiness and recovery remain visible. Search options holds the executed criteria, refresh and index status.
Standalone results put Search link beside the current order, even for searches the Library cannot represent.
Keep the Feed action with the applied filters when admitted. A link preview explains who can see the
query and when a link is the available way to reuse it. Signed-out readers can sign in and return to that search.
Keep any catch-up warning visible even while options are closed. Window navigation appears for continuation, history
or recovery. A failed refresh can keep admitted rows beside a single recovery action. It never presents
a failed read as an empty result.

Query, ordered languages, predicates, scope and rating population remain in every window address. Activated page
navigation owns one request-keyed focus handoff to surviving navigation/recovery or the named result region; reader,
locale or request replacement, cancellation, leaving Search and a reader's focus move retire that handoff.

A failed forward read retains its last admitted return address; uncertain authority clears rows and labels, and
Previous re-reads that address rather than restoring its prior render. Refusal and restart keep explicit recovery.

Global Search, Character and Person Search, and the group windows of Release Search render their navigation
through `ResultWindowNavigation`. The renderer uses the visit's links, keyboard activation and busy state. Each
route supplies its localized position and actions, including Release Search's explicit retry during preparation.

## Query sharing

Query sharing prepares the last executed request through the installed native portable-query projection. Draft
edits are explained separately and never disable an otherwise allowed executed link. Native advice keeps private,
unsupported, oversized and unavailable states distinct; filter detail is the bounded native document, not a second
predicate presenter. Links use only the same-origin Search route and its current recipient admission and repair.

Reader-bound conditions, including a Realm rating population, cannot become a public discovery request. An
allowed response must match the public document and the localized recipient route. Search checks the literal
or advanced text, Boolean filter, ordered languages, kinds and ordering. Credited works also require the same
role and spoiler threshold. Unexpected fields, private references or mismatches withhold the entire link.
Only the origin comes from the containing page. Its path, query, fragment and history never enter the link.

The share visit retains Search's request/locale/session key and consumes Web's public retiring reader observation,
including equal-principal replacement. Preparation and clipboard dispatch each capture synchronous ownership;
preparation receives an AbortSignal, and close or replacement rejects completions even if cancellation is ignored.
Retry retains the current preview while preparing. The read-only field, Select link and Copy link use the same
validated URL. Manual selection is available before a clipboard attempt and refusal never moves focus.
Preparation waits for an issued clipboard command to settle. Copy verifies the displayed visit immediately
before writing. An issued external write cannot be recalled. Opening focuses the
panel only while its activation still owns focus; close/Escape restores the surviving trigger only from that panel.
Prepared documents, labels and links remain in the mounted visit and never enter browser storage.

## Result traversal and native windows

Each composed Members request uses the planned native page limit, capped at 12 rows with facts when paged and 24 in
previews. See [composed member continuation](../features/pages/lists.md#composed-member-continuation) for retention,
presentation windows, cursor recovery and exact Retry-After handling.
A malformed or over-limit native Members page is a 422 failed page before projection or cursor progress, not a sliced or filtered prefix. Retry-After delay text stays on outer and selected-leaf refusals; it is not attached to a 422 admission failure.

### Release child windows

The released-edition journey consumes native grouped responses without reconstructing groups or cursors. Each work
starts collapsed with its native preview (at most three children); rendering and expanding never read a continuation.
Decision: grouped identity is the native role plus Subject UUID (`work:id` or `release:id`), so a work UUID may also
occur as a standalone release or another work's release preview. Repeated work identities and repeated release
identities (across previews and standalone releases) remain invalid. Supplied group order, complete cards and exact
destinations, standalone `workLink`, page status/checkpoint and each work's opaque child token remain unchanged.
Identity validation takes O(groups + preview cards), bounded by 20 groups and 60 previews, with no additional I/O.
An explicit Continue captures one request synchronously per work. Different works can read independently. The first
successful ready child read replaces the preview; each later ready read replaces the accepted window, including an
empty sparse window. Preparing retains the preview or last accepted window and exposes explicit Retry using the
native next token. Unavailable reads retain the same accepted rows and requested token; denial, invalid input,
unsupported input and native restart withhold them. No child data or cursor is stored in browser storage.

At most 20 top-level groups render. With W work groups and S standalone releases (W + S <= 20), retained result
rows are bounded by W * (1 work + 3 preview + 20 accepted children) + S <= 480; displayed rows are bounded by
W * (1 work + max(3, 20) children) + S <= 420. The native page keeps its previews, but the UI never appends earlier
accepted windows. Over-limit responses fail the installed native parser; they are never sliced. Preview size is not
a release total. Current-window announcements include sparse windows and use the supplied locale.

Decision: each work retains at most 12 distinct successful requested cursors plus the current next token, then offers First window rather than
continuing; a ready response pointing to any retained token also requires restart. A preparing response can lawfully
retry its own token. First window deliberately navigates to the same exact released form without the group-page
cursor; it does not replay the child chain. This is a reversible visit-local ceiling, not a native expiry policy.

The child owner includes exact form values, ordered operands, locale and the initial native group page/checkpoint.
The route supplies Web's public reader origin, composing browserObservation, useReaderAddress and
useReaderResponseOrigin; its lifetime changes on actual observation or response replacement even for an equal
principal or equal response values. Search consumes addressLease/readLease through session/index; it has no session
registry or replacement detector. An owner change hides old windows during render, aborts pending requests and
rejects late completions even if cancellation is ignored. Equivalent renders retain expansion and independent work
state. Focus intent belongs only to an activated current action: completion keeps the surviving action or named
work region, while closing, replacement, disposal or moving focus cancels recovery.

## Release criteria authoring

Decision: Draft release criteria against the current native-admitted controls, retain incompatible operands for explicit correction, and apply only a valid GET that starts a fresh result traversal. Display-language preferences reuse Search's bounded ordered-language control; release-language conditions remain separate, and header suggestions are labelled but not role-restricted, so native validation remains final.

Release Search registers the title draft with the shell's list search. The inline title field stays available
until the shell accepts the registration. Header Enter and the form button submit the same validated criteria.
Removing the scope restores the committed title to the release form and opens a clean global query.
Other conditions include release languages, producers and age. Search options include ordered display
languages, sort and spoilers. Date bounds and age-rating bounds stay together. The error summary links back to the original
controls for correction before a new result traversal.

## Personal entry and score recovery

The Library disclosure edits status and rating separately. Use each current private fact's own audience.
Only an absent record starts from the corresponding preference. Selecting a state or score holds that
choice for review. Name public saves explicitly. Saving an unchanged fact issues no command. Closing the
disclosure discards unsaved choices and keeps pending commands with their original page.

Entry and score settlement retires private facts immediately after successful or uncertain delivery, then waits for
already-dispatched independent command families before one complete aggregate read. Failed or unavailable reads
retain only still-lawful public summaries and expose a deliberate read retry under the same executed request. Retry
never replays a write. Native restart/refusal replaces the old page; ready and empty pages install native evidence
and a fresh command lifetime together. Reader, credential, exposure, locale or source replacement permanently retires
reads and focus intent. Only a deliberate command or read retry can hand focus to its current settlement.
The pure personal-recovery entry owns read settlement; the mounted host supplies native reads and cancellation.

## Canonical stories and verification limits

The [canonical stories](../stories/discover/search/header-search/README.md) cover resting, focused discovery, suggestions,
filter entry and phone interaction. Header story suggestion loaders project recorded search subjects onto the
admitted suggestion page. The connected Archive Search story exercises the live header and existing filter form
using synthetic catalogue results. Native rollout admission remains owned by Search and the current reader.
