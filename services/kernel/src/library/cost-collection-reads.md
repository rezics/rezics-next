# Collection read and presentation costs

[Library](README.md) · [Cost index](README.md#cost)

Price raw reads, comparison, pins and viewer-dependent presentation separately from listing discovery.

## Collection read

Every Collection checkout, source snapshot, public-generation read, maintained count and pair seek shares
the original visit deadline; uncertain transaction clients are discarded without post-expiry rollback.

- Touches: `collection:read`, with public eligibility. Eligibility reads the Collection primary key once into a sink, and the load does not read it again when that sink has seen the row. A repeatable-read transaction may also read the viewer account. Public and unlisted rows are returned. A private row is returned only to a live grant-capable curator.
- Bound: The Collection point is `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the account read when the viewer is an account, the Access check, and begin and commit.
- Growth check: `test/library/growth-collections.test.ts`: `Collection read has constant rows and statements as collections and its members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe.

## Read next

A last-used or title lookup can miss an older queue outside the directory window and a same-name list
can be unrelated. The selector uses one [declared primary-key point](collection-directory-bounds.ts)
on the curator's route, replacing directory and logical-builtin enumeration. Existing owner checks,
presentation and terminal partition and resource checks still apply. The client reads that selector
twice around one FULL member page, once for a missing header. It compares the revision and forwards
the opaque next position even on a sparse page. No full queue is loaded. For a queue, BASIC and FULL
seal `revision + orderEpoch + 1` so a reorder across the boundary invalidates both positions.

An edit pays one selector and one existing member command. An add also reads one exact Subject and the
first add creates one private Collection. These requests do not scale with directory size. For a stable
queue of N raw placements the reader needs max(1, ceil(N / limit)) pages, at most 100 placements per
page. Each edited list can invalidate a visit and require a fresh read. The client never loops on a
moving target. Native positioning and [repair](collections.md) retain the Collection limits.

For an exact duplicate check the first match may be placement 101 or occur many times. Repeating a
queue walk for C continuation candidates would cost up to C × N placements. On the owner selector
`readNextSubjectId` adds [one live point](read-next-membership.sql) per candidate against
`collection_member_identity_original` in the same repeatable-read snapshot as the revision. Count
one statement, at most one returned UUID and logarithmic index blocks even for a negative. No membership
point is needed before creation. Every probe also pays the ordinary [target disclosure](member-target.ts)
for one Subject, including misses. The response echoes the selected ID and presence only. A different edition
or a removed occurrence never counts. An append still needs the original revision or the unique
creation receipt. [Personal rules](../../../../examples/agents/rules.md) recheck before and after a write.

## Direct Collection Search

[Visitor admission](direct-collection.ts) derives a separate window for public and unlisted curated Collections
viewed by someone else, and selected public outputs including their curator. The ordinary owner overflow decision
is unchanged. [Larger windows](../../../../docs/capabilities/search/sources.md#direct-reads) require a complete terms or
predicate projection on both captures, including every selected and rejected terminal. The projection keeps
the shared `64 + 16n` row and 4 MiB limits across the opening and its keyword close. At 150 distinct homes,
a keyword needs five groups of at most 32 single-key homes. Each [Realm figure proof](../rating/cost-realm-order.md#exact-standard-realm-batch)
can cover the entire selection in one 256-key batch. These are additional point reads. They supply no
extra candidate allowance.

For n placements each observation pays one source seek of n+1 and up to n [pair decisions](direct-collection-visitor.ts).
A successful curated seek settles n before disclosure. At 100 slots, 150 placements can consume all 600 candidates.
Reserve both lookaheads for sealed output, allowing 149 originals. Restore actual source originals before disclosure.
Use the same shrinking allowance after projection, including on an empty page. Earlier receipts authorize no work.

Each batch takes at most 100 pairs. The anonymous statement charges one checkout, six points per distinct endpoint
including inner misses, 16 fixed rows plus 20 per endpoint, and one possible empty packet.
The [verified bearer](../semantic/private-subject-disclosure.ts) pays its own viewer and endpoint probes with current
standing, complete empty membership inverse and local denials. Recheck Collection permission, live generation or
seal, exact mappings, and all decisions. Additional [physical limits](../../../../docs/capabilities/search/filtered-list-cost.md#budgets)
still apply independently of compatibility accounting.

## Maintaining shared titles

The [shared sweep](canonical-shared-heads.ts) checks one additional title header per candidate. On a miss or
after publication it can [seed](collection-title-seed.sql) one pending build under a locked, complete curated
cut. Only active, public or unlisted stored Collections qualify. The existing recovery sweep covers interrupted
setup. No reader can enqueue preparation or supply title bytes.

One [publisher](collection-title-publication.ts) owns the base-change prefix for the installation. A fresh
turn observes one barrier and at most 101 changes with no upper filter. It [seeks by Subject](collection-title-fanout.sql)
for up to 100 of them, paying one exhaustion probe per Subject and one successor per affected build.
At 100 matches the next turn resumes that exact Subject strictly after the last build. Even an overwritten
marker leaves the original change and its ceiling intact. The [same commit](collection-title-publish.sql)
marks affected registrations, wakes ready builds and moves the checkpoint only through exhausted Subjects
and never past the opening barrier. A stale version moves nothing. Reset or lineage loss replaces the epoch.
An empty directory needs no barrier.

The [Search worker](../search/collection-title-maintenance.ts) runs change publication and
list maintenance independently, with one turn in flight per task per worker. Each has a
three-second deadline. When behind, allow at least 25 ms after work or 250 ms with a waiting
pool client. When caught up, publication waits 250 ms and list maintenance one second.
Failures back off independently to ten seconds. The extra publisher can consume a second
worker connection. A slow title analyzer cannot hold the publisher's turn.

At 100 distinct unrelated changes/s, 100-key batches must complete more than once per
second to clear a backlog while writes continue. With `r` complete batches/s, an hour
of such changes needs at least `3,600 / (r − 1)` seconds to drain for `r > 1`.
Count fan-out continuations, busy barriers and lost claims against the same service time.
One thousand ready lists on a ten-minute audit cycle add about 1.67 list turns/s before
any actual edits. Measure each rate separately under the [mixed workload](../../../../docs/areas/performance.md#acceptance).

- One publisher turn reserves 301 candidate keys (101 changes, 100 reverse hits and 100 settlements),
  100 witnesses, 8192 native rows, 2048 points and possible misses, eight statements and 256 KiB.
  Over U disjoint changes the publisher needs U reverse misses plus prefix lookaheads, independent of list
  count. Fan-out adds one hit per affected registration and an extra seek at each continuation. A popular
  Subject can affect every build. A changed original and terminal can both require proof.
- Each [list turn](collection-title-index.ts) rotates one due header. Failures leave the lease reclaimable.
  The first [settlement](collection-title-apply.sql) pins both the serving format and the verified physical
  installation. Every later write, including an empty ready check, must match both, the source generation
  and basis, the publication epoch and the ticket version. A different format or installation retires the
  build. The next sweep can start a fresh build after withdrawal.
  Ready lists get a source and format audit after ten minutes. Active work, withdrawal and corrections
  rejoin the due order immediately. The first scan registers up to two [reverse edges](collection-title-register.sql)
  per raw support before observing its title. An earlier missed edit is covered by that later observation.
  Replay cannot clear dirty stamps. Settlement acknowledges only the exact stamps read before projection.
  Scans and corrections require an empty dirty prefix under the same build and epoch before serving.
  Reader-specific change checks and fresh authorization still apply, including at close.
- Each list turn reserves [metadata](canonical-source-bounds.ts) plus 464 candidates (100 supports, up to 200
  registrations, 100 key writes and 64 possible withdrawals), 400 witnesses, 8192 rows, 3072 points and
  possible misses, 48 statements and 1 MiB. Projection and confirmation run outside transactions and have
  their own limits. One [packet](collection-title-packet.ts) validates at most 100 positional answers.
  Per terminal the 4,096-byte settlement reservation covers up to 3,074 hex key bytes, 64 hex proof bytes,
  the UUID and array framing. The fixed 8 KiB covers the statement and header, including the installation.
  A missing native title point retires a build. A transport failure preserves progress.
- Setup scales with the raw population, including duplicates. A million distinct single-support groups cost
  10,000 full scans, an empty scan and a clean proof before corrections. Scans are shared even if no one
  visits. Store one 1–1537 byte key and its ordered index entry per terminal. A visible input adds a
  32-byte proof in the same row, including visible absence and overflow. This adds 32 MB per million
  visible terminals before row overhead. A withheld input has only the missing key and an empty proof.
  Each distinct original or terminal also needs a registration with two lookup orders and a partial dirty
  index. See [withdrawal](retention-inventory.md#retention-inventory).

The [proof migration](../../db/library/migrations/20261227112443_collection_title_input_proof.sql)
requires exclusive access with incompatible workers stopped. Both directions discard the disposable
keys, registrations and build headers together. Original inputs cannot be recovered from old normalized
keys. Native heads and the shared change publication survive. Budget a fresh sweep and full setup for each
eligible list. A previous visit cannot continue on a replacement build.

At [100 distinct Book creations/s](../../../../docs/development/performance/product-serving.md#score-one-offer)
with no affected lists, a sustained full-batch rate r above one successful pass/s is necessary for recovery.
One hour of backlog adds 3600 full passes. While writes continue, allow roughly 3600 / (r − 1) seconds
plus final probes. This excludes resets, true fan-out, reader work and physical qualification. A reader with
an older selection still owes its own change prefix. Neither ongoing edits nor a saturated worker guarantee
completion.

## Ordered Collection Search

[Population admission](direct-collection.ts) uses the authorized count plus one key for direct exhaustion.
Only a live, same-route curator with a verified request can use the [ordered path](direct-collection-ordered.ts)
when a curated count exceeds that window. A funded visitor takes the read-only ranges below.
The canonical producer indexes live Subject placements independently of Everything. Non-Subject items count
toward admission and have no Subject reference.

- Each visit borrows fresh Core time and checks Collection access. The [cut](direct-collection-cut.sql) costs
  one statement, eight keyed points and 12 KiB. Match the complete serving basis against the current scoped
  capture and revision. A live owner command locks the same cut at claim and commit.
- One [range](direct-collection-range.sql) consumes up to 100 strict successors in canonical, original,
  driver and occurrence order. Charge each raw key including repeats and denials, with one live membership
  point per key. The first readable pair settles the group. Keep only its emitted flag and the last raw key
  in the private frontier. A full range always needs another seek. A short range under a valid cut proves EOF.
- One [proof](direct-collection-points.sql) checks both primary keys for each of up to 100 supports.
  Range and proof both pay fresh disclosure of original and terminal. The ordinary empty-inverse profile
  pays one additional candidate per pair and six points per distinct Subject plus viewer and checkout.
  For G Realm keys the [reader cut](../access/collection-reader-cut.ts) adds three inverse points, one
  Community dispatch plus four points per key and three frontier points per active member. Each disclosure
  adds one more inverse range, the same Community and denial-prefix work and K × M exact denial points
  for K distinct endpoints and M active recipients with any denial history. Only a same-snapshot indexed
  prefix miss skips a recipient. A single Realm ACL hit adds three probes and the ordinary checkout.
  Size the raw advance within the remaining point allowance, including proof and commit. The full funded
  range retains its successor. The requested return page keeps its original bound. No other profile
  falls through to generic disclosure. Never infer a grant from a saved support.
- [Change detection](direct-collection-affected.sql) uses two indexed prefix probes per distinct changed ID
  (up to 100), covering denied and excluded supports too. Search owns complete change coverage, reader
  validity and order. Current page proofs alone cannot certify an unchanged result.

## Shared Collection ranges

A [visitor turn](direct-collection-ranges.ts) pays Collection metadata, admission, resource authorization
and the complete current cut at both ends, including a change-only turn. It consumes no Members slot.
Curated ranges, points and change probes use the same statements as ordered owner results. Each mode
charges disclosure per raw pair on advance and per supplied witness on proof. Anonymous and signed
readers use the current visitor policy. Missing or obsolete curated heads supply no range.

An ordinary anonymous link to a stored unlisted curated Collection can combine parent authorization,
admission and the canonical cut when the raw population requires an ordered visitor. The
[locator](direct-collection-guest-key.sql) pays two points to derive the native keys. The
[decision](direct-collection-guest.sql) repeats the live header and home checks within the eight
canonical points and adds the Global partition and temporal opening. Both statements share one
lease. After projection and reproof, repeat the decision on a fresh lease. Each page,
including a continuation, pays these [charges](direct-collection-guest.ts) independently.

| Parent and canonical work | Statements | Points including lease | Rows reserved | Empty seeks reserved |
| --- | ---: | ---: | ---: | ---: |
| Open | 2 | 13 | 64 | 12 |
| Close | 1 | 11 | 56 | 10 |

A successful decision settles one empty seek for the absent consumer fence. Charge each statement's
tagged SQL plus 512 bytes for discovery or 12 KiB per decision. Reserve the remaining whole groups
of six bytes for a possible Global handoff, settling six bytes per returned locator byte. An uncertain
dispatch retains its bound. A paid locator that misses the supported shape can add one statement,
one lease, two other points, eight rows and up to two empty seeks before ordinary admission.
A failed decision never retries on that path. Neither path holds a lease across engine work.

Other Collection authorizations and signed advances and proofs retain their own
[minted times](direct-collection-read.ts). Structural reads and guest advances and proofs take a
fresh Kernel sample. Guest proof checks the [reader cut](../access/collection-reader-cut.ts) even
when empty. Each nonempty [guest disclosure](direct-collection-visitor.ts) still pays for its own
statement with both database timestamps.

A ready curated [title order](direct-collection-title.ts) pays three points at open and close for the header,
shared publication and absence of outstanding repairs. Pin the format, installation, publication epoch, build,
revision and lineage across reads and closure. A live engine consumer also supplies the required installation.

A no-text name visit on the guest path above can [pair the two title heads](direct-collection-guest-title.ts)
with the corresponding parent decisions. The locator and opening pair then use two statements on one
lease for 16 points and 72 rows. Close both on one new lease after the final coverage and reader checks
for one statement, 14 points and 64 rows. Neither head consumes candidates or witnesses. Count the
three opening header points once when estimating page width.

- After the locator settles, hold ten opening misses. Only a complete, eligible parent can probe the
  title, with one fence miss and up to three header misses. At close hold thirteen, since the original
  generation and basis must be checked even if parent authority was withdrawn. Charge four for each
  complete pair, including a missing header.
- Keep the tagged standalone header plus 1 KiB per attempt. The tagged combined SQL plus 8 KiB of
  fixed parent data must fit the ordinary decision price. A Global handoff precludes an opening attempt,
  so reserve the larger of the opening header and the usual groups of six locator bytes. At close
  subtract the header before sizing the locator. Keep the full bound on uncertain dispatch.
- A tight allowance or oversized SQL selects separate reads before dispatch. An admitted missing
  header needs no second probe. Either close path must complete before the visit can settle.

Each [range](direct-collection-title-range.sql) uses one statement under that header. The seed costs up to
six points including the publication and dirty guard. At most 100 further steps each seek the next
support, then on exhaustion the next title and its first support, and verify the live member. Each probe
pays its own index descent. For f further steps the range reserves 32 + 16f rows and the statement
plus 8 KiB + 4f KiB. Each 4 KiB slot covers a key of up to 1,537 bytes and its 32-byte input proof
even with hexadecimal bytea transport, the support fields and framing. Only denied supports can use
the withheld marker. The inclusive lookahead counts toward the requested width. An exclusive
resume charges one extra anchor candidate and witness. Both use the same reader and proof prices above.
With one readable support per title and no residual, 100 plus one costs 304 candidate keys across both
ranges, pair observations and reproofs, including the checked anchor. Duplicates and denials can take
the entire source across resumable steps. An incomplete group never proves exhaustion.

For a saved ready window, [hydrate](direct-collection-title-hydrate.sql) replaces the final membership
query after private projection. For each nonempty packet of n ≤ 100 distinct locators, one statement
checks the pinned publication and reads the exact title, canonical reference and live member. Reserve
3 + 3n points and possible empty seeks, 16 + 12n rows, n witnesses and statement bytes plus 2 KiB + 4n KiB
including the three input UUID arrays. A miss pays the full packet and invalidates the page. Successful
points require the same current pair disclosure as the ordinary proof. Count n candidates once in that
disclosure. Nothing escapes a denied packet. A saved page with 100 results and one extra costs 101
Library candidates, 309 lookup points and two lookup statements plus both disclosure packets and
the usual closing guards. Search pays for 101 locator slots separately. These logical charges do
not establish native plan or service budget fit.

For [sealed output](direct-collection-output.ts), the two selected checks use zero-width reads.
Both pay actual accepted bytes and native authority. The intervening [immutable range](direct-collection-output-range.sql)
charges up to 101 selected keys, including lookahead. The last consumed retained key controls the frontier.
[Proof](direct-collection-output-points.sql) takes one exact point per witness. Range and proof each
[restore](public-collection-members.ts) every consumed key, one complete header plus one member point per key.
[Changes](direct-collection-output-affected.sql) use up to three prefix probes per changed key, including
the restored original index. A page seek of s and its proof consume at most 2s candidates across Search
and Library. Every operation remains subject to the shared point, byte and deadline limits.

## Public Collection discovery summaries

Both public-discovery snapshots carry the original request deadline through checkout, BEGIN, queries,
COMMIT and cleanup; uncertain clients are discarded without post-expiry rollback.

`readPublicCollectionDiscoverySummaries(dependencies, ids, context)` is the native hydration producer for Search
candidates. Its adapter entry owns request/context/dependency/result types; the serializable card summary lives at
the Library contract entry for Content and Client consumers. Content and Web must obtain a ready
native card before displaying a Collection. It has no candidate-source import or dependency. See the precise
[consumer union and omission contract](../../../../docs/capabilities/library/dynamic-disclosure.md#native-public-discovery-card-hydration).

The optional fourth `query` argument adds private Search operands to the same two-snapshot hydration: explicit
presentation kind, canonical curator account ID, exact Subject membership, public follow popularity and sort
choice. Ready returns `summaries`, aligned `operands`, and an opaque `queryObservation`; public cards remain the
disclosed card projection and do not expose counts or query state. Curator identity is included only when the
existing anonymous Account disclosure reader admits it; deidentified and withheld remain distinct. A requested
Subject uses current disclosure plus exact native membership, not the four-row preview.

- Input: at most 100 full routed Collection keys in one explicit partition, explicit actor and deadline;
  optional borrowed native time. Validation precedes I/O; duplicate-inclusive limit, deduplicated work and
  first-requested output order preserve full identity. Bad requests throw `RangeError`.
- Native reads: two fresh snapshots each read one partition point, one full-key Collection/curator batch,
  one bounded Access decision batch and one selected-output authority batch. The output batch reuses the
  exact native `collection-source-output-head.sql` formula through correlated full-key probes. Header revisions,
  source generations, incarnation, lifecycle evidence, presentation and publication/member fences are compared.
  A requested Subject adds at most two indexed `EXISTS` probes over curated membership or the exact selected
  public generation; it never materializes all members. Popularity adds one bounded aggregate batch and the
  existing root health/currentness observation. Access preparation is repeated outside owner checkout; native
  media reads run between the snapshots.
- Disclosure: only active public, currently authorized rows. Missing, denied, private, unlisted and removed
  candidates are omitted. Final withdrawal wins. A changed still-eligible observation withholds the batch;
  output, retention or lifecycle uncertainty returns explicit unavailable rather than a successful empty list.
  Access/partition/deadline failures have discriminated unavailable reasons; unrelated errors propagate.
- Public metadata: ordinary curated presentation and occurrence count; dynamic presentation only with the actual
  selected completed output A, including while B builds. No saved rule, private count, working population,
- private curator identity or custody data. Search operands carry explicit `presentationKind` (`mixed` or
  `{kind:'owner', id}`), currently disclosed curator, optional exact Subject match, optional public follower
  total as decimal text, and nullable recency tuple `(updatedAtEpochMicros, route, id)`. Curated recency is exact
  SQL decimal-text Unix microseconds from committed Collection header `updated_at`; dynamic recency remains null
  because the selected-publication owner currently supplies no committed timestamp. De-identified curated
  retention is native; dynamic terminal output without native retention proof stays unavailable. Full IDs link
  to `/collections/<id>`.
- Ownership and bound: all owned connections and minted read times are released on every path; caller times
  are borrowed. Rows and bytes are `O(K)` and blocks `O(K log N)` for `K <= 100`; the number of Library batch
  statements is constant. Optional cover work is bounded by the supplied keys and the existing Content producer.
  No catalogue scan, ordinary full-read fanout, rule evaluation, preparation or publication occurs.
- Focused native scenarios: `test/library/collection-discovery-summaries.test.ts` covers current metadata,
  full-key validation, duplicate handling, hidden/missing/removed candidates, completed A with pending B,
  absent native output, Access denial, terminal lifecycle change, withdrawal and final revision changes.

Search can use `readCollectionDiscoverySelection` for up to 100 full keys grouped by owner partition
under one actor, deadline and query. Both snapshots verify the same native partition coverage generation.
When all homes share one node the snapshots each read all requested owner stamps and run one Collection
and Access batch. Both anonymous curator observations use the same co-located source, at most 100 accounts
per call including the optional filter. Each owner retains its own context and query observation.
Missing coverage at entry keeps the single-partition reads. Lost coverage at recheck withholds the selection.

## Collection comparison context and private follow discovery

Public cards show at most three admitted members from the first four native occurrences, with separate
partial/truncated flags; missing native projection withholds the preview, and private follow advice stays outside cards.

`collection-discovery-context.ts` batches anonymous curator summaries and member summaries after releasing Library
checkouts. It uses current Account disclosure and exact active handles; a retained null curator is deidentified,
never a cached label. Curated occurrences preserve `(ordinal_key, member_id)`, duplicates and `orderEpoch`;
dynamic previews read only the already selected published generation in native Subject order. They never evaluate
saved rules. Empty, no disclosed members, partial, truncated and unavailable have distinct representations. Public
`memberCount` counts anonymously readable occurrences when the entire curated list fits in the four-row probe.
Larger lists and incomplete authority yield null. Truncation requires a fourth admitted preview member.
Subject previews retain their Type, Types and localized label. Other targets carry only their public family, ID,
title and optional Post thread ID. Nested Collections supply a title without recursive expansion.
The card includes native `sourceGeneration`, independent of presentation and viewer state. Final membership and header
signatures, repeated curator and resource summaries and Semantic currentness protect publication against source changes.

Cost: for K <= 100 keys in one partition, each of two native rounds adds at most two lateral statements, each using
full `(route, collection_id)` keys and LIMIT 4 on the existing ordered membership/output indexes. At most 4K raw keys
are examined per round; no hidden-prefix refill occurs. Foreign fanout is <= K curator IDs in one bounded producer
call and <= 4K distinct member targets across Semantic and the public resource reader, batched separately
in groups of at most 100 and checked again before disclosure. Query filters add at most one Subject and one curator. Cover
work retains its existing bound. Each context is <= 4096 serialized UTF-8 bytes; oversized optional previews become
unavailable. Labels are <=160 code units, Types <=32 with <=256 code units each. Thus added public context is <=409600
bytes per native batch, before the existing aggregate transport ceiling. No Library connection spans a foreign read.

Collection structure-history routes retain the current operation IDs `collection.structure_history_list` and `collection.structure_history_compare`, following the mounted request catalogue's `<resource>.<verb>` grammar.

`follow-discovery.ts` is the reusable private read seam for Search and Realm entry. Input is <=100 unique admitted
`{ targetId, targetType: subject|collection|realm, source }` tuples, not index hints. It derives the home only from the explicit
Account actor and returns signed-out, unavailable or current account/partition/rows with exact follow/unfollow advice.
Two fresh home snapshots recheck active actor kind, fencing, authn epoch and partition incarnation.
Each snapshot uses one exact Access query to observe the account and its routed home together.
The empty native overlay makes two authority queries across its two snapshots, down from four separate reads.
For nonempty input, each snapshot evaluates current own-account Access for the offered write directions and
seeks <=100 complete `(route, account_id, target_id)` keys. Reading one's own follow state uses the authenticated-account
contract without a read scope. Empty input still rechecks the account and home twice and returns the same empty
overlay. Each empty snapshot omits action preparation, the authorization clock and the edge query.
Source is <=1024 characters; envelopes exceeding 32768 UTF-8 bytes become
unavailable. Advice is separate from the existing idempotent follow/unfollow commands, which still
reauthorize native actor retirement and target readability. Other consumers must supply their own current target source.
Deadline decision: each Follow snapshot uses one deadline-bounded repeatable-read, read-only connection. Late checkout
sends no SQL; uncertain native I/O discards its client, and cleanup shares the original deadline.

## Curator list

- Touches: Public-view admission with the live curator exception; owner management requires full view. Logical builtins precede stored rows. The repeatable-read page reads its partition and selects the specialized public or curator statement, each with two indexed LIMIT arms of at most `remaining + 1`. Microsecond timestamp/UUID, builtin phase, operation, curator, full-view/management and epoch remain cursor-bound. Presentation and previews release their homes before foreign reads. Final parent authorization, curator/public-view and partition observations follow mounted FULL hydration.
- Bound: Rows/statements `O(s)`, blocks `O((s + 1) L(N))` including terminal parent points, public default 20/maximum 100. Immutable SQL declarations in `collection-directory-bounds.ts` retain both candidate arms and sentinels. Preview batches retain at most 20 parents, 100 raw originals and three displayed members; deleted/duplicate originals consume quota. Preparation is a no-op. These leaves do not replace the enclosing nested-producer composition; see [performance bounds](cost-identity.md#collection-directory-and-preview-sql).
- Growth check: `test/library/growth-curator-list.test.ts`: `a curator's public Collection page examines a constant number of rows as the curator's private, unlisted and deleted Collections grow`; `test/library/growth-curator-list.test.ts`: `a curator's own full Collection page examines a constant number of rows as the curator's deleted Collections grow`. Set-based seeding grows one curator's Collections at scales `[64, 256, 1024]`, one quarter each public, unlisted, private and deleted. `checkGrowth` measures the public first and cursor pages as another account and the curator's full first page, all at limit 20 with the default warm-up, constant rows and statements, and logarithmic blocks.

## Account public Collections

- Touches: The same directory lifecycle, always selecting the public index, including for the curator. A hidden account view retains its live curator exception; others receive an empty directory without a page read. FULL adds current public curator summaries before terminal parent and partition checks.
- Bound: Rows/statements `O(s)`, blocks `O((s + 1) L(N))`, independent of private, unlisted, deleted and unrelated Collections.
- Growth check: `test/library/growth-curator-list.test.ts`: `a curator's public Collection page examines a constant number of rows as the curator's private, unlisted and deleted Collections grow` measures this public first and cursor page statement at limit 20 and scales `[64, 256, 1024]`, with constant rows and statements and logarithmic blocks. The added account probe is covered by `test/access/growth-account-public-views.test.ts`: `public view flags for 20 accounts across 4 partitions stay bounded as accounts grow`, at scales `[256, 1024, 4096]` with constant rows and statements and logarithmic blocks.

## Members page

- Touches: The Collection load, then one ordinal keyset on `collection_member` ordered by `ordinal_key`, `member_id`, fetching `s + 1` rows. The unique key is `(route, collection_id, ordinal_key)`. The cursor carries `orderEpoch + 1`. The native owner readers resolve at most `s` typed resources. Withheld rows are absent from shared views. The curator can manage an unavailable placement. The extra row only decides the next cursor. FULL display resolves each distinct returned subject id, deduplicated by `ViewReader`: each live resolve includes a pre-wait identity/authorization snapshot, projection freshness probes, fresh Access preparation outside Source RR, and a fresh final authorized Source recheck. An authorized redirect adds one original preflight before the survivor is independently resolved. These points occur per distinct resolved id, not once per page; all SQL, control and catalog statements remain counted.
- Bound: The member statement is `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1, plus the Collection load and up to `s` subject resolves. Those resolves cost linear rows, blocks and statements in the id count.
- Growth check: `test/library/collection-reads.test.ts`: `reads keep the same statement count as unrelated Collections, members and pairs grow` uses limit 1 and compares statements. `test/library/collection-store.test.ts`: `member page, insert and neighbour read have constant row and statement cost at three scales` keeps a limit-1 member page, one insert and one neighbour read at constant rows and statements and logarithmic blocks, against unrelated Collections. `test/library/subject-anchor.test.ts`: `subject anchoring has constant resolve cost and input-bounded page cost as unrelated subjects grow`.

### Curator review positions

A [personal list review](../../../../examples/agents/list-review.md#resume-a-review) can take
longer than the ordinary 15-minute cursor lifetime. For a saved curated Collection, the
current curator can request `collection_member.list` with `reviewRevision` and `reviewUntil`
together, `view=BASIC` and `limit=100`. Use the saved revision and original owner approval
deadline in Unix milliseconds on every page. Include the exact filter and `sort=id` for
matches. Omit both for manual order. Reading dates and FULL views are excluded.

The [review position](collection-review-position.ts) expires at that deadline or eight hours
after first issue, whichever comes first. Each continuation inherits the earlier ceiling.
It binds the reader account, authentication epoch, client, scopes, requester, collection,
curator, visibility, generation, order epoch, revision and request parameters. Each read
still checks current authority. The host separately enforces the exact approved visit,
connection, return selection and any earlier withdrawal. Ordinary cursors keep their
existing lifetime and cannot be exchanged for review positions.

- Manual order uses the same authorized parent load and two [keyset captures](collection-reads-members.sql)
  of up to 101 raw rows, including lookahead. Seek after the unique ordinal with a maximal
  UUID suffix. An unavailable row can end a page. No hidden placement ID is needed in
  the position. Only the management projection can count unavailable slots it receives.
- Filtered reads use the [ordinary plan](owner-filter-plan.ts) with the same budget, private
  authority, membership and disclosure checks. The position also binds the admitted
  query, source epoch, basis, capture, committed revision and owner fence. Each nonterminal
  200 page ends on a disclosed matching Subject. A sparse result can still require 202
  and retry of that page. The review reads the authorized parent before and after the
  plan, adding a constant number of point lookups under the original deadline.
- The fixed-width encrypted seek inside the native seal fits the 4096-character token
  limit. The service retains no review state. The host holds a rolling page digest,
  one continuation and cycle reference, and evidence for at most 20 selected entries.
  Each evidence check reads at most 20 exact occurrences and their at most 20 distinct
  pages. An invalid continuation blocks the host until the owner confirms another
  pass one page at a time. Changed source or authority requires a new approval.

See the [deadline and scope cases](../../test/library/collection-review-position.test.ts),
[public list admission](../../test/library/collection-http.test.ts) and
[host review cases](../../../../packages/client/tests/agent-collection-review.test.ts).

### Public reading dates

On a 100-row page, the first date can be at position 101. At one million placements,
finding the earliest by ordinal could need 10,000 pages even with a match on page one.
For a public curated guide, `GET /v1/collections/{collectionId}/members?readingFrom=2027-01-12`
uses the [date seek](collection-reads-calendar.sql) instead. Reject calendar-invalid
inputs and combinations with filter or sort. BASIC and FULL use the ordinary target
checks and no management placeholders or personal overlay.

The live partial index stores date-shaped note prefixes by route, parent, day in C
order, ordinal and member ID. Insert, edit, move, removal and restore maintain at
most one key per affected row, with logarithmic index work and the existing
1,000-character note bound. Each [capture](collection-reads.ts) reads the parent
and seeks at most s + 1 candidates. Repeat after disclosure under the same deadline.
This costs two indexed ranges, each O(log N + s) blocks and one statement, plus
parent and target costs above. Web requests 12, the API allows 100. Invalid notes
and withheld targets consume slots. Advance past the last raw candidate without
refilling. The sealed cursor binds collection, starting day, limit and parent
revision, including note edits. Keep the last raw date even for an impossible
calendar day so a malformed header cannot trap the next page.

For a [selected reading plan](../../../../docs/capabilities/library/collections.md#a-calendar-for-selected-readings),
the thirteenth date can lie on a second page and the second selected item can move
before the first. Review and download each seek one page of up to 100 candidates from
the earliest selected day. A missing choice gets an anonymous occurrence read, at
most 12 point reads in groups of three. Never walk all intervening pages. These are
independent observations. Only compare additions on days fully covered by the saved
window, excluding a possible split day. Report incomplete coverage and keep the
ordinary date pager for the rest. No member count or new maintained index is needed.

## Subject page

- Touches: Subject resolution, maintained count, partition and immutable pair seek with `s + 1`; Collection and curator public-view reads for each considered pair, including repeated curators. Missing/nonpublic positive pairs are unavailable. Withheld curators do not alter count or multiplicity; continuation advances from the last considered pair without refill. FULL hydration precedes terminal Subject, considered Collection/disclosure and partition observations under the original deadline.
- Bound: Two Subject resolutions, two partition points, one count point, one pair page and `O(s)` repeated Collection/public-view points. Rows/statements `O(s)`, blocks `O((s + 1) L(N))` including repeated Collection and curator points. HTTP default 20/maximum 100 remains independent of helper capacity 5000. Count/page observations are separate. keep mounted FULL hydration inside reader currentness; missing partition evidence is unavailable even on a short first directory or Subject page. Healthy empty and hidden/unknown Subject 404 remain distinct.
- Growth check: `test/library/collection-reads.test.ts`: `reads keep the same statement count as unrelated Collections, members and pairs grow` calls the subject page at limit 1 and compares statements. `test/library/subject-anchor.test.ts`: `subject anchoring has constant resolve cost and input-bounded page cost as unrelated subjects grow`.

## Private Collection pins

[Library pins](../../../../docs/capabilities/library/pins.md) owns the wire and preference rules. `pin-routes.ts` mounts
`library_pin.list`, `library_pin.put` and `library_pin.delete` under `personal_library`; scopes are
`library_pin:list` and `library_pin:update`. `pins.ts` uses the native prepared own-account runner and common
Collection point reader. A new target's read is prepared before owner checkout; exact receipts precede fresh
business failures. Existing pins remain reorderable/removable without target permission. No Collection grants,
materialization, owner fact sequence or Everything source version is written.

`library.collection_pins` has one `(route, account_id)` row containing at most 100 UUIDs and a retained list
revision. GET never initializes it and resolves only the returned IDs after releasing the owner snapshot.
The cursor uses the shared codec, owner/limit binding and revision/ordinal position. Work is one bounded owner
record plus O(returned limit) native Collection and Access points and their output bytes; off-page targets and
personal histories are never read. The native growth receiver grows unrelated owners and the target home while
keeping the selected preference and returned neighbourhood fixed.

Retention inventory/handoff: erase the entire `library.collection_pins` row by its exact `(route, account_id)`
primary key during terminal Library account erasure, including an empty retained revision. Unpin has no archive
or restore period: it is preference state. The native owner share fence holds through commit and prevents late
writes. Shared receipt locators are `(partition_no, principal_kind='account', principal_id=account_id,
command_kind IN ('library.pin.put','library.pin.delete'), idempotency_key)` in `core.receipt`; response is only
`{revision}`, but request digests and keys are private evidence. Each effective change emits exactly one
`com.rezics.library.pin.updated.v1` event, `subject=account_id`, `{collectionId}`. Its native exact locator is
`(partition_no, position, event_seq)` in `core.outbox`, recorded by the ordinary command envelope.
These private IDs/evidence follow shared history minimization and delivery custody; this module adds no
participant acknowledgement and does not claim complete account erasure. Built-in pin integration remains
separately required through the common Collection reader and its frozen native suite.

## Owner-selected Collection presentation

The first illustrated guide on a playlist would put long prose in every directory row if it were
stored in the Summary. Only the curated [detail and explicit edits](collection-mutation.md#curated-introductions)
add one indexed read by route, ID and revision. They accept at most 64 KiB of canonical Text and
256 bytes for one Post selection. A selected revision adds one thread lookup and at most two exact
Content metadata reads, followed on detail by a fresh Collection check. A failed Post disclosure
withholds the pin. A curator with current update authority can still clear it in owner management.
Directory, discovery, member, pin and ordinary header reads carry no rich body or selected Post.

Collection lists opt into an ordered preview with `view=FULL&preview=3` and a limit of at most 20.
The default list remains 20 and the ordinary maximum remains 100. Only opted-in entries add
`previewMembers: {subjectId, subject}[]` and `previewStatus: 'ready' | 'pending'`. Occurrence notes and
personal facts are excluded. Repeated occurrences remain editable, but a canonical subject occupies one slot.

`collection-preview.ts` uses one same-home native parent/member prefix statement. Each selected curated
parent receives an equal share of the global 100 raw-key budget, with indexed ordinal seeks. Retained/deleted occurrences consume that same allowance and never
contribute members. Exact-budget prefixes remain pending without an additional raw lookahead. One current
Semantic summary batch accepts at most 100 original IDs and independently checks original and terminal
disclosure and revisions. Collection authorization, revision and source generation are checked before the
prefix and after projection. The native writer generation also fences the batch after projection,
including member retention/purge changes that need not advance the metadata revision. A changed observation returns typed unavailable. Ready means three actual
visible canonical members were found or the addressed native prefix was exhausted; pending returns no partial
members. Dynamic sources and unfinished sparse prefixes remain pending. A three-member preview proves no
dominant Type, whole-Source readiness or complete absence of cover images.

Anonymous previews use the existing current public read eligibility and the actual anonymous Actor. The
direct preview executes no writes, operational transaction or retained preparation, and never substitutes a
curator. Metadata-only list/detail requests do not invoke a preparation producer. Collection list previews remain
read-only for every viewer; only the common Members GET may reserve preparation because it carries the exact
current Source and filter binding.

The exact producer declarations include `id | ordinal`. Native reservation, touch and step admission persist
private episodes and locator-only intents. `readRetainedDefinition` recovers their exact canonical meaning and
immutable accepted release only on the same live, fenced client; `readWorkDefinition` combines it with current
native Source identity and observation on that client. The selected consumer admits its released Source call only
with the complete declared bound, then applies the returned page after current Source, Scope, owner and episode
checks. Prepared-result reads still require their committed selected completion and current disclosure authority.
Native metadata reservations retain route-leading owner controls, exact-basis live uniqueness and indexed
LRU/idle retirement. `createMembersPreparation` uses Core request admission and current `collection:read`;
duplicate admission neither touches nor enqueues. An explicit History original registers the actual
reservation original and locator-only intent on the same transaction. The returned private transfers retain their
original deadline and Pool and can be consumed only after successful COMMIT; a locator grants no transfer authority.
Reserve and touch pass the same `collectionReadEligibility` producer as the mounted reader for the exact Collection
resource; private evidence still falls through to the curator grant path.
Runtime admission (`runtime: true`) opens that History original from documented static bounds; it does not require
a NativeCollectionWork parent. The native runtime association, selected apply/completion and bounded cleanup bodies
are retained for that integration. Metadata-only reservation does not install an original association or capture
current Source/physical authority.

The default `library.membersPreparation` consumer registers through `SelectedRuntime.registerMembersStep`.
Each selected invocation obtains a fresh executor-issued original with one absolute deadline. Selection commits and
releases its client before Source; apply and reached failure use the producer's held native association and the same
deadline. Committed replay returns its stored outcome without dispatching Source or renewing admission.
Actual SDK workflow/step coordinates are private indexed lookup data, never authority. Members binds those coordinates
to the producer's exact selected native tuple inside apply/failure and retains them on its own header.

The installed Search `members-preparation` work context uses `sourcePrefix`/`evaluate` for id order and
`ordinalPrefix` for curated order. The Source body opens a genuine new operational transaction under the selected
invocation's unchanged deadline; no closed transaction or expired request transfer crosses the handoff. Its fixed
bound includes repeated metadata and source-state checks. It retains at most a 4096-byte frontier and advances at
most 100 raw keys per step. Later native getters use the actual client's immutable captured release and
Source/Scope metadata. Apply rechecks the current owner, episode, incarnation, generation and complete observation;
exhaustion commits a complete result only after these checks. A generation repair drains at most 100 results,
advances the exact version and retains a private repair checkpoint until child-first removal finishes; its next step
has the native version's deterministic continuation ID. Every successful continuation is enqueued on the apply transaction.

Prepared-result reads independently require a committed native selected completion with the exact header version,
original digest, restore generation and reserved tuple, then current Source/Scope and disclosure. Missing native
completion is unavailable, never ready empty. Index rows, raw exhaustion and SDK workflow success confer no access.
The retained-result reader is installed for integration. Mounted filtered reads retain the existing direct reader
and its cursor format until the complete C3 parent and prepared/direct dispatch are installed. The page retains
canonical subjects without inventing occurrence IDs, notes or times.
Its session query retries preparing pages only while the same viewer/navigation lifetime remains current.
A failed Members read preserves the authorized Collection shell and original cursor/filter address; recovery is an
explicit read. HTTP 202 alone means preparing, 503 means unavailable, other read failures mean failed, and only a
successful native page means ready. Status recovery cannot run during editing, move/removal work or frozen drafts. Existing
Collection note reading, Dynamic recovery, locale, mutation and uncertain-intent behavior remain in place.

## FULL member facts cost

See the [FULL Collection member facts runtime contract](discovery.md#full-collection-member-facts) for API, authority and
native work-context requirements.

Cost: one <=100 raw-original fact batch plus the bounded shared summary batch, exact identity reads and repeated native
Collection/keyset page. Each member returns <=4 configured properties with <=3 actual values each. Raw IDs, source work,
rows, statements, blocks and bytes remain independent inclusive bounds; no native allowance changes or hydration waiver.
`collection-list-facts.test.ts` supplies native API/persona, configuration, concealment, tuple/identity/source-race and
raw-width cases. `collection-list-facts-growth.test.ts` measures the whole fixed native page and its actual helpers at
64/512/4096 unrelated fact/history populations, including the authenticated Collection viewer overlay, failed page
finalization and private/source-change work.

## FULL shelf facts and viewer overlay cost

Let `K<=100` be the returned page and `U<=K` its distinct valid original Subject IDs. The native shelf/Entry page
examines at most `K+1` keys; the lookahead contributes only to `next`. The Semantic facts helper receives at most `K`
raw occurrences, including duplicate occurrences, and the shared summary receives at most `U` distinct terminal IDs.
Before and after Semantic disclosure, identity mappings cover at most `U` originals; the Semantic producer also
re-observes each admitted source/terminal, active release, account and source tuple, and checks up to `4*3*K` selected
fact values. At the maximum page this is at most 1,200 related item references, handled by at most 12 batches of 100
IDs; source observations, SQL statements and blocks depend on the actual homes and indexes touched, not shelf
population. `shelf-viewer-currentness-growth.test.ts` measures the ordered shelf route and post-overlay source reread
at 64/512/4096 unrelated same-owner Entry rows with all participating backends captured.

FULL reauthorization repeats the same native page query once after foreign reads; it compares the ordered rows,
score descriptor and whether lookahead exists, while expiring cursor bytes may differ. The caller overlay then admits
at most `K` returned rows: one bounded preparation/currentness path, one owner repeatable-read transaction and a final
identity/account/question check. Viewer output serialization remains capped at 65,536 bytes. The fact attachment adds
no command receipt, write lock, retry loop, cleanup phase or background job. If the ordinary shelf read first needs
generation initialization, its existing maintenance command, receipt, partition deadline, retries and any cleanup
remain additional costs under the shelf-maintenance contract. Every acquired pool/source connection and repeated
authority statement remains in the inclusive cost. Personal-score ordering aborts unavailable by default, so this is
not a source for whole-owner currentness or an available score order.

After viewer facts finish, the shelf caller repeats the exact native page query once more and compares ordered raw
entries, score descriptor and lookahead presence. It returns the original cursor bytes. A changed, denied or unavailable
page returns `semantic_not_ready`; optional viewer facts remain optional only when this final page is current. This
adds at most `K+1` native keys and one bounded page serialization to the caller; it does not run the Semantic fact
producer again. The same post-overlay rule applies to Collection member reads, whose source-only recheck costs one
bounded page and lookahead without repeating FULL fact attachment.
