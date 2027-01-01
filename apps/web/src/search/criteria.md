# Edit Search criteria

[Search interface](README.md) · [Condition grammar](../../../../docs/capabilities/search/conditions.md) · [Editor model](condition-editor-model.ts)

## Filters and condition authoring

[SearchPage](search.tsx) owns one draft for the [header](header.md), desktop dialog and phone
sheet. [Header registration](header-search/filter-region.tsx) supplies a short scope and selection
summary below the keyword input. Show named tag conditions and their direction. Keep a removal
destination for each occurrence on the result page. Keep Apply reachable. Closing, reopening or crossing a breakpoint preserves unfinished
operands, range strings and validation. Mark unapplied changes while the chips, result kinds, sort,
option requests and results still describe the submitted search.

- **Edit search** opens the header with that draft. Dismissal returns focus to the initiating button.
  Keep filter transitions bound to a [connected control](filter-surface-focus.ts). Reopening, a new
  search, unmount or an intervening focus move cancels old focus requests.
- **Apply** submits the active scope, exact kinds, Subject type, facets, ranges, condition and ordered
  display languages from the first window. The header Search action also commits the current text.
  A committed address change, including Back or Forward, replaces the draft.
- **Revert edits** appears after an edit or a failed Apply. Restore the complete initial draft,
  clear unfinished operand and range edits and focus the status announcement on the active surface.

[ConditionMetadata](contracts/condition-metadata.ts) is a type-only public projection. Keep parsing
and runtime construction in the editor model. Library uses the same application entry.

## Change scope

The [route parser](advanced-scope.ts) admits one resource leaf in `filter`, alone or as a direct
child of the outer AND. The operand is `{realm:{id:UUID}}` or `{collection:{id:UUID}}`. Emit only
the canonical ID. A label, pasted address or browser query cannot establish membership.
Use the [request-only editor](resource-condition-editor.md) for confirmation. Keep the current
choice and pause preview and submission while a chooser is open. Cancel restores it. Confirm
changes only the chosen operand. For a single required Collection in the editor, the
[shared Subject parser](../../../../packages/filter/README.md#subject-search-within-a-collection)
places its ID in the scope filter and leaves the residual condition intact. Keep OR, NOT,
duplicates and conflicting scopes editable when the Collection is not a single required operand.

[Changing or removing a resource](search-scope-restart.ts) keeps the text and sibling predicates
but drops all `f.*` fields and the hit cursor. Apply this to header GET and Filters submission.
A draft stays in the composer. A committed change runs a fresh search. Library uses
`owner.presence` and [the session reader](scoped-search-session.md). Changing the
[rating population](rating-population.md) changes order independently of membership.

## Refine a list in place

The [Search page](search.tsx) keeps the sort trigger and the current filter layout mounted
while a change is pending. Show the submitted selections immediately. Compose another change
from the latest submission, clearing its result cursor. Keep quick choices by name and value
from the last admitted page for the same reader and scope. Leave counts, page analysis and
the tag picker out until new evidence is available. Dropping a restriction, changing the
reader or learning that access was refused must never reveal a private label.

## Choose the native request

[Request assembly](search-request.ts) combines the authored predicates, selected facets, ranges
and exact result kinds. Keep the same population through kind reads and [scoped facet requests](refinement/scoped-refinement.md).
The mixed request uses `discovery-v1`, ten hits and eight kind entries. Realm catalogue, Geo,
[Collection membership and standard Realm rating](rating-population.md) use the Subject
[request projection](search-application.ts).

The [public Book catalogue](../../../../services/kernel/src/search/docs/runtime.md#default-public-runtime-composition)
accepts one positive Type predicate containing distinct Book, Book Series or Edition types.
A Browse link, repeated `f.type` values or a portable Type leaf can describe the same selection.
Preserve text, syntax, ordered languages and the native cursor. Request 20 Subjects. Additional
selectors, scope, Geo, explicit kind, rating basis, range or sort disqualify that shortcut.
An ordinary title remains literal even if the browser enables operators. Kernel evaluates expressions.

The separate [public length request](../../../../docs/capabilities/search/conditions.md#book-character-bands)
uses one Book type and one exact character group in default order. Require the complete predicate,
including when an agent submits a portable filter. Keep preview, explicit order, collection scope,
Series, Edition and authored ranges out of this path. A manual maximum of 200,000 includes that
value. The 100K–200K choice ends at 199,999.

After a successful Subject-only page, offer released fields if all requested types are available.
Edit this Type group in a single released picker without fetching facet values. The header removes
the scope when the reader chooses site-wide Search. Results can remove one alternative. Mixed results need their own applicability metadata
even if every displayed row is a Book. [Book recovery](reuse.md#correct-and-save-a-search) always
leaves switching populations to the reader.

## Browse with filters

[CatalogueFilters](catalogue-filters.tsx) assigns each admitted group one place in the shared
[FilterPanel](../../../../packages/ui/src/components/filter-panel.tsx). In the
[Books catalogue](https://storybook.rezics.dev/?path=/story/pages-books-catalogue--catalogue-filters)
and [keyword results](https://storybook.rezics.dev/?path=/story/discover-search-book-results--matching-almanac),
put character bands above results and genre and public tags in the collapsible right rail. Without
bands a short group can use the row. Keep publisher and translator names in a list. Leave the rail
out when the row covers all choices. Show a quiet **Any** for an unrestricted group. Check each
selected value. Keep exclusions visible and distinguishable by their name and minus sign.

Use one toolbar for scope, Filters, order and Search options. The [type trigger](catalogue-scope.tsx)
in Books offers admitted directory links. Search can also remove the Type or an individual alternative.
Leave independent exact result kinds editable. Opening a type keeps the current keyword and ordered
languages when the destination admits them.

The right rail and top row share the active request. Only show a removal chip when the corresponding
choice is outside the visible controls. Collapsing the rail restores the chips and Filters button.
Keep the preference when changing a selection or visiting another result window. Measure translated
labels, Clear and the overflow control together. The [narrow example](https://storybook.rezics.dev/?path=/story/discover-search-book-results--coastal-archives)
shows all three selections when space allows. **+N** opens the same editor, choosing the advanced
panel when a hidden field needs it. Unknown or repeated values keep their own removal links.
Search options contains analysis, search introductions, admitted sharing and saving, and one
technical disclosure for the exact identities.

Books keeps its directory address for local changes. Typing a title in the site header starts
Search with the same Type and applied predicates, dropping only the hit cursor. Browser Back
restores the catalogue visit. A private shelf, a Collection and a Realm keep their own scope rules.

Use only the released fields applicable to the current request. The native Books result carries
cards. Once admitted, its visible panel can request up to five relevant facets in one bounded
read. Other public catalogues use the existing facet preview or released code choices.
Keep full value paging and manual fields in the advanced editor. A desktop link changes results
immediately. A narrow view brings all the groups into one draft sheet. Dismissal leaves the
current results intact. Reopening resumes the draft. Apply starts at the first result window
in the chosen order. Removing one applied chip preserves its siblings. Clear preserves the keyword,
Type, order and language preferences. Clearing the keyword in the header preserves the filters.

## Edit a Book search

From Books → Catalogue, submit part of a title. Use the visible choices or **Filters** on a narrow
screen. Choose **Advanced filters** in **Search options** for exact counts and the full editor.
Choose **Edit search** there to change text and filters together. A title is ordinary search text.
Keep the explicit ISBN lookup and Edition choice in Catalogue.

[Book criteria](book-criteria.tsx) start with [lengths](https://storybook.rezics.dev/?path=/story/discover-search-book-results--character-bands).
Selecting two lengths means either range, even when a gap separates them. Keep one draft. A
custom count stays editable until the reader replaces it. A disjoint selection needs explicit
replacement before entering one range. Applying a selection starts at the first page. Removing
the last band includes books missing the amount, subject to the remaining criteria.

When available, show [type-specific options](book-criteria-model.ts) beside the draft. Books can
offer genre. Series can offer genre and publisher. [Editions](https://storybook.rezics.dev/?path=/story/discover-search-book-results--edition-filters)
can offer the edition language, translator and publisher. Show at most six current examples per
field before the admitted facet window arrives. Every selected row applies. Values within one row
are alternatives. Keep display languages independent. When a finished public search has no
label for an applied genre, translator or publisher, use at most one [batch](../subject/public-labels.tsx)
of four current anonymous references. Keep this separate from result hydration. Reset the names
on a changed reader, request, locale or release. Never fall back to a previous visit's names or
use this lookup for scoped or private filters.

Under **Advanced filters**, keep the minimum and maximum above separate rows for characters (`rezics:characterCount`),
words (`schema:wordCount`) and published chapters (`rezics:chapterCount`). A chapter may be
unavailable for reading here. Each total can be an estimate. Never borrow a translation's
count, sum Editions or convert between characters, words, chapters and pages.

Both bounds are inclusive whole counts in unit `1`. In a Chinese interface the character
row starts in 字. Select 万字 or 萬字 and enter `80` to `120.5` for 800,000 to 1,205,000
characters. A pasted `120.5 万字` has the same value in either mode. Switching converts
both bounds exactly, down to `0.0001` 万字 for one character. Finish a partial decimal
before switching or applying. Correct a reversed pair or choose to swap it.
The draft keeps the display scale. URLs and requests keep only the absolute integers.
Zero is a value. An unknown count fails its bound. Every selected range must match on
the same record. Clearing one row keeps all other criteria.

For an unscoped Book, [direct tags](book-criteria-model.ts) are single-Concept
`schema:keywords` statements. An exact facet choice carries its ID. Preserve any scheme and opt into narrower tags separately.
Require A and B and exclude C and D as `A AND B AND NOT C AND NOT D`. A repeated facet
admits alternatives. A minus in a text expression excludes text. Only the native
[negative evidence rules](../../../../docs/capabilities/search/conditions.md) can establish absence.
Keep other clauses and saved references intact when removing one tag, including on an empty page.

In **Find a tag**, one character such as 猫 starts a [compact search](header.md#choosing-a-subject)
after composition ends. **Search all matches** and the page controls keep the same released
Concept Types. Show a short identifier even for a single namesake on a later page. Keep focus
in the editor during an explicit page request and reveal its first option above the action row.
Retry the requested page or return to suggestions. Read the selected Concept's schemes directly.
**Back to tag results** restores the search term, page and focus on the inspected option. For a
single scheme, keep its disclosed name beside that result while the page remains open. Read the
current reference again on selection. Never fetch details for every suggestion to identify namesakes.
Keep the same short identifier beside the chosen name in the question and staged requirement or exclusion.
After Apply or a fresh visit, use **Details** next to the selected public tags in **Advanced filters**
to check the exact Concept and scheme for each requirement or exclusion. Show identifiers there only
for names disclosed to this public search. Keep chips compact. Never retain a result list, search term
or identifying hint in the address or browser storage to reconstruct a selection.

On phones **Add tag** gives the filter sheet to public tag search and then the decision.
Keep the staged counts, tags and other filters intact. Hide them and the action row until the reader
chooses a direction or cancels. Focus the search field on entry, then leave typing undisturbed.
On selection, keep focus within the decision until **Scheme** is ready. Return to **Add tag**
after either cancellation or a decision. On desktop keep the fields inline and the review action available.

A [picked tag](book-tag-draft.tsx) stays
with the current filter draft across surfaces. Until the reader chooses **Require**, **Exclude**
or **Cancel tag**, submission returns to that choice and preview stays unavailable. A single
scheme can be selected automatically. Multiple schemes require a choice. The check mark shows
the direction already in the draft for that exact Concept, scheme and match mode when all
matching direct clauses agree. Changing it replaces those occurrences together at their first
position. Removal still addresses one occurrence. Retain other schemes, match modes, qualified
clauses and nested expressions. Cancel tag drops only the pending choice. Revert edits restores
the submitted search. The [Concept works editor](../features/catalogue/concept-works/conditions.tsx)
shares the picker and keeps its fixed source Concept separate.

Released fields describe the request. Outside the public bands, a custom range or Concept
needs advanced search access. Keep those controls together under **Custom counts & tags** when
the ordinary reader has no advanced search signal. A pending choice must remain reachable.
If the service reports closed and only these additions separate the request from a
plain Book search, offer an explicit link that removes them, preserving text, exact Type and
ordered display languages. Keep individual removal available without metadata. Leave scopes,
operators, saved conditions and other refinements to their existing controls.

## Find a creative asset

[Browse](../discovery/browse.tsx) submits CreativeAsset and AssetVersion together in one
Type alternative. Keep that group editable in the released picker. Every selected statement
and the text constrain the hit itself. A parent cannot supply a version's missing property.

While loading or waiting to retry, keep the explicit type pair together as one removable
choice. Check the selected kind against the released field's finite string choices. When
definitions are missing, only the [fixed Browse choices](../features/catalogue/asset-codes.ts)
have known names, even after removing the type pair. A package code pasted as an asset kind
has no such label. Keep its exact value in technical details. These names establish no result
or filter availability.

[Asset criteria](asset-criteria.tsx) promote the returned format and declared licence values
for a single model or sprite kind. If value options are still preparing or temporarily unavailable,
keep triangle limits or a square grid editable when every selected type supports the released
fields and units. In ready public Global results, offer the exact format and licence codes
shown on this page when the same types support them and the released filter admits them.
Label their source and retain the current recovery control. These suggestions describe the visible
page only. They never supply a native facet page, cursor, selected name or permission.

Use one Filters draft. When options recover, retain each selected operand once, even if the
returned window omits it. A released string choice without a localized label shows its value
before selection as well as after. Item identities still require an admitted name.
The [artist stories](../stories/discover/search/creative-assets.stories.tsx) follow recovery,
submission and removal.

Only an explicit square tile size, column count and row count on a tight grid can produce
the four exact quantity ranges. Show the calculated whole sheet before Apply. Group removal
clears those four predicates together. Keep partial or incompatible sheet ranges in More
filters and preserve the unit from the release. Never infer a commercial grant, file identity
or a per-cell predicate from Search results.

## Label the exact selection

The [bounded preview](search-application.ts) gives resource language and Type the first slots,
then properties with active selections and then other choices. Consider a platform's **Client apps**
link whose relationship comes late in definition order. Its selected platform should still have
priority. Never issue a request per chip. The selected kind and kind picker use
`@rezics/definitions/bundled-display` for names and language tags.

For a flat conjunction of single-value types and direct properties, show individually removable
clauses before title languages. Removing one preserves other occurrences of that property.
Apart from the direct Book tags above, keep nested groups, qualifiers, inverse relations,
concepts, ranges and alternatives together in the advanced editor.
For a missing label, show that the name is unavailable. Keep the exact
ID, address and constraint in technical details. Use `search_constraint_identity_*` messages.
Show private owner conditions by category only. [About these results](search-context/coverage.tsx)
uses the executed request and admitted response labels. An unresolved scope cannot be called Global.

## Refine properties and languages

Use [Refinement](refinement/refinement.tsx) to narrow properties by case-insensitive localized
name or exact case-sensitive ID. Disambiguate equal names with IDs. Keep options bound to the
executed predicate. A new type, resource or reader retires old options.

| Language choice | Meaning | Read behavior |
| --- | --- | --- |
| Interface | Page locale | Localize controls and recovery |
| [Display languages](language-preferences.tsx) | Ordered fallback for titles and descriptions | Accept up to eight admitted BCP 47 tags of at most 35 units each. Preserve authored tags outside the menu. Allow add, move and remove. Clearing restores page-language defaults |
| [Resource language](language-refinement.ts) | Released `schema:inLanguage` statement | Request ten count-free values through `subjects.$facets`. Omit only this facet's selected values from the option query. Preserve scope, kinds, tree and display languages |

Several selected resource languages form one `in` alternative. Keep the attached `lang` on each
option and allow removal of absent or malformed selections. The definitions release controls
applicability. Do not infer current choices from visible rows.

[Continuation](refinement/facet-continuation.ts) keeps the eight shown properties. A successful
More replaces the ten-value window. Pending or failed reads retain the accepted values. Each
property keeps [recent tokens and a checkpoint](visited-pages.ts) for cycle detection while
its native cursor can advance. Refusal, restart or an outstanding
Retry-After blocks native reads from picker, Load, More and Retry alike. Keep local narrowing and
shown-set changes available. Resume a 202 or a named index or source preparation with a delay
at its original cursor for up to 12 visible checks. One initial request serves both filter layouts.
A Collection index still needs its own progress signal. Other failures retain explicit Retry.
A new query starts a fresh traversal.

After activation, retain a surviving enabled control. Otherwise focus Retry, the property or its
status region. A focus move by the reader cancels the handoff.

## Preserve unfinished operands

[Tree edits](condition-tree-edit.ts) track each occurrence by draft node. Wrapping an expression
or rendering equivalent data keeps its raw input. Invalid values block Apply after reopening.
Replacement of the reader, request or release retires those inputs. Picker reads and inspection
belong to the mounted editor. [Focus recovery](condition-edit-focus.ts) waits for the changed DOM.
A later request, external replacement, disablement, unmount or reader focus move cancels the
handoff. Keep the status announcement.

- [Entity selection](condition-entity.ts) extracts only the Subject identity from a recognized site
  link. Keep up to ten quick suggestions and eight rows per explicit page. For an unscoped
  condition the point reader checks visibility and released target Types. For a resource scope,
  use the disclosed label to request one filtered Search page and admit only the exact UUID on
  that page. Another namesake leaves the continuation available. Each UUID retains its own preparing,
  unavailable, withheld or invalid outcome. Retry only unresolved UUIDs. Credential or release
  replacement retires the old labels.
- [Relation direction](condition-direction.ts) identifies source, property and target. The result
  is the source in a direct relation. Each selected operand is a source in an inverse relation.
- [Concept tags](condition-concept-model.ts) require a released classification property targeting
  `skos:Concept`. Keep suggestion and detail reads closed for scoped or reader-bound queries
  without a matching native loader. An accepted read or a named preparation with a retry delay
  can recheck the same tag page or reference up to 12 times. Retain the search text, scheme
  and match mode. A successful read never applies the filter on its own.
- [Property replacement](condition-property-edit.ts) preserves operands only for matching released
  datatypes and value definitions. Both properties must support a retained range unit or qualifier.
  Confirm before clearing any incompatible nonempty value.

## Inspect a released filter

[The catalogue](condition-preset-model.ts) uses only public definitions. Keep the exact reference
beside its localized label with the original language. Use the reference alone when unnamed.
The URL and Back retain the reference. Never import private Library filters or replace an authored
reference with its expansion.

The **Visual novels** shortcut keeps the released `visual-novel/all` reference on the
game query. [Preview](condition-preset-model.ts) explains the genre, represented game and
release date requirements directly. Only the native read resolves the reviewed Concept.
An unavailable binding can yield an empty list. Follow the returned cursor even after an
empty release window. Display the date of that release when supplied. Keep **Games**,
**Applications** and **Apps and games** as distinct exact Type selections.

Narrow at most 1,024 names with up to 128 characters. Show 12 candidates plus a retained selection.
Select a candidate before inspecting it or choosing Add or Replace. Validate the whole tree at
Add, Replace and Apply using the same construction snapshot and the outer AND's depth, cycle
and leaf limits. A missing or invalid reference stays repairable or removable.

[Preview](condition-saved-filter.tsx) shows at most 16 expression nodes, six operands per leaf,
two qualifiers per statement and 160 characters per label. Signal omissions and retain direction
and endpoint precision. Inspection performs no Subject search or operand lookup. Coverage still
describes the committed references. A new locale, reader, address, release or document, or a
replaced or deleted node, ends inspection and queued focus. [Sharing](reuse.md#query-sharing)
still checks the executed reference.

## Validate ranges

[Range drafts](refinement/range-draft.ts) keep both raw bounds and the unit across surface changes.
An untouched empty control contributes nothing. **Remove range** stages explicit removal.
Apply validates every edited property, including a range outside the visible picker window.

Name a single unqualified range by its field and bounds, including when opened from a link.
For a pair of numeric years, show the inclusive interval. Keep the exact expression in the
details. A group or qualified statement must not take the name of just one of its parts.

Use [shared unit symbols](condition-quantity.ts). Keep exact IDs inspectable. Label `1` as a
count, retain `*` as a marker and show an unlabeled unit's exact ID. Confirm before changing units
with an entered magnitude. Match exact units with inclusive `gte` and `lte`. A missing endpoint
opens one side. Display labels perform no conversion. Tagged works reuse the [weight control](condition-weight.tsx)
and take localized kind names from native kind metadata. Static admission names are a fallback
only before the first page.

[Calendar bounds](condition-calendar.ts) preserve signed extended years and year, month or day
precision. Ask before switching between numeric years and Gregorian overlap, even with unfinished
edits. Mounting or receiving definitions must never choose a different mode. Accept one open end
but reject two empty edited bounds. Delegate endpoint and inclusive interval validation to
`@rezics/filter`. Keep invalid raw text on its occurrence. Coverage describes committed overlap
and excludes missing dates. Never normalize dates through the browser or store drafts there.

## Release criteria authoring

Keep the [release editor](release-criteria-form.tsx) in Edit search and its title field available
until the shell accepts the list preset. Header Enter and the form button submit the same validated
GET. Removing scope restores the committed title to the form and opens a blank global field.

Keep release languages, producers, age and dates separate from display languages, sort and
spoiler options. Pair the two bounds of each range. Preserve incompatible values and link the
error summary to their controls. Suggestions supply labels without proving the selected role.
Native validation decides. Only valid submission starts a fresh [group visit](release-window.md).
For [Character and People](character-person-selection/selection.md), open the editor for invalid
criteria or unresolved work and role selections before issuing a result read.
