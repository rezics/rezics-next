# Library shelf contract

Read one account’s private status counts, sorted entries, active sessions and type facets.
[`shelf-contract.ts`](shelf-contract.ts) exposes the native read interfaces.

- [Ordering, title preparation and FULL facts](shelf-ordering.md) cover what the viewer sees.
- [Storage and projection](shelf-storage.md) covers private keys, writes and bounded generation swaps.
- [Maintenance](shelf-maintenance-ops-contract.md) owns initialization, repair and recovery.
- [Bulk operations](bulk-contract.md) have their own command and confirmation boundary.

## HTTP

`GET /v1/libraryEntries` gains a shelf mode that is on exactly when `orderBy` is present. Without `orderBy` the route,
its payload and order (`updated_at DESC, subject_id ASC`) stay unchanged. Its cursors also migrate to the shared opaque
helper; old readable HMAC tokens are refused. `direction`, `type` and `genre` without
`orderBy` are `400 invalid_request`.

| Parameter | Values |
| --- | --- |
| `orderBy` | `lastActivity`, `finishedAt`, `createdAt`, `personalScore`, `priority`, `title` |
| `direction` | `desc` (default), `asc` |
| `state` | exact validated profile state ID, optional |
| `type` | exact full primary-type CURIE, optional |
| `genre` | exact native Concept UUID, only with `type=schema:VideoGame`, `view=FULL`, `orderBy=lastActivity` and no `page` |
| `view` | `BASIC` (default), `FULL` |
| `limit` | 1 to 100, default 20. |
| `cursor` | opaque, at most 4096 characters |
| `page` | 1-based private date page, mutually exclusive with `cursor` |

For a genre, seek one raw window of the viewer's tracked games. An owner without a game Type key has
an empty first window. In the existing FULL fact batch, address each game's exact `schema:genre` slot
by target instead of sampling the first three relations. Keep only currently disclosed links to that
visible Concept. This uses the normal slot, provenance and identity checks, with no per-game reads or
additional slots beyond the card budget. A missing, hidden or reclassified match leaves a gap. Return
the raw window's `next` even on an empty page. Do not scan ahead or use unfiltered totals.

For an explicit `page`, the private reader returns `navigation` with the requested `page`, total tracked
`pages`, last directly selectable page `through`, and `sparse` if FULL omitted works. Counts describe tracked
entries before FULL disclosure, never the number of publicly readable works. Only date orders with no state or
one of the five maintained state buckets qualify. The exact resolved Type applies to both count and page.

The admitted repeatable-read snapshot reads maintained counters, then finds a predecessor from the nearer
end of the matching date index, scanning at most 4,096 ordered keys. The ordinary reader seeks from its exact
date and subject, preserving null placement, ties and timestamp precision. All pages are selectable up to
8,192 entries. Larger sets expose the bounded prefix through `floor(4096 / limit) + 1`, then use the ordinary
opaque `next`. A request past `through` returns the current metadata with no rows or cursor. Page one of an
empty shelf remains a normal empty result. Page numbers never enter the cursor binding. Revalidation checks
the page metadata along with the rows and lookahead.

The response carries `libraryEntries` and `next`, plus `viewerFacts` for a nonempty admitted response and
`scoreQuestion` for personal score order when supplied. Each item has the BASIC entry fields (`subjectId`, optional
nullable `incarnationId`, `state`, `audience`, `revision`, `createdAt`, `updatedAt`) and the shelf fields below.
FULL adds authorized `subject` and `facts` on the entry. The embedded session never gains a subject.

- `lastActivityAt`: RFC 3339.
- `finishedAt`: RFC 3339 or `null`.
- `priority`: owner-local rank `1`–`100` or `null` (Unranked), present only for `orderBy=priority`.
- `activeProgressSession` is null or the BASIC session fields plus required `presentation`, in both ordered views.
  The closed BASIC fields are `id`, `subjectId`, `versionSubjectId`, `mode`, `unit`, `total`, `amount`, `locator`, `position`,
  `completedUnitCount`, `state`, `revision`, `startedAt` and `completedAt`. Keep exact decimal strings and nulls.
  Use the maintained count for completed units. Exclude account and transaction IDs, private pins and sparse units.
  Label assignment tiles retain the closed BASIC session alone.
- Historical `presentation` uses the primary unit from the session's accepted release. A validated matching unit
  supplies its label selected by `Accept-Language`, the selected language, its count forms and any dimension.
  Selection applies to every ordered view, independent of title ordering. Fall back only within this release. A missing pin or unknown unit yields
  `meaning=unknown`. Missing, malformed or mismatched retained definitions yield `meaning=unavailable`. Neither
  fallback supplies label fields. Structure stays unverified and recording unavailable. Never infer meaning from a
  current subject, unit code or another session. Web preserves the numeric value when meaning is absent.

The Continue row is `state=in_progress&orderBy=lastActivity`. Defaults are the web's choice, exported as
`SHELF_DEFAULT_ORDER`: completed `finishedAt`, planned `createdAt`, every other exact profile state `lastActivity`, all `desc`.
The personal Library selects this native route explicitly on every layout. Its URL carries `orderBy` and `direction`
through route validation, the server function and generated client. Sort changes reset the page and cursor. State filters
use their adopted default until the URL specifies an order, then preserve that explicit order. Layout/size changes
and next-page links preserve the effective sort/filter and cursor. A rejected stale cursor restarts the same query
and displays a restart notice. Label shelves retain their native assignment order and receive no date parameters.
Only the three native dates have sortable table headers; title/type/status remain plain headings. Sort controls
require both advertised entry-list and progress-list admission; current native Access still decides every read.
The profile supplies exact state labels and choices; summary tabs retain their existing legacy bucket meanings.
No new content-family declaration or state coercion is introduced.

Priority order reads the retained entry population before applying the keyset limit and joins the current
`entry_personal_fact.priority` in the same native statement. Ascending uses ranks `1` through `100`; descending uses
`100` through `1`; `null` is last in both directions, and tied ranks use Subject UUID ascending. A page explicitly
returns the accepted rank or `null` for Unranked. It makes no per-row annotation request and adds no public Collection,
feed or Search field. Cursors bind the existing account, query, order and direction; their after-key is the canonical
decimal rank or `''` for Unranked, followed by Subject UUID. Traversal stays live: after a priority edit, the next page
uses current ranks against the existing keyset boundary rather than a retained snapshot.

The priority page runs one owner-scoped native selection with a `limit + 1` lookahead, then the existing batched
session read for emitted rows. At the maximum page size, at most 101 candidate rows leave the SQL statement; filtering
and ordering still cover the full current owner population. The query joins only current `entry` and
`entry_personal_fact` rows and does not load annotation history or issue per-entry reads. Growth fixtures exercise
independent owner populations of 64, 512 and 4096 rows plus same-scale foreign account and route pools. They assert
ordering and scope. Throughput and latency need separate measurement.

`GET /v1/libraryShelfSummary?type=` returns `{tabs}`. `tabs` has the keys `all`, `in_progress`, `planned`, `completed`,
`paused`, `dropped`, `collections`, each `{total, shown}`. `total` ignores the type filter and `shown` applies it; without
`type` they are equal. `all` is the entry count. `collections` is the account's active Collections and ignores `type`.
Counts measure Entries rather than Works, progress, loaded rows or Collection members. Custom states outside the five
legacy buckets still contribute to `all`. Counts and separately admitted shelf rows are independent observations.

The Web transport seam is `readShelfSummaryCurrent` / `loadShelfSummaryCurrent` in
`apps/web/src/library/shelf/shelf-summary-read.ts`. It derives `ShelfSummary` from the installed root `KernelClient` method,
performs one no-store GET with only Entry-list authority, validates all seven safe nonnegative count pairs, and returns
`{sessionSubject, authorizationAgrees, requested: {type, locale, source}, page}`. The page discriminates loaded,
signed-out, closed, denied, preparing and unavailable; only loaded includes a summary. No omitted or refused observation
means zero. A consumer must retire this envelope on originating session/account/type/address/locale changes before
rendering counts. This transport does not establish browser currentness or authorize a command. Existing writers and
their revision, incarnation, original-key retry and recovery operands retain command ownership. Native growth and
mounted navigation/acknowledgement measurements remain required; this boundary supplies no population-cost proof.

The current Web route mounts one Entry-list-admitted summary observation for its viewer, exact Type, source address
and locale. The heading and separate count navigation share it outside the eight Collection pins. The five legacy
bucket links use exact native state IDs and preserve sort/display/Type while dropping cursors; profile controls keep
command ownership. Missing, preparing, refused and failed summaries never mean zero or remove rows. Progress-list
refusal does not retire an Entry-list-admitted summary. Known shelf state/delete/restore acknowledgements discard any
pre-write summary and offer a deliberate count refresh; uncertain commands retain their existing recovery operands.
The same-origin page referrer binds server-function summary provenance to its source address.

First-use guidance requires an exhausted, ready, unfiltered Entry page and a current complete summary with
`all.total = 0`; otherwise an empty page describes only that page. Summary refresh does not restart row commands.
Group registered provider imports under one localized first-use region, gated by `library_entry.put` admission.
Only signed-in navigation contributions with that operation supply usable import links and their routes and labels.

`GET /v1/libraryShelfTypes?limit=&cursor=` returns `{types: [{type, count}], next}` in stable private UUID order
(the UUID is not returned). Counts are the account's entries of the type in any state. Limit 1 to 100, default 20.

Every new path is `x-exposure: gate:personal_library` and `x-action: library_entry:list`; the summary and the facets
need no progress authority because they carry no progress.

### Default producer composition

The HTTP kernel binds `createDefaultShelfReads` to the existing `createShelfMaintenanceOps` factory with its configured
pool, installed Access, lazy WorkClient and clock. This adds no pool, worker lifecycle or queue. Before the final RR
checkout, an admitted bounded current-state gate probe can request the original guarded owner initialization command.
That command authorizes before receipt lookup, rechecks under the native gate lock, and publishes an advancement event
only when it actually installs initialization. Warm page, summary and facet reads create no initialization receipt or
event. An absent gate alone never establishes empty: only the original exact owner `hasEntries`/`hasCollections`/
`hasSessions` decision publishes an empty nil generation. Nonempty owners retain the native durable backfill intent;
the existing maintenance worker/recovery resumes bounded pages using the original identity-only source preparation
and private Type allocator. Reads remain unavailable until committed complete producer state is published.

The same RR client as each page/metadata read proves initialized, open, ready native owner state, a current active
generation and owner epoch. Missing, moved, rebuilding, purging or otherwise unproved currentness is unavailable.
Summary keys and facet discovery bind the exact active `shelf_count.generation_id`; returned dictionary values bind
that generation's positive type count and the exact private `(route,account_id,type_id)` identity. The dictionary
itself has no generation column. Sparse absent counters mean zero only under this complete producer proof. Retained
generations never contribute a duplicate count. Cursor bindings include both the owner epoch and active generation,
in addition to the original viewer, query and partition epoch. Entry incarnation CAS guards survive every date shape.

### Authorization

All three are owner-only and private. Anonymous callers get `401`; suspended, fenced or stale-authn owners and callers
without the scope get `403 forbidden`; another account sees only its own library. The shelf mode additionally needs
`progress_session:list` and the `reading_progress` gate, because `lastActivityAt`, the order and the embedded session all
disclose progress. A token with `library_entry:list` alone gets `403 forbidden`, and a closed `reading_progress` gate gets
`403 platform_closed`. There is no entry-only fallback. No new action, scope or grant exists, and the old list does not
depend on either progress control. The list route calls `admitShelfRead`, which checks the scope and then calls the shared
`admitGroup` of `access/gates/admission.ts` with group `reading_progress` and `clientAction` `progress_session:list`. No
shared module changes: that function already exists and is the interface this read needs.

### Cursors

All touched entry lists and facets use the async shared opaque helper through `ShelfCursorCodec`, structurally identical
to `encodeListCursor`/`decodeListCursor`: existing `KeyRing`, `{route, viewer, query}`, `{epoch, after}`, and required
`now: Date`, returning promises of string / existing `CursorResult`. It uses the kernel's tokens and clock, accepts current
and previous keys and supplies no local cryptography or wall-clock default. Abstract types do not import its runtime.

`shelfCursorBinding(accountId, query)` returns route `GET /v1/libraryEntries`, viewer account id and the effective
`{state, typeId, orderBy, direction, limit}` plus the exact `genre` when supplied. `normalizeShelfQuery` gives missing state/typeId `null`, direction `desc`,
limit `20`; orderBy is required for shelf mode. Normalize once and use the SAME resolved predicate for SQL and binding.
Resolve the public full type exactly in the owner's dictionary before decode. Never put raw type text in AAD or after.
`shelfTypeCursorBinding(accountId, limit)` uses route `GET /v1/libraryShelfTypes` and query `{limit}`. The caller supplies
the validated effective limit, including its default. Neither binding contains cursor or presentation view.

The old-mode entry list uses the same route/viewer but query `{state: state ?? null, orderBy: 'updatedAt',
direction: 'desc', limit}`. This distinct order prevents an old-list token from becoming a shelf position. Do not accept
old HMAC tokens on either mode. Changing owner, state, resolved type, genre, order, direction or page size, using another list's
token, tampering or expiry gives `400 invalid_cursor`; a partition-epoch mismatch gives `409 stale_cursor`.
Shelf after-keys are exact stored timestamp text (microseconds kept, `''` for null finished date), canonical priority
rank (`1`–`100`, `''` for Unranked), or score key, followed by subject UUID;
facet after is only the last emitted private type UUID. No timestamp passes through `Date`.

Walking is a live traversal: every entry appears exactly once while the data does not change. Under concurrent writes a
continuation resumes from its key. An unseen entry whose key moves before the boundary is not returned until the next first
page; a seen entry is not returned again unless its key moves back after the boundary (delete and recreate). There is no
snapshot retention and no transaction held across pages. A client deduplicates by `subjectId` and restarts on refresh.

## Semantics

- `lastActivityAt` is the later of the entry's `updated_at` (create or state change) and the latest change of any progress
  session of this account and subject: start, record, complete or abandon. An accepted, non-replayed record counts even when
  its value has no net effect; a replay or a rolled-back command counts for nothing. Another subject or account never
  counts. Progress never edits an entry's state, revision, `created_at` or `updated_at`, and never creates an entry.
- Time is the command's authoritative T from the kernel clock. Domain code uses neither `Date.now` nor database `now()`.
  Stored maxima use `GREATEST`, so a later T is never overwritten by an earlier one.
- Deleting an entry keeps its sessions and the subject's progress head. Recreating the entry uses the later of the new T
  and the head.
- `finishedAt` is the latest finish evidence and is never cleared. A command that moves an entry into `completed` from
  another state, or creates it `completed`, sets it to the later of its value and T. A completed re-put sets nothing. A
  session completion sets it to the later of its value and T whatever the entry state is, so a reread that completes later
  advances it. Start, record and abandon never touch it. An entry never finished is `null`; recreating an entry takes the
  head's latest completion. A completed entry without any session gets T of the command that completed it.
- Sorting. `desc` is newest first and ties break by `subject_id ASC`; `asc` is the exact reverse, ties by `subject_id DESC`,
  so one index serves both directions by scanning backward. A null `finished_at` is smaller than every date: last in
  `desc`, first in `asc`, ordered by the tie rule inside the null group.
- `activeProgressSession` is the active session of this account and subject with the greatest
  `(last_changed_at DESC, session_id ASC)`, or `null`. Several active sessions stay legal. Completing or abandoning the
  shown one reveals the next. A reread is a new session id and never borrows a finished one. The choice is unrelated to
  which session set `lastActivityAt`.
- Type. `type` is the subject's primary type from `semantic.subject.type`. Each entry stores its private `type_id`, source
  subject (`type_source_id`, its own subject until a merge), and the observed source stamp. Private state never enters
  a semantic, search or public table.

## Verification

Exercise these paths with real PostgreSQL plans and no planner overrides. A fixture or functional check by
itself cannot establish growth.

- Check date ties, null finish times, all four predicate combinations, summary and full-byte facets in
  [shelf reads](../../test/library/shelf-reads.test.ts). [Ascending activity](../../test/library/shelf-page-activity-asc-growth.test.ts)
  uses populations 256, 1024 and 4096. Exercise page sizes 1 and 48 and classify bounded branch sorts.
  [Active probes](../../test/library/shelf-active-growth.test.ts) grow private session history independently.
- Exercise long prefixes, sibling values and forced digest collisions in
  [type keys](../../test/library/shelf-type-keys.test.ts). Vary input sizes across 512, 8192 and 131072 bytes.
  Check resumable allocation and intact serialization near the release limit.
- Exercise counter and source races in [maintenance](../../test/library/shelf-maintenance.test.ts),
  [heads](../../test/library/shelf-heads-races.test.ts) and [counter writes](../../test/library/shelf-counters.test.ts).
  Grow heads, Collections, holders and zero-use identities independently.
- Check the [FULL final reread](../../test/library/shelf-viewer-currentness-growth.test.ts) after the
  basic owner and selected-session reads. Verify authorization again when the viewer changes.

## Cost

These are derived bounds. `N` is relation population, `s` is the bounded page size, `L(N)=O(log(2+N))`,
`V` counts existing source partitions, `H` counts matching holders and `b` counts input bytes. Track input
bytes, response bytes, examined rows, blocks and statements independently. See [verification](#verification)
for the coverage and limits of each check.

### Shelf page

- Each owner page read performs admission and epoch checks, one fixed keyset selection and one active-session
  statement with at most s probes. Nonempty BASIC makes two page reads including viewer revalidation. FULL makes
  at most three including both fact rechecks. Add the existing authorized subject and viewer fact work separately.
- Across the entire HTTP request, split at most s active sessions into batches of 50. Each batch reads its distinct
  retained digests once, skipping an empty set. At most two release statements and s release rows for s ≤ 100,
  including all revalidation. Each release body is bounded by the definition release byte limit. Charge each
  owner read for pin bytes and the initial projection for release decoding, validation and presentation bytes.
- R O(s), B O(s L(N)) for bounded row sizes, S constant for the page and retained release work. No population
  sort, sparse-unit lookup, progress history scan or current profile lookup for unit labels.
- Check each date branch, tie boundary, active-session lookup and final viewer reread independently.

### Summary

- Touches: exact rollup and resolved type counter keys; Collection rollup ignores type.
- Bound: R O(1), B O(L(N)), S constant. Public full-type resolution adds the separate input-size cost below.
- Grow unrelated counters while holding the selected owner and generation fixed.

### Type facet page

- Touches: positive key/count/length discovery, then only emitted dictionary values; retained zero keys are excluded by index.
- Bound: R O(s), B O(L(N)+s) for discovery plus emitted TOAST bytes; S constant. Transfer/serialization O(emitted bytes),
  bounded by the response byte budget independently of row count. Never fetch all discovered large values eagerly.
- Grow zero-count identities and full-value byte lengths separately. Check the encoded envelope limit.

### Exact identity lookup and allocation

- Touches: one digest root and full-value comparison; on collision only the input's own trie edges and terminal.
- Bound: ordinary path constant indexed rows/statements plus O(b) bytes; collision R and S O(ceil(b/chunk)), B that times
  L(N), plus O(b) hashing/comparison/storage. Staging bounds each transaction's edges; total input work is not constant.
- Force equal digests and vary input bytes independently of retained population.

### Entry and Collection writes

- Touches: entry head lock, entry CAS/delete and sorted counter deltas; Collection command adds one counter delta.
- Bound: command body R O(1), B O(L(N)), S constant, plus existing envelope/source read and separate identity input cost.
  Delete retains head/sessions/dictionary. CAS/replay cannot advance maxima or counters.
- Compare actual counter, entry and source-hook costs as owner-private rows grow.

### Progress start, record, complete and abandon

- Touches: existing session operation, then head lock and a second entry-raise statement. Complete also raises finish.
- Bound: existing operation plus R O(1), B O(L(N)), S constant; unit intent remains independently input-bounded.
- Vary session history independently of the number of unit changes in the admitted command.

### Type sweep and verification

- Touches: authoritative source snapshot, bounded existing-partition visits, holder tuple pages, per-account CAS/counters.
  Event-keyed verification reads current entry/source and retries a bounded number of times per step.
- Bound: sweep R O(s), B O(s L(N)), S O(s) per holder page, plus dictionary input work. Total steps O(V+H/s), including
  empty partition visits. Source/survivor observations are separate when owners differ. Verification has constant row work
  per attempt, plus source/value bytes; no stale worker can lower a stamp across retries.
- Vary partition count and holders independently. Include stale verification and recreation.

### Initialize or inspect a current owner generation

- Touches: indexed account/partition/native gate and current installed Access. Guarded first initialization uses the
  original owner-input EXISTS decision and durable backfill intent; warm reads have no command/receipt/event history.
- Bound: constant indexed readiness work. Existing maintenance continues bounded pages, never a request-time owner scan.
- Check empty and nonempty initialization, missing readiness and repeated owner reads.

### Backfill, erasure and counter rebuild

- Touches: bounded maintenance batches and dictionary continuations under explicit writer/account fences; generation swap.
- Bound: per-batch R O(batch), S O(batch) where per-owner transitions are needed, with separate O(input bytes) work.
  Whole runs are linear in relevant stored rows/bytes; no growing account is scanned in one transaction.
- Check bounded retry, generation swap and erasure across independent growth of each child store.
