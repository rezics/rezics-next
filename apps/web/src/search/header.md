# Connect a page to header Search

[Search interface](README.md) · [ShellSearch](header-search/shell-search.tsx) · [Preset types](header-search/types.ts)

Use the shared field for the page’s primary list or catalogue. Keep subordinate finders, overview
previews and Subject pickers local. A change of scope must never send a private draft to a public loader.

## Keep one field through hydration

The shell serves a native GET field at both widths. Before hydration a reader can focus it, type and
submit. The nonce-bound [composition listener](header-search/native-entry.ts) tracks only whether
composition is active. Adopt text and focus from that same field. Wait for composition to end before
requesting suggestions. Root hydration removes the listener.

On desktop, centre the input independently of the sidebar. Below 64rem the mounted compact entry
opens the same field full screen. A primary list keeps the header field above its rows. A replacement
Zone header retains the mount and draft. Measure space after laying out its menu. If the scoped input
fits, show it even on a narrow screen. Otherwise use an icon and open the desktop panel against
the right edge or the phone panel full screen. Wait for search and keyboard focus to leave before
switching layouts.

In the default desktop layout the closed InputGroup is 36 px including its border, centred in a
40 px slot. Keep the input centre and header height fixed while expanding. The panel uses 18 px
corners. Suggestion, Recent and Trending rows have 4 px insets, 14 px corners and a minimum height
of 36 px. Frequent targets reach 44 px below 768 px and on coarse pointers.

Keep the exiting lower row inert until its transition finishes. Dismissal applies no style transition
to the input or compact entry. Honour reduced motion immediately. The advanced and phone surfaces
contain focus, lock background scrolling without a scrollbar shift and respect safe areas and the
visual viewport. Closing restores focus and removes viewport listeners. Keep query feedback inside
the open panel, attached to the field. Buttons retain their own focus rings.

## Page presets

Register a memoized preset from the view with admitted data using
[useRegisterHeaderSearchPreset](header-search/preset.tsx). Keep a page form available until the shell
confirms the list field is mounted. A preset must still own the route at selection and submission.
For a scoped submission require the page’s [local Search action](header-search/authority.ts).
A label cannot authorize a global fallback.

| Surface | What to register | Where the query goes |
| --- | --- | --- |
| Primary list | `list` with localized `label` and `scopeLabel`, `query`, `maxLength` and `onSubmit` | The list’s grammar and first matching row. An empty trimmed string clears the query |
| In-place lookup | `list.results` and `onDraftChange` | The owner cancels stale reads and supplies scrollable results. [Reply search](../threads/navigation.md#search-replies-in-this-discussion) stays open when a result opens in another tab |
| Exact workspace | Stable, localized `lookups` and authorized handlers. Use `primary` for a list without a page form | A blank field for each choice. Keep public fallback closed while private admission is pending |
| Public catalogue | `list.catalogue`, localized scope and prompt, the page's registered filter region and an `onSubmit` callback | Search starts with the title and all applied catalogue criteria. Keep exact lookups such as ISBN separate |
| Search results | Display scope, Search action and ordinary URL fields | Search executes the submitted text, nested conditions, kinds, properties, ranges, languages and sort |
| [Products](../products/README.md#find-a-tool) | Local task, product and file names | Enter filters links in the current directory. The import filter can narrow just the file sources |
| Zone navigation | Admitted page menu and local action | [Find](header-search/page-find.ts) up to eight menu matches in memory. A page-only scope follows the chosen link |

[Ctrl/Command+K](header-search/keyboard.ts) selects the active list text when the field is available.
Respect other editors, modal focus, composition and held keys. Escape restores its committed query.

Keep one line for the catalogue keyword. Use a localized prompt such as **Search books** when
the search is limited to that type. On focus, show the catalogue name and a short, localized
description of applied filters below it. Include that summary in the input's accessible description.
Name each included or excluded tag when space permits. Preserve every selection in the request. Clearing the text, Backspace and Delete preserve the type and criteria.
Toggle a new quick type below the input. Choose **Search REZICS** to leave the catalogue explicitly.
On public Search results that action keeps the keyword, language and syntax while dropping catalogue
constraints. An embedded catalogue uses the separate global draft described below.

Set `list.catalogue` to `true` for the current public type. A submission with an empty keyword opens
Search with just the catalogue selection. If the unfiltered page lets readers choose
a different type in the header, set it to `'draft'` while that choice differs from the page. Keep
the text and the selected type label. Hide the original page's summary and filter controls until
the reader returns to that type.

For other primary lists, optional `conditions` register `id`, `label`, `active` and `onSelect(text)`.
Offer inactive conditions on focus. Removing an active badge supplies the trimmed draft so the list
can keep its other conditions and restart. With empty text, one Backspace or Delete removes the last
condition before removing scope. Ignore repeat and composition.

Removing list scope starts a blank global draft. While open, switching back resumes each field’s
own text and the global quick type. Show the local matching rule by the switch. Submit only the
active field. Dismissing by Escape, close or outside click restores the list and its committed
query. Discard the alternate draft on dismissal, route change or reader change. Keep list text out
of global syntax, suggestions, Recent and saved searches. Bind the draft to path, session, committed
text and address. A custom `list.draftKey` can omit presentation changes such as camera movement
but must include every applied field.

## Choosing a Subject

[Pickers](picker-suggestions.ts) in Studio, discussions, Library and Catalogue use the
[viewer’s suggestion scope](../../../../services/kernel/src/search/scoped-suggestion.md).
A name can be one character. Show up to eight quick suggestions. Nine Subjects named 猫
can share every searchable word. **Search all matches** starts a separate native Subject search
at page one. Request eight per window. Keep the reader, language order, released field targets
and complete predicate. The shared Entity Picker and Library's edition picker follow an empty
continuation automatically for up to four windows. Stop on the first choices or a failed read.
Field adapters should use `mapPicker` or pass both reads through the same field checks.
Keep only the current results and a bounded trail of visited addresses. A new query or owner
retires pending reads. Retry the same page after a temporary failure.

A recognized site link or UUID sends only its identity to the [point reader](../subject/picker-point.ts).
The [native search](picker-reads.ts) and the point reader share [Search admission](picker-admission.ts).
Use the original credential for the exact Subject. Withhold redirected,
hidden or ineligible identities. A revision can predate today's definitions. Check the primary
Type against the active release, independently of cover metadata. A quotation chooses a released
`schema:about` target and can select an Edition. ISBN intake selects a Book. Only unfiltered
Subject and work pickers can narrow to public bibliographic Types when Search is closed.
Explicit field and resource predicates stay intact. [Scoped operands](criteria.md#preserve-unfinished-operands)
also need evidence of scope membership. A missed suggestion cannot establish absence or authorize creation.

[Encyclopedia](../features/catalogue/README.md#encyclopedia) and
[Save to REZICS](../../save-to-rezics.md) opt into [public title lookup](header-search/subject-lookup.ts)
through `list.subjects`. Supply the loader and exact selection callback together. Wrap titles so a
year or format remains visible. Each edit retires the previous destination. A selection commits
its display label and passes the Subject and type labels to the owner. Enter without a selection
and **Search REZICS** submit literal title text.

Keep pasted URLs in the generator's address field. A link or exact ID pasted into title lookup
can use `list.subjects.localAction` to suppress public suggestions and submit to the same local
address check. Private lists and exact workspace lookups never opt into public suggestions.

## Draft, preview and submitted search

Suggestions and [Recent](reuse.md#recent-and-history) come first. **Filters** opens the
[criteria editor](criteria.md). Keep the text and filter forms as siblings. Enter submits the
active form with its composition and validation checks. Close Filters to return to suggestions.
Closing the general composer retains this reader’s page draft. Revert restores the initial values.

| Action | Request | What can change |
| --- | --- | --- |
| Open Filters in an embedded catalogue | Reveal the page's own filter controls | Focus moves to the catalogue filters |
| Open Filters on other pages | Load the editor and request options for the initial draft with at most one hit. Discard rows | Available fields. Text edits do not repeat the read |
| Open Filters on Search | Reuse the page's form and its draft | A catalogue opens ordinary choices first. Exact ranges belong to the advanced panel |
| Preview | One explicit [preview](search-preview.tsx) of up to three matches for valid criteria. Skip the definitions release and facet batch | Admit the native response before stripping continuation and viewer actions. Edits, dismissal and reader changes retire it |
| Submit | Open localized Search in this tab, or follow a selected destination directly | New criteria start at the first window. Back returns to the originating entry |

Separate [query keys](search-query-options.ts) keep option, preview and page reads independent.
Enforce the same [reader checks](scoped-search-session.md) for all three. A preview never changes
the URL or committed results. On standalone Search, following a Subject suggestion can restore
[the prefix and quick type](header-search/prefix-return.ts) once, for that reader and exact entry.
A different visit, destination or reader retires them. Returning leaves the composer closed and
the applied query intact. It dispatches no suggestion request.

## Keep scope while typing

Display a shared Avatar with the resource. Without a current name, use the localized resource kind
and a short ID. Keep the exact ID in the predicate and Search options. Reserve space beside the phone
query. A return action can use two lines with both ends of a long name and the full accessible name.

On focus, offer compatible types and current recent Realms and Collections. Account is a global exact
kind that goes directly to results. Keep resource choices while typing or choosing a quick type.
Switching a compatible standalone draft keeps focus, prefix, languages, syntax, quick type and Top rated
order. Suppress recent scopes on private lists, embedded resources, unapplied edits or incompatible
criteria. Removing a committed resource [restarts its criteria](criteria.md#change-scope).
An embedded Realm keeps Filters and its count at the catalogue. A new header draft offers Edit search.

[Operators](operator-preference.ts) default to enabled in Settings. Only new text on compatible
routes takes that preference. Existing queries, presets and history keep their syntax. Ordinary
prefixes work in either mode. Operator expressions skip plain-text lookup. Apply the
[512 UTF-8 byte global limit](query-text-limit.ts), the scoped field’s 256 UTF-16 units and the
[typeahead limit](typeahead.tsx) of 64 code points at their respective boundaries.

Book catalogue types and Person can refine a prefix alone or with one Realm or Collection.
Send one filter with every clause and a verified resource as a direct conjunct. Repeated types,
unsupported predicates or a missing scoped loader suppress that read. Keep the named submit
action and a way to leave the resource.

## Admit suggestions and retry

Validate each [native suggestion page](subject-suggestions.ts) in full before adding labels or limiting
the header to eight matches. Bind it to text, locale, full scope value, loader and session
observation including subject and CSRF changes. Equivalent scopes preserve it. Hide prior rows
during render on replacement and discard late responses. An unsettled session retires the read.
A settled session can reload the draft. Isolated presenters without a session observation are anonymous.

[Trending](trending.ts) admits a closed `{trendingSearches, next:null}` envelope. Preserve
`literalQuery` escaping, the 256-byte UTF-8 label limit and each occurrence of a repeated
`{query, display}` pair. Reject a malformed page in full. Use the
[shared retry delay](README.md#distinguish-failures). Keyboard Retry returns to the input when
loading removes the suggestion action. For Trending keep Retry if present, else prefer the first
term and then the named region. Retire focus on dismissal, replacement, unmount or reader movement.

Use [canonical header stories](../stories/discover/search/header-search/README.md) to check rest,
focus, suggestions, filters and phone entry. The connected Archive story uses the real header and
filter form with synthetic rows. Recorded suggestions exercise rendering only.
