# Physical Copy and condition costs

[Library](README.md) · [Cost index](README.md#cost)

Separate Copy primitives and inventory reads from their contextual joins, loan work and geographic subscriptions.

## Physical copy condition primitives

`copy-condition.ts` exports the Library-owned `physical-v1` choices, strict optional-field parser,
`mergeCopyConditionFields`, `copyConditionAdmission` and `presentCopyCondition`. The existing create/update commands
use these helpers after whole-Copy revision checks. Each observation is stored in its own nullable JSONB column with
its accepting kind and profile pin; metadata edits preserve untouched fields, and the parser preserves field presence
so old receipt hashes need no compatibility rewrite. Restore keeps both observations with the ordinary copy row.

Private detail resolves each observation against its exact accepted release and returns distinct not-recorded,
recorded, cleared and unavailable states plus independent current editing advice. Admission examines only the explicit
capability on a released kind. A kind named physical remains unavailable without it.
The [client contract](../../../../packages/client/src/copy-contracts.ts) carries both observations.
[Web](../../../../apps/web/src/library/copies-page.tsx) checks the selected kind on creation and the returned
editing advice on an existing Copy. The [Library contract](../../../../docs/capabilities/library/copies.md#physical-copy-condition)
governs acceptance. Condition edits preserve loan and disposal authority through the original copy revision and command.

Helpers inspect two fields and eight fixed values, with constant CPU/bytes and no pools, SQL, network or history
walk. This is not a bound on the eventual caller. Its native 64/512/4096 growth cases must include original repeated
command operations, owner/foreign observations and rechecks, accepted/current release lookups, raw keys/lookahead,
serialization, retries, retention and cleanup across all participating pools under the same request deadline.
Measure the composed operation separately from these primitives.

## Copy application boundary

`contract/copy-*` owns values/envelopes; `core/copy-*` normalizes input and composes nine-axis plans. `application/copies.ts` owns account-first
admission, receipt-safe preparation, mutations, restore authority, sparse keysets and final fences.
Ports retain actor, Pool/transaction, attempt, command-time witness, deadline, receipt classes/work. Access owns
account/state/share SQL/bounds; Semantic supplies releases/list context.
Server/worker and standalone factories share producers/runner; session work consumes its existing contract.

Use `test/library/copy-application.test.ts` for admission, contexts, replay, final fences, sparse inventory
and restore authority. Check native costs, Financial composition and the Web journey separately.

## Copy create

- Touches: An account admit, one subject resolve, and one `copy` insert in the owner partition. The event subject is the account id. The payload carries the copy id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the admit, the resolve, authorization and the envelope.
- Growth check: `test/library/copies.test.ts`: `statement counts stay equal at three scales of unrelated copies`. Create keeps statements and rows constant and blocks logarithmic at 1, 8 and 64, with no sequential scan on `library.copy`.

## Copy update

- Touches: An account admit, then a body of three statements: `FOR UPDATE` on the owned copy primary key, one primary-key read, and one compare-and-swap update. A foreign or missing row is not found. The event subject is the account id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus the admit, authorization and the envelope.
- Growth check: `test/library/copies.test.ts`: `statement counts stay equal at three scales of unrelated copies`. Update keeps statements and rows constant and blocks logarithmic at 1, 8 and 64, with no sequential scan on `library.copy`.

## Copy delete

- Touches: The same admit, lock, primary-key read and revision check as update, then one primary-key delete. The event subject is the account id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus the admit, authorization and the envelope. The same shape as update, with a delete in place of the update.
- Growth check: `test/library/growth-personal-writes.test.ts`: `Copy delete has constant rows and statements as copies grow` checks the whole command at scales 1, 4 and 16 while the owner's copies, other accounts' copies in the same and another partition, Access accounts, receipts, outbox events and write-basis rows grow by 500 × scale per relation.

## Copy read

- Touches: A repeatable-read snapshot, one account admit, and one `copy` primary key. A missing or foreign row is not found.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the admit and begin and commit.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Copy read has constant rows and statements as copies grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's copies, other accounts' copies in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

Owner detail alone additionally accepts `presentation=FULL`, independent of summary `view=FULL`.
[Profile consumers](../../../../docs/capabilities/library/profile-consumers.md#owner-copy-detail-and-current-status-advice)
owns the exact DTO, qualified current status advice and adopted kind/status provenance split.
`copy-presentation.ts` reads each accepting kind/status release by exact digest. `copy-store-read.sql` reads one live
owner row and private pins. `readPresentedCopy` renders inside before/final owner, principal/denial, partition,
copy/pin and source-version checks, releasing each home before visiting another. Unknown raw
kinds stay unknown; release failures neither prove retirement nor block independent summaries. Reads neither write
nor return accepting metadata.

The constant bound includes two exact owner reads, account/Access/partition checks, at most two deduplicated accepted
release reads, one current profile read and final source probes; no history walk or per-list-row release reads.
Fixtures cover accepted/renamed/retired labels, unknown/unavailable, disclosure and final fences. Metadata, Undo
and the initial 720-hour restore window retain their contracts.
Creation captures separate `kind_profile_pin` and `status_profile_pin`; explicit status edits replace only the latter,
metadata edits preserve both, and `library_profile_pin` stays original.
Restore resolves kind/status independently. Whole-row
Terminal `account-fact-purge-copy.sql` erases both pins with no orphan store or participant.

## Copy page

- Touches: A snapshot, an admit, a partition-epoch read, and one keyset on `copy_account_created` `(route, account_id, created_at, copy_id)`. The first fetch is `min(100, s + 1)`. When `s` is 100 and that fetch does not already show a further row, a second limit-1 probe runs. The cursor is bound to the account.
- Bound: `R` `O(s+1)`, or `O(s+2)` with the probe. `B` `O(L(N)+s)`. `S` is 1 or 2, plus the admit and the partition read.
- Growth check: `test/library/copies.test.ts`: `statement counts stay equal at three scales of unrelated copies` lists with limit 1 and classifies statements and rows as constant and blocks as logarithmic. `test/library/entry-store.test.ts`: `entry write, entry page and copy page touch the same rows and statements at three scales` pages copies at limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan.

## Owned purchase summary

The [private summary](../../../../docs/capabilities/library/copies.md#how-you-got-a-copy) requires the first
BASIC page for one Subject filtered only to owned copies. Each existing observation and recheck
adds one [statement](copy-owned-purchase.sql) returning one row of two booleans. Its two
`EXISTS` probes use `copy_account_subject_purchase` on route, account, Subject and answer,
restricted to live owned rows. One seeks `purchased`, the other seeks null. The additional work
per snapshot is constant in statements and returned rows, logarithmic in index blocks. No
continuation pages or extra client requests are needed. A changed result fails revalidation.

## FULL copy list context

`GET /v1/copies?view=FULL` retains one native copy row per copy ID, including repeated Subject IDs, and adds the
existing FULL `subject` summary plus a per-row `context`. BASIC and the default view retain their response shape.
`copy-list-context.ts` rejects more than 100 raw rows before Semantic IO, counts duplicates toward that bound, reads
identity mappings and summaries in batches, and calls the current native list-presentation facts reader once for the
mapped raw page. The existing reader admits at most four Type-selected properties and three actual values per
property. Context preserves those Facts, including language maps and year/month/day precision, but removes
`schema:exampleOfWork`: today's reader cannot distinguish a complete disclosed association from withheld relation
targets. The row therefore reports `unsupported` until Semantic delivers that smallest completeness-aware shape;
it never chooses the first relation or turns `copy.subjectId`, acquired date or a release digest into a Work/edition.

Context states are `available`, `scope`, `withheld`, `missing`, `unsupported` and `unavailable`. Hidden contexts
contain no Subject or Work IDs. The repeated serialized context array is capped by the explicit 65,536 UTF-8 byte
response limit installed for this projection; overflow changes rich contexts to `unavailable` as a whole, never a
truncated identity list. The account home is released before Semantic work. The active Semantic release head and
digest are observed around composition. After the final Semantic observation, the same account page, ordered copy
rows/revisions, lookahead and account partition epoch from the page transaction are reread and compared before
return. Semantic
failure leaves private copy rows usable with unavailable context; a moved native page or account epoch refuses the
response. Context adds no command, mutation, status action, deletion right or loan authority; detail presentation
continues to use its exact retained vocabulary pins and current source admission.

- Bound: at most 100 raw copies, 100 original mappings, 200 summary keys (the existing summary reader accepts 256),
  one list-facts batch of at most 100 raw mapped rows, and 65,536 UTF-8 context bytes. Include both native page reads,
  both page-transaction partition observations, active-release head observations, before/after identity mappings, all
  list-presentation negative facts, related-item authorization and labels, summary/covers, JSON serialization,
  repeated rows and request deadline in the caller's cost.
- Growth check: `test/library/copy-context-growth.test.ts` authors all-pool 64/512/4096 unrelated Semantic and copy
populations for the whole FULL route.

## Copy list by subject

- Touches: A snapshot, an admit, a partition-epoch read, and one range of `copy_account_subject_created` for `(route, account_id, subject_id)`. The page fetches at most `limit + 1` rows. At the maximum limit, it uses the same one-row probe as the unfiltered page when the first fetch has no extra row. The stored subject id is matched directly, and the cursor is bound to it.
- Bound: `O(limit)` rows and statements per page, independent of the account's copies of other subjects and other accounts' copies of the same subject. `B` is `O(L(N)+limit)`. The page uses one statement or two with the maximum-limit probe, plus the admit and the partition read.
- Growth check: `test/library/copies.test.ts`: `subject-filtered copy page keeps statement counts equal at three scales of unrelated copies` keeps statements and rows constant and blocks logarithmic at 1, 8 and 64, with no sequential scan on `library.copy`.

## Copy inventory by native kind and status

`GET /v1/copies` accepts optional exact `kind` and `status` identifiers. Either predicate may be used alone or with
the other predicate. Every tuple is supported with or without exact `subjectId`. In the absence of shelf and
platform selectors, the page predicates reach their leading owner/predicate/order indexes before keyset lookahead
and `LIMIT`. An omitted operand preserves the
existing population. Non-string, malformed or unknown query operands are refused as invalid requests; a well-formed
unknown identifier is an exact query with an empty result. No filter infers a write or changes a copy.

The cursor binds account ID and authentication lifetime, client/requesting actor, route, exact Subject, kind, status,
platform and shelf selectors, fixed `(created_at, copy_id)` ascending order and the native partition epoch.
Timestamp and Copy ID remain a deterministic tie-breaker. A changed native basis is stale; a cursor from another account or predicate is invalid.
Edits keep current-keyset behavior: a page is read from the current rows, not a hidden snapshot or a page-refill loop.

The [Web ISBN visit](../../../../docs/capabilities/library/copies.md#check-a-book-by-isbn) cannot
answer from the open inventory window. A matching Copy can be the 101st row or
outside a selected location. One [ISBN lookup](../semantic/docs/releases.md#find-editions-by-isbn)
checks up to eight distinct originals with a current Global ISBN plus lookahead.
Each pair on screen reads current public facts for at most two Editions.
Only the selected Edition incurs an indexed owner, Subject and
physical kind window, with the ordinary FULL context,
options and optional missing Subject summary read. Each visible page adds at most one
[open loan summary batch](cost-personal.md#private-physical-copy-loans) for up to
100 IDs. The 101st matching row needs an explicit continuation. Replace the page
on advance, retain at most twelve recent decisions and reread on reselection.
One invalid cursor may restart the first window. A successful save uses ordinary
Copy creation and leaving refreshes the original window once. The inventory uses
its existing indexes. Combined latency remains unmeasured.

Physical shelf filtering uses the Copy's saved location text. `location` matches the exact stored text, including
case and whitespace. `locationState=unassigned` selects SQL NULL. An empty saved location remains distinct from
unassigned, and supplying both selector forms is invalid. The private response uses `private, no-store`.

Without a platform filter either shelf selector uses the live owner/location index before paging.
A [platform filter](imports.md#platform-references-on-copies) takes precedence as the index for the raw window.
Additional Subject, kind and status predicates are evaluated over at most one indexed window. Such a page may be empty and still
have a continuation from its last inspected key. The same exact criteria and location mode are required to resume
it. Readback compares the retained frontier even when the visible rows are unchanged. Omitted location preserves
the existing indexed combinations and cursor binding.

Filter choices are bounded distinct seeks over the owner's live native values, not a Copy collection or per-row
Subject/profile hydration. Up to 64 kind IDs and 64 status IDs are returned. Each label uses a deterministic
representative row's exact retained accepting profile pin; the current profile never renames an old value. A readable
pin without that ID is marked `unsupported`; a missing or unreadable pin is marked `unavailable`. Empty arrays with
`state: available` are a real empty vocabulary; an over-limit or failed vocabulary read is `unavailable`, never an
empty result. Filters and option labels grant no action. Existing current `statusEditing` evidence and exact command
operands, revision and idempotency key remain the only action authority.

All optional Subject/kind/status tuples use native indexes, and labels come from the earliest retained copy's
exact profile pin with an explicit unavailable marker when that meaning cannot be read.

- Bound: each native snapshot returns at most `limit + 1` page keys and one optional limit-1 lookahead, plus at most
  65 bounded distinct seeks per option dimension. The request reads the page/options twice around exact profile
  meaning observations, under the same live deadline; cursors, rows, option keys and partition epoch must still match.
  At most 128 deduplicated pinned releases are read, option serialization is capped at 65,536 UTF-8 bytes, and no
  Subject hydration is performed for option rows. Include both snapshots, authorization checks, raw keys, lookahead,
  profile observations, negative reads, serialization and cleanup in the caller price.
- Growth check: `test/library/copy-inventory-growth.test.ts` varies matching and nonmatching retained copies separately
  at 64, 512 and 4096, across owner, same-partition foreign and other-partition pools, while holding profile meanings
fixed.

## Geographic condition subscriptions

An account admitted by the explicit `geo_read` gate can save up to twenty private conditions. A condition selects an
approved Earth AdministrativeArea by Subject ID or a fixed CRS84 center and a radius from 1 to 100,000 metres.
Administrative areas use the current adopted polygon with the Geo intersection predicate. Radius uses the Geo
ellipsoidal distance predicate. Saving a radius retains the submitted fixed center. The subscription manager has
no device location permission, observation stream, or background location record.

Current readers need `geo:read`. Create, edit, pause, resume and delete need `geo:subscribe` with own-account
authority. Reads are private and uncached. Writes use native idempotency keys and an exact expected revision for
existing subscriptions. A changed active revision starts a new enrollment at the command's authoritative time.
Enrollment is silent. A source committed before its cutoff does not generate a notice, and an edit, pause or
delete immediately removes the old revision from disclosure. The manager reports an unavailable boundary when an area
cannot be verified. The person can still manage their other subscriptions. Source changes never recreate a missing subscription.
An account erasure deletes the saved criteria through the Library participant and its Inbox through Content.

Gazetteer point adoption supplies exact original before and after versions through the native outbox. Work
rechecks the retained, permitted source, current projected version and native Subject disclosure. A publicly
readable new point entering or leaving a saved condition can generate an Inbox notice. Withdrawal, unsupported
or withheld geometry, superseded versions and private Subjects do not provide a visible notice. A change to an
area boundary changes its current query and can hide an existing notice whose geometry no longer matches. A
boundary change alone does not publish a place event. Public Realm work adoption can notify for an approved
point attached to the published Subject or one of its currently public Place relations. At most nineteen
disclosed Place relations and the target itself are considered within the bounded activity read. Missing
complete relation proof refuses the activity. The exact current public publication also has to remain readable.

The worker seeks one page of twenty candidate subscriptions by area Subject or by 5-degree radius-center cell
and subscription ID. Its coarse inverse considers both Gazetteer versions and wraps at the antimeridian.
Work holds no recipient transaction during Geo or Subject reads. Inbox finalization applies the existing native
notification preference and uses an opaque ID derived from the subscription revision, target, original event
and transition. The recipient transaction fences the active subscription and direct grant and makes the
notification decision durable. Retrying a lost acknowledgement reuses it. Inbox list, count and detail
recheck current grant, subscription, target, source and condition. The notice body carries neutral copy and a
native Subject destination. Content erases and expires its opaque context with the notice.

Acceptance sources are `test/library/geo-subscription-work.test.ts`, the account route and erasure suites,
the Content Inbox assertions, and the Web geo-subscriptions transport and mounted journey.
The cross-owner native journey uses a publicly approved place entering, leaving and returning, a public Realm
publication with a Place, matched and overlapping saved conditions, and changes of gate, preference, source
adoption and account state while delivery is in flight.
