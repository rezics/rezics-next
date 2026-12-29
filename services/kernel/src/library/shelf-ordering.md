# Shelf ordering and FULL rows

[Library](README.md)

Use the [shelf contract](shelf-contract.md) for request defaults, the opaque cursor and the cost of a date page.

## Shelf reads

Native shelf maintenance is exported by `shelf-maintenance-ops-contract.ts` and installed by the existing
Library WorkModule. Its default initialization, operator request, page/CAS, complete-generation swap and bounded
recovery are implemented in `shelf-maintenance-runtime.ts`. The default HTTP shelf factory now binds that same
maintenance factory, configured pool/Access/lazy WorkClient/clock and a same-client native RR generation reader.
An admitted indexed gate probe requests guarded initialization only when needed, before final RR checkout; warm
reads create no initialization effects. Complete active-generation counters and exact private dictionary identities
serve summaries/facets, including nonnil native generations. Nonempty owners use the original bounded native
backfill and identity-only source preparation, never a request-time scan or a second producer. The derived allocator guard accepts only that runner's
same live transaction/run/epoch/build capability. Nonempty type repair remains pending when the real allocator or
scoped identity-only source adapters are absent. Shelf purge verifies native tombstone envelopes and observes the
existing Library erasure participant's local disposition; it does not add a participant or acknowledge shared custody.
See [the operational contract](shelf-maintenance-ops-contract.md).

These entry reads are independent of the Everything and Continue Collection sources. State filters need
no dedicated navigation tabs. See [UI Shelves](../../../../packages/ui/docs/lists.md#shelves) for controls
and layouts.

`GET /v1/libraryEntries` must serve a private, account-local page with progress for 48 cards in one read. Embed a
nullable active session using exactly the existing BASIC session DTO in [progress-routes.ts](./progress-routes.ts):
`id`, `subjectId`, `versionSubjectId`, `mode`, `unit`, `total`, `amount`, `locator`, `position`, `completedUnitCount`,
`state`, `revision`, `startedAt`, `completedAt`. Storage routing, account and transaction IDs are excluded. Preserve
decimal strings and nulls: `scalar_amount` retains amount and optional total; `cursor_position` retains its locator
and position without an invented total; `completed_units` uses the maintained sparse `completedUnitCount`, without
enumerating units or treating their largest identifier as a denominator. No mode requires history enumeration.
No active session means null, never a terminal session or fabricated zero progress.

Maintain `lastActivityAt` as the maximum of the entry change and that subject's progress change in the account
partition. A retained account/subject progress head survives entry deletion. Accepted start, record, complete and
abandon revisions advance activity, including accepted records with no net value change; receipt replay, rejected
CAS and rolled-back writes do not. Progress updates the head and at most an existing entry's activity atomically;
it never recreates deleted membership or changes entry state, revision or update time. Entry creation/recreation
combines its own change time with the retained head. Entry and progress commands share a head-first lock order and
monotonic maximum rule, so concurrent creation and progress cannot lose the later activity time.

Select the displayed session separately: among active sessions for the exact account and subject, choose the greatest
session change time, then session ID ascending. Multiple active sessions remain legal, and the winner need not be
the newest-started session. Terminal changes still contribute to `lastActivityAt` even when another active session
is displayed. Use an active-session index and bounded top-one probes for the page, rather than searching session
history. Historic abandonment times absent from storage remain unknown; migration time cannot stand in for them.

Last-activity, date-finished and date-added keyset reads need indexes matching the account, applicable status/type
filters and ordering. Status/type-filtered tab counts and facets use maintained private counters. Do not sort or
recount a growing library or progress history to serve a page. The shelf interface contract owns exact query names,
defaults, finish-date/null semantics and type projection details. The personal Library selects those native date
shapes in grid/list/table and the phone fallback, with URL-bound sort/direction, exact profile state filters and
cursor restart notices. The current 100-entry personal-page request stays within the API's 20 default/100 maximum;
shared Collection list query defaults remain unchanged. Label shelves keep assignment order. Unavailable/denied
chronological reads display their actual state instead of a successful empty shelf. Requests without shelf additions retain the
existing list envelope and fields. A source's primary type can change: its maintained type key follows anchored
source re-reads and source revision ordering, rather than a permanent snapshot. Raw `readItemTypes` grants no Access
permission; displayed subject summaries still use authorized summary reads. An unavailable summary does not justify
an unbounded search for replacement cards or deletion of private membership/progress.

Activity timestamps and ordering reveal progress even without embedded values. Shelf mode therefore requires both
`library_entry:list` and `progress_session:list`, and both `personal_library` and `reading_progress` gates, with live
own-account authorization. Existing entry-only reads retain their independent capability. Personal state stays out
of public full text, public counts and the subject membership projection, and shelf responses use private caching.

Read entry activity and active-session selection in one request snapshot. Preserve the exact stored timestamp
precision and stable subject ID in cursor positions; converting seek keys through JavaScript `Date` loses finer
precision. Pagination across requests is live, without a retained historical snapshot: moving keys may cause missed
or repeated subjects until refresh. Use the accounts-owned `src/tokens/list-cursor.ts` async
`encodeListCursor`/`decodeListCursor` API with the existing kernel token key ring and required kernel-clock `Date`.
Bind route, viewer and the entire effective query, including page size, as associated data, and retain partition
epoch validation. Library owns no cursor cryptography.

The [native title contract](#native-title-order) owns title ordering and private
fragment and prefix lookup. The derivative uses `shelf_title_owner`, `shelf_title_head` and
`shelf_title_key`. Preparation and reads live in `shelf-title-maintenance.ts` and `shelf-title-reader.ts`.
Entry mutations atomically advance a private population version. The guarded preparation command reads
at most 101 Entries, batches at most 100 disclosed title inputs and builds their normalized text,
ordering keys and fragment sets before taking Library locks. Each step writes or removes at most 100
keys. Replacement and account maintenance retire the derived title data with those same rows.

Retain one selected-language title generation per account; selecting another language policy replaces it
through bounded cleanup and preparation.

Ordinary title composition binds Semantic field provenance, exact Content fences and Access's fixed disclosure clock under the original request deadline.

Content enumerates every title-label and original-language support tuple,
deduplicates exact imported identities, reads source fences in independent anchored snapshots of at most 100 tuples,
and omits fenced fields while preserving empty disclosed labels. Semantic's 1 MiB provenance cap conservatively
bounds this to at most 65,536 tuples and 656 fence snapshots; the current Access phase checks at most 200 original and
terminal IDs in four 64-ID decision batches. The fixed 4,096-row Access disclosure clock includes Content source-fence
transitions and is rechecked after Semantic's final whole-source basis read. Each snapshot releases before Library
starts a transaction, so title ordering is based on a complete stable title/disclosure/fence source.

`ShelfTitleSource` is the complete-input Content integration port. Ordinary Kernel and Server composition lazily bind
Semantic's exact per-field provenance, Content's imported source-fence reads and a current Access session, without
startup I/O. Direct hosts may still supply `content.shelfTitleInputs` or `shelves.titleSource`. Hidden/denied identities
are unavailable inputs,
distinct from visible identities without a label.
Source calls finish outside Library transactions. Each title page requires the installed population and exact
language/source basis, and rechecks that basis after releasing its native read. Cursors bind account authentication
lifetime, language/key policy, native generation/population, source basis and every selected predicate. The native
reader selects directional key/Subject ranges with missing labels last and enriches only returned rows; the page never
sorts loaded rows.

`GET /v1/libraryEntries?orderBy=title&direction=asc|desc` uses `Accept-Language` for selection; native rows add
`titleCoverage: 'labelled' | 'missing'`. `POST /v1/libraryShelfTitlePreparation` uses the same language header and existing
Entry-list authority and idempotency header, returning `{installation:'pending'|'installed',prepared:0..100}`.
`createContentShelfTitleSource` adapts complete-input observations to the exact native port for preparation and reads.
It rejects partial/duplicate/foreign batches, undisclosed identities and changed source bases; a disclosed identity
with no label remains missing coverage.
Bracket each exact native title batch and max-64 current Access decision batches with complete Access and
title-basis versions; any drift or denial retires the whole observation.
Ordinary Server composition supplies the native Semantic observer and an action-catalogue-resolved Access
session; one authenticated `AccountActor` reference and the request's original absolute deadline cross every source and
decision batch, while explicit host injection remains supported.

`composeContentShelfTitleInputs` is the receiving implementation: it combines Semantic's callable and Access decisions
into `ContentShelfTitleInputs`, checking both original and terminal identities and preserving visible empty label maps.
Access snapshots use the fixed 4096-home authority vector at the beginning and end of each observation, prepare the
authenticated actor twice, and use at most four max-64 decision batches for 100 originals and 100 distinct terminals.
Access organization-membership and Content source-fence triggers synchronously advance that vector. Library
generation writes do not advance it.

[Semantic's version query](../semantic/title-inputs-basis.sql) reads partition epochs and
`semantic.title_input_home_revision`. [Content provenance](../content/shelf-title-provenance.ts)
resolves field sources and reads their fences. [Native composition](../composition/content.ts) binds
these observations to [Access](../access/adapters/shelf-title.ts). Verify membership changes, expiry,
provenance loss and cross-partition updates end to end before relying on the entire invalidation vector.

Check the producer boundaries in `test/semantic/title-inputs-native.test.ts`,
`test/content/shelf-title-provenance.test.ts` and `test/access/shelf-title-current-access.test.ts`.
Exercise the receiver in `test/library/shelf-title-inputs-composition.test.ts` and
`test/library/shelf-title-order.test.ts`.

## Personal score extension

[Personal-score ordering](../../../../docs/capabilities/library/personal-score-order.md) owns the added native question,
indexed access path, explicit installation, identity-currentness port and cursor rules. Existing date semantics
and defaults remain unchanged. An unbound Content identity-currentness producer returns preparing/unavailable;
installing the score index alone does not enable a successful personal-score page.

## Title key policy

Select the disclosed Semantic label with `languageRanges` and `chooseLabel`, including original-language,
English and deterministic language fallback. Policy `semantic-sort-name-v2` keeps the complete
`sortName(label)` for literal matching and its first 256 code points as the UTF-8 ordering key.
Missing or empty labels have explicit missing coverage. A change to label selection, normalization or
index representation requires a new policy version, a rebuilt materialized basis and cursor retirement.
An incomplete or unavailable generation cannot establish an empty result.

## Native title order

Title mode is `GET /v1/libraryEntries?orderBy=title&direction=asc|desc`, with the existing state, Type, view, limit and
opaque cursor operands. `Accept-Language` is selected by Semantic's `languageRanges`; repeat it for every page and
preparation command. No label string or normalized ordering key appears on the wire. Each returned title row adds
`titleCoverage: 'labelled' | 'missing'`. Missing labels sort last in both directions. Equal keys, including missing
labels, use Subject UUID in the selected direction. Selection covers the entire native selected shelf, using separate
indexed labelled/missing ranges before the bounded Entry/session enrichment.

Title order accepts at most one of `titleContains` and `titlePrefix`. Each takes up to 128 UTF-16 units
without controls or unpaired surrogates. Trim and apply Semantic `sortName`. Reject empty keys or
expansions beyond 256 code points. Bind the matching rule and normalized term to the cursor. Both
predicates exclude missing labels and apply together with owner, generation, state and Type before
pagination. A FULL read must still resolve every selected row to a matching disclosed label or refuse the page.

- `titleContains` matches a literal substring, including punctuation and fragments beyond the ordering
  key. During preparation, index distinct one-, two- and three-code-point fragments and the generation
  identifier on each labelled key. Probe the GIN index with the generation and the widest available
  fragments of the term. Check the complete normalized title with `strpos` for exact order and adjacency.
  Candidate work depends on term frequency. The ordered seek and page limit bound Entry enrichment.
- `titlePrefix` seeks the half-open byte range from the prefix through the exclusive successor obtained
  by incrementing its final byte. This remains a direct ordered range.

`POST /v1/libraryShelfTitlePreparation` has no body and uses the existing idempotency header and `library_entry:list`
authority. Its response is `{installation:'pending'|'installed',prepared:number}` (0 through 100). The caller uses a new
request key for each next page and retains the original key for retry. A replay returns the original preparation effect;
only an admitted GET against the current source/native basis establishes present readiness. No Entry action operand,
revision, incarnation or writer changes. Preparation uses the existing owner command fence; Entry writers and backfill
atomically invalidate the population version, and the existing purge cleans derivative keys in batches.

One account retains one selected-language generation. A policy, population or complete source-basis change starts
bounded cleanup/build before the replacement is installed. Pages bind the exact key/language policy, source basis,
materialized generation and population, account authentication lifetime and effective query. Rename, ownership changes,
source denial, hidden identities or incomplete maintenance cannot silently fall through to an older index or a date page.

The root `KernelClient` exposes the route, row coverage and preparation response. The opaque `next`
remains authoritative. Content installs `ShelfTitleSource` from `shelf-title-source.ts`. Its bounded
whole-source version accounts for all relevant foreign title and disclosure changes. Its exact batch of
up to 100 Subjects must cover every disclosed identity or report unavailable. The native factories fail
closed without this port.

## FULL personal shelf row facts

Both the compatibility `/v1/libraryEntries` page and native ordered shelf pages use the shared
`attachCollectionListFacts` boundary for FULL rows. It receives only the returned original rows (at most 100),
forwards `Accept-Language`, batches current Type-selected Semantic facts and the shared summary/cover projection, then
rereads the same native page before disclosure. Equality covers the ordered returned rows and lookahead presence;
opaque expiring next-cursor bytes are intentionally not compared. Missing or denied identity removes that row;
visible subjects without configured values retain `facts: {}`. BASIC remains unchanged.

The optional `viewerFacts` page is assembled afterward for the authenticated caller. Its `current` form preserves
present zero, clear/absence, and row-level unavailable values. Its value-free page-level `unavailable` form reports
`identity`, `currentness`, or `response_limit`. This overlay remains separate from private score ordering. The default
shelf reader supplies Content's same-RR owner identity/currentness binding for personal-score order. The order remains
unavailable while its index is being prepared, identity repair is active, or voter standing is ineligible; otherwise
the owner-selected order is executable as described in [personal-score shelf ordering](../../../../docs/capabilities/library/personal-score-order.md).
