# Recover, save and share Search

[Search interface](README.md) · [Executed selection](search.tsx) · [Result recovery](search-regions/results.tsx)

Start with the last executed request. A Filter draft, a suggested title and a proposed interpretation
are separate choices. None changes the applied query until the reader acts.

## Correct and save a search

For a first page that genuinely ended empty, show [nearby titles](empty-recovery.tsx) from that
admitted search. Preserve the distinction between no suggestions, preparation and unavailability.
An ordinary title remains literal even when operators are enabled. Choosing a title changes only
the text, clears operator mode and starts at the first page. The [filtered Book request](search-request.ts)
also admits native spelling suggestions on that first read, whether or not a broader family
link fits the address. A [Realm rating population](search-request.ts) has no native spelling
provider. Do not offer a retry for its preparation placeholder. Retain editing and removal
actions. Never obtain public suggestions for a denied query. A sparse response with a continuation is a separate recovery state.

[Book family recovery](book-zero-results.tsx) is a separate link.

- A whole ISBN in an eligible unscoped query takes priority and goes to exact Edition lookup.
- For a closed standalone first-page text query, keep the closure visible. Offer the public
  family only for ordinary text without other search constraints. Preserve languages and operator
  preference. Never drop scope, a refinement, an expression, an explicit kind or a cursor to qualify.
- For an admitted empty Book search, the reader can broaden its single Type selection to Book,
  Book Series and Edition. Preserve other clauses. Do not offer the entire family to itself.

For “books about architecture without manga”, [query refinement](query-refinement.ts) can show
one **Try this search** action with the positive text, exclusion and new Book selector. It uses the
same text grammar as the header. Keep existing operators, ambiguous exclusions and incompatible
type selections untouched. The ready standalone first page offers this only outside editing.
Following the suggestion opens the changed address. Back restores the submitted text.

### Save as feed

[Save as feed](../feeds/search-editor.tsx) stores a named search in private preferences. Offer
it on an eligible standalone or fixed-scope page after a ready result and settled session.
Follow the [result toolbar placement](results.md#catalogue-presentation).
For Book length or tag filters, show the [applied criteria](search-context/coverage.tsx) beside the editable
name on Save and Update. A suggested name can abbreviate the selection. Keep the actual values, units,
language order and tag direction inspectable in Search options on return. Resolve public Concept and
scheme labels only when that explanation opens on an admitted public Book search. Use the same
identity fallbacks as the filter chips and keep the original expression in technical details.
A matching saved search opens the existing Feed. Signed-out readers can
sign in and return. A new Feed can be pinned or added to Home.

[Feed serialization](../feeds/search-query.ts) removes the cursor and sorts parameter names while
preserving the order of repeated values. Retain the predicate, source, languages and sort. Require
a nonempty query or selector. On read, require a canonical encoding of at most 4,096 characters
and a complete round trip through Search intake. Every visit runs Search under current access.
A retired, malformed or unreadable predicate must never become a broader search.

**Edit search** reopens the criteria. **Update feed** confirms the replacement. Refuse a stale
edit after a settings or record change. Keep the edit association in memory only for that router
and Feed session through Search refinements. Leaving Search ends the association. Neither history
nor a shared link may carry a private Feed ID. A background comparison uses the same
[page read](search-query-options.ts) without publishing into the active window.

## Library integration

**Save as a Library rule** appears in Search options for an admitted, representable selection.
[The selection adapter](saved-query-selection.ts) rejects free text, rating order, a selected
rating population, a fixed resource scope and invalid inputs. Keep the actual source and supported
properties, ranges, kinds and Geo criteria. The rule handoff is one-use, in memory and viewer-bound.
When the Library cannot represent a search, still offer [a link](#query-sharing) if permitted.

Search owns the [Library action port](library-action-port.tsx). The Library application host installs
its native adapter once for saving executed searches and following configured Concepts.
Library owns the [rule presentation boundary](../library/collections/reader/saved-query-results.md#rule-presentation-boundary).
Search supplies [the condition editor](saved-query-condition-input.tsx) and
[public Collection adapters](public-collection-directory/index.ts) through those public ports.
Keep the pure [directory contract](contracts/collection-directory.ts) and
[released metadata](contracts/condition-metadata.ts) separate from either implementation.

The [public directory](../library/public-collection-discovery.md) uses one anonymous 24-hit request
and its native frontier. Keep the existing renderer. Do not fetch facets, totals or private rules,
filter in the browser or fill short pages. The [GET form](results.md#catalogue-presentation) supplies
one presentation kind, the directory order and the admitted curator and Subject criteria. A listed
kind uses the picker. A custom kind uses a text input with the same name. Only the hydrated picker
can switch inputs. Validate the selection and clear its cursor. Carry the committed order and
selection through continuation.
On each Forward and Back round trip, restore the exact row and opener at the previous viewport
position. A repeated title elsewhere cannot substitute for a missing link.

## Query sharing

[Search link](query-share-preview.tsx) prepares the last executed request with the native
portable-query projection. Explain unapplied edits separately. The standalone action excludes
Geo. [Reader-bound criteria](scoped-search-session.md) cannot become a public request.
Keep private, unsupported, oversized and unavailable advice distinct.

1. [Validate the projected response](query-share.ts) within its 65,536-byte serialized cap.
   Use its bounded filter detail. Require an allowed projection and a matching localized recipient
   route. Compare literal or advanced text, Boolean filter, ordered languages, kinds and order.
   Credited works also require matching role and spoiler threshold.
2. Reject unexpected route fields, private references or any mismatch. Bound the final URL to
   8,192 UTF-8 bytes. Inherit only the page origin.
   The containing page’s path, query, fragment and history stay out. The recipient’s Search route
   still validates the query and checks current access.
3. Bind preparation and copying synchronously to the current request, locale, session and browser
   observation. A new observation retires the old one even for the same principal. Abort on close
   or replacement and reject late completions. Retry can retain the current preview.
4. Use the same validated URL in the read-only field, Select link and Copy link. Permit manual
   selection before copying. Check the displayed visit again immediately before writing. An issued
   clipboard write cannot be recalled. Wait for it to settle before another preparation.
5. Focus the panel only while the activation owns focus. A clipboard refusal never moves it.
   Close or Escape restores a surviving trigger only from that panel. Keep documents, labels
   and prepared links out of browser storage.

## Recent and History

[Recent](recent-history.ts) records a deliberate submission or selected result. Opening a page
or adopting a preset adds nothing. Keep private list queries and unsupported scopes out. The
header links its five-entry view to History. Distinguish similar entries with scope, ordered
languages and operator mode in both views. Show discovery from an empty history only after a
successful read. Confirm a clear for the current browser or account. Reader replacement retires
confirmation, a scope taken from Recent and any text typed into it.

Use the [replay rules](recent-replay.md) for exact destinations and local limits. Keep valid
global text up to 512 UTF-8 bytes or native text up to 256 UTF-16 units without truncation.
Longer valid global queries stay local so synchronization can proceed. The account document
stores references. Current scope names and actions come from native admission.
Read entries, removals and pending sync commands from one document per viewer.
Changing accounts clears the outgoing account’s document. Signing out clears
the account history keys in this browser and preserves guest history.

- [Page progress](recent-page-progress.ts) permits at most two 20-row reads for the 32-row
  view. Nonterminal pages must be full. Reject duplicate IDs, repeated cursors, empty
  continuation pages and any malformed [entry or destination](recent-response.ts).
  Keep accepted local history and pending changes until a fresh traversal succeeds.
- [Account sync](recent-sync.ts) expires local visits and pending commands at 90 days.
  [Write admission](recent-request.ts) rejects unknown commands and unresolved `pending:`
  removal IDs before dispatch. Strip adapter journal fields. Keep a failed local write in
  [memory](recent-storage.ts) until persistence succeeds. Observed removals and
  `localStorage.clear()` invalidate cached durable entries, even for inactive accounts.
- A [retry deadline](recent-retry-admission.ts) blocks sync, refresh and retry for that
  adapter in memory. No polling or persisted deadline. Local remember, remove and clear
  remain available. A deliberate retry after the deadline resends the attempted command.
- [Single removal](history-row.tsx) uses the same disclosed name and context on the action
  and in its completion message. History briefly shows the message below the list. Recent
  announces it in place. [Keyboard removal](history-removal-focus.ts) prefers the next
  action, including a newly revealed row, then the previous action and finally the named region. Clear focuses
  that region and announces completion. [Reload](history-retry-focus.ts) stays while
  failure persists, even during sync. Restore it or the region only for the same owner.
  Replacement, unmount, a newer retry or reader movement retires the request.

## Personal entry and score recovery

[Library status and score](discovery-public-results.md#controlled-personal-actions) use independent
private facts and audiences. Only an absent record starts from the corresponding preference.
Hold edits for review. Name public saves explicitly. An unchanged fact sends no command.
Closing discards unsaved choices while pending commands stay with their original page.

After successful or uncertain delivery, immediately retire the private facts. Let already-issued
independent command families settle before one complete aggregate read. Keep only lawful public
summaries if that read fails. Offer a deliberate read retry under the executed request. Never
replay a write. A restart or refusal replaces the old page. Ready and empty pages install fresh
evidence and a fresh command lifetime together.

[Personal recovery](personal-recovery/index.ts) owns settlement. The [mounted host](discovery-personal-host.tsx)
supplies native reads and cancellation. A change in reader, credential, exposure, locale or source
retires the read and any pending focus. Only an activated command or retry may recover focus.
