# Identity and directory budgets

[Library](README.md) · [Cost index](README.md#cost)

Check scope planning, seal currentness and receiver work before charging directory, preview or subject-pair reads.

## Native identity scope planning and current seals

The plan-specific SQL and projections below refine the shared [Collection operation cost declarations](cost-publication.md#collection-operation-costs).

`createLibraryIdentityNativePlanner` in `module.ts` exposes the default native `advance`, `readPage` and
same-command `verifySeal` ports. The exact key is `{job, sourceIdentity, scope: 'collection-source'}`.
This is an explicitly funded native maintenance entry point; ordinary Source capture does not gain an
unfunded mapping-discovery pass. The admitted saved `IdentityJob` and Library's bounded native
`pageLibraryIdentityEpochChanges` projection transform immutable input-generation originals on the same snapshot.
Ordinary `identityEpochStore.pageChanges` and `readJob` remain unchanged. Ordinary pending mappings never supply a guessed destination. Metadata, raw capture and raw
planning are independent of ordinary Source readiness. Supported placement is a genuine same-home account,
Source and admitted job: curated members, private built-in entry/label/session/copy, and committed active
account-backed explicit output. Private built-in Sources traverse the independent four-family owner ranges, including
excluded originals and unreserved label keys. Public-output, frozen and foreign-home authority stays unavailable.

The native `identity_scope_plan` IS the expected manifest. It retains capture, writer/prearm fences,
source/owner incarnation and OLD head/ready/working references. OLD withdrawal traverses retained derived
references even when the original native fact was removed. The distinct working generation stores structural
canonical references; original values, pins, occurrence IDs/order/notes/duplicates and immutable output are
untouched. Original owner state and its conflicts remain with the existing owner-index writer and
`currentOwnerState`'s highest live `owner_write_seq`; planning creates no timestamp-based winner. Raw work
enrolls deterministic collision-checked OLD, NEW and first-apply operations, plus handoff when retained old
state exists, in the same transaction as derived writes/frontier advancement. Invalidation retains its separate
meaning. Neither this generation nor its seal publishes a ready query, applies receiving work, or acknowledges
ALL-Library/follow work.

Every applicable driver must exhaust before the final locked source/capture/current-job/prearm comparison.
The seal retains the executor-native commit receipt for that exact generation/version/frontier. The page API
uses the effect-key/disposition tuple, limits 1..100 and returns pending for an unfinished or changed plan.
A sealed full page is not caller exhaustion; callers continue until `exhausted` and verify the same current seal
on their genuine Source-home Core client. Zero follows exactly the same complete raw capture/traversal,
committed receipt and current fence path. Native collection/account writer triggers serialize with these
locks: births, rekeys, changes and late writes invalidate prior currentness before commit. Admission input,
claim, prearm bridge/directory, cancellation/release and owner/capture changes also fail current verification.

Plan/effect/seal evidence keeps native custody. Foreign keys retain the raw capture and derived generations;
immutable effects/seals cannot be silently pruned. Native capture retirement checks the indexed plan hold
before deleting any child receipt. Missing real control handoff stays a retained Source in the existing terminal
inventory/minimizer, never `nativeNoData` or erasure success. The native implementation does not release old
physical custody or infer destination erasure.

### Cost

- Touches: exact route/collection/plan primary keys; one bounded effect or retained OLD range; the existing
  native raw driver and custody SQL; admitted saved job/input-generation pages; native local mapping claims;
  current account/Collection/Core owner, capture and commit receipt; prearm input/group/bridge/directory locks;
  derived references; and the actual command event/native receipt/COMMIT or ROLLBACK. No receiving SQL is
  dispatched by this producer; the receiving owner must price its own reached bodies.
- Bound: `identity-native-bounds.ts` owns one immutable set of Library SQL, Source-basis and selected-plan
  declarations. `identity-native-planner-statements.ts` retains the exact planner SQL text;
  `libraryIdentityFootprint` dispatches from the same declarations that original composition reads. Each internal
  term is a complete nine-axis `@rezics/bounds` value (`candidateKeys`, `nativeRows`, `identityMetadataRows`,
  `emptySeeks`, `nativePoints`, `witnessKeys`, `statements`, `bytes`, `engineRequests`); SQL terms explicitly set
  `engineRequests=0`, then adapters project the existing eight-axis native receipt. A point term is exact SQL
  UTF-8 bytes plus JSON-serialized original bind bytes plus its closed schema/native projection bound. Repeats and
  page ranges use `sumBounds`, `repeatBound` and `withinCeiling`; overflow and unrecognized SQL remain refused.
  Native Source basis declarations take each imported query's own `params`, so arity and serialized bind bytes
  track the actual query owner. Search/current basis statements reserve one empty seek per native point (the
  indexed miss slot), including Core ownership, publication and proof; three selected current paths compose
  `emptySeeks=70`.
  A range admits LIMIT plus one indexed EOF slot, not result count. Effects page: `n` candidate keys,
  `n+1` native rows, zero identity metadata, one native point, zero witnesses, one statement,
  SQL+serialized binds+`512n` bytes, one empty seek. The native page projects only the producer's
  `library-native:SHA256(operation)` effect key; malformed retained keys refuse without truncation.
  Locked plan: one native row/point, zero identity metadata, one statement,
  SQL+binds+`LIBRARY_IDENTITY_PLAN_RESULT_BYTES`, one empty seek. That result bound is derived from
  four schema-bounded JSON values, UUID/decimal widths, scope and the four native retained-state fields.
  SQL validates the SHA256 scope digest and retained UUID/<=256-byte basis shape before projecting it;
  invalid state returns a bounded rejection marker. Actual original bind bytes are bounded before dispatch. Current capture: seven joined native
  rows/points, one identity metadata row, one statement, SQL+binds+64 bytes, one empty seek. Current
  admitted job: admission/owner, at most two inputs plus EOF, group/bridge/directory and bounded CTE
  revisits plus the actual claim admit 16 native/identity rows, 13 points, one statement, SQL+binds+2048 bytes, four possible
  empty seeks. Seal receipt: five native rows/points, two identity metadata rows, one statement,
  SQL+binds+256 bytes, one empty seek. Generation insertion charges its Collection FK point;
  insert-plan additionally charges all three possible FK points. Native mutations reserve an indexed
  miss slot too, including failed foreign-key probes; an empty or failed dispatch never refunds it.
  Known transaction controls have zero rows/points/metadata/candidates/witnesses/seeks but one statement
  and their actual SQL bytes; native checkout charges one point. No witnesses are constructed anywhere.
  Unknown statements remain unknown. Library's native transform reads only closed kind and four
  UUID-or-null fields through `identity-epoch-store-library-transform.sql`: three native rows/points,
  two identity metadata rows, one statement, SQL+binds+256 result bytes, three possible misses. It
  validates the native job/epoch/pending-or-published state and current admission owner before use.
  The input query pays for a third rejection sentinel and refuses more than two generations before
  original seeks. One input reads <=100 originals; two read <=50 each. The minimum full-page cutoff,
  ordering, deduplication, original-generation filter and immutable transform remain intact. No whole
  intent/release/undoJob/verificationReceipt is projected, capped or truncated. This plan uses the bounded
  input-generation transform rather than the full saved-job result. The retained `savedJob` compatibility literal
  requires `NativeCollectionWork.resultByteBound` for the same job/epoch on the same work object and adds that paid
  result bound to its SQL, original binds and row framing; missing or overflowing evidence stays unavailable. A
  selected prepaid path also refuses the full Core partition projection because it has no same-snapshot size
  evidence. The ordinary store counterpart is unaffected. Native metadata
  now reads only partition state/epoch/position, paying its fixed point rather than projecting unused
  node or move addresses. Native metadata,
  raw and custody descendants now execute on the exact supplied ledger, including their own checkouts,
  explicit native statement reservations and terminal controls. Their SQL/projection bounds remain in
  `collection-source-native.ts` and `native-source-custody.ts`, including capture/receipt/retention. Custody reserves point-miss slots even for a positive outer result;
  native Core ownership/publication/proof controls also declare their identity-metadata row.
- Growth check: `test/library/identity-scope-effects.test.ts` covers all six drivers, bounded positive pages,
  interrupted-plan resume, final writer-fence refusal, omitted enrollment/rollback, genuine exhaustive zero,
  late first apply, rekey/prearm changes, repeat and failure accounting. `identity-original-work.test.ts` pins
  same-work saved-job result-byte evidence. Native acceptance includes integrated receiving and the five Search receiving suites named above; focused
  declaration checks do not substitute for that evidence.

The real `NativeCollectionWork` reservation is cumulative. Its original ID, Pool, deadline and command resources
are retained; dispatched misses, SQL failures, repeated calls, rollbacks and settlement cannot refill native rows.
Command cleanup is reserved before BEGIN. Custody holds distinct COMMIT and ROLLBACK slots; a failed COMMIT
still dispatches the separately paid ROLLBACK. Standalone planning and page reads retain their independent
admission; standalone discovery remains sixteen route-leading indexed seeks and page limits remain 1..100.
Selected Source maintenance consumes its existing original and irreversible schedule, with no discovery or planner
steps and one effect page at limit 1. `advancePrepaid`,
`advanceLibraryIdentityNativePlanWithWork`, `readLibraryScopeEffectsPageWithWork` and
`nextLibraryIdentityNativePlanWithWork` use the existing live Source Library partition in place. The prepaid page
input omits allowance and retains the source-discriminant generic seal/page union. Library rechecks the exact
owner ledger, Pool, unchanged owner deadline and live callback before dispatch and after awaited work; a copied
ledger, changed deadline or escaped callback cannot become independent funding. Planner metadata/raw/capture
and finish descendants no longer construct a second ledger or transfer a fresh allowance. A historical capture
allowance cannot fund a continuation. Verification resolves the already-live allocation before any SQL, meters
its exact command query surface on that same ledger and performs no checkout or foreign IO. Positive and genuine
sealed-zero verification both retain the native current/receipt/job checks, including a repeated final recheck.
Normal Semantic receiving recognizes the concrete exported `libraryIdentityFootprint` declaration; unknown reached
bodies remain refused until their SQL owner declares them. The local 512-row/32-point/16-statement/262144-byte cap
is not additional Source funding. The whole authentic parent reserves disjoint Accounts-local, every reached
Source/History and Library, and transfer-control terms before first I/O. It preserves the original,
position, Pool, WorkClient, SDK, registry, deadline and live callback. If any reached term is unavailable, refuse
before child I/O; never substitute zero or a replacement foreign producer.

## Fixed Library identity receiver

Semantic's existing Source maintenance frame drives Library through
`createLibraryIdentityEpochReceiver({pool})`. `advanceScope(key,after,context)` advances one sealed effect page
with `limit=1`; `step(job,context)` applies at most one retained receiving work locator. Both keep the exact live
prepaid `NativeCollectionWork`, Source deadline and current async frame. A copied context or ledger is not funding.

The page path reaches the sealed native plan/current check, one expected-effect page, exact manifest-operation
reread, Source `finishCapture`/hold and the receiving plan/acceptance path. The receiver path reaches one local
account/source gate, source-basis invalidation, structural owner candidate support update, native receiving
frontier commit, released receiving/control reconciliation and exact participant-work custody. Owner candidate
readback is bounded to 100 originals and recomputes each current original through `readOwnerOriginalTruth` and
`currentOwnerState`; follow source discovery is bounded to 100 owner locators and includes negative source rows.
The existing follow owner remains responsible for raw account rereads, pair revision, support/total delta,
outgoing destination and terminal fence meaning.

These are operation ceilings, not a complete prepaid price. Semantic's installed
`IDENTITY_SOURCE_ORIGINAL_SCHEDULE.library` currently permits zero discovery and planner calls, one effect page,
one current verification, one exhaustion recheck and zero final fences. That schedule cannot fund complete
six-driver planning, all effect pages, owner/follow controls or retained copies. Semantic must add every reached
call and the transitive Source/receiving/control declarations before using this binding for an ALL-Library receipt.
Until then the fixed step reports pending proof; an empty page, local work exhaustion or owner handoff is never
completion. No aggregate nine-axis cost for the whole receiver is claimed by this Library declaration.

## Subject Collection pair seek

Bind Subject continuation to its exact BASIC/FULL view and public page limit at the HTTP/service
boundary; keep the helper's independent 5,000-pair capacity and the public default 20/maximum 100.
The existing native HTTP journey tests both views across first and next pages and rejects cross-view/limit replay.

`subject-collection-read-bounds.ts` snapshots the actual `listing-page.sql` operands before the existing
`listing.ts` connection dispatch. The subject-leading `(route, subject_id, collection_id)` primary key visits
at most the requested positive pairs, including the sentinel. The declaration counts both index rows and LIMIT
rows, one seek/statement, original serialized binds, literal SQL and the escaped UUID/int4/timestamp projection.
Empty results do not reduce the declaration. This SQL leaf has no identity, witness or Search producer.

The maintained-count declaration freezes its original Subject keys separately. Both leaves retain missing probes,
SQL/bind/projection bytes and schema int4 widths. They do not construct identity evidence or call Search.
Subject resolution, partition/currentness, repeated curator checks, connection controls and FULL disclosure remain
enclosing work. Count and pair observations stay independent; no atomic snapshot, refill or recomputation is implied.

## Collection directory and preview SQL

Keep mounted FULL hydration inside reader currentness; require partition evidence even on a short first
directory or Subject page. The original deadline reaches hydration and terminal native reads. A disappeared parent
retains current 404; a withdrawn positive Subject pair remains dependency unavailable. Curator/public-view changes,
source incarnation changes and changed partition assignment cannot publish a previously assembled page.

`collection-directory-bounds.ts` dispatches frozen operands at the existing native readers. Directory branches count
both indexed candidate arms, their limits, append/order/final limit and scalar limit producers. The original
remaining-slot limit includes the sentinel independently of returned/disclosed rows. Collection projections derive
from 200/2000-character schema fields, UUID/int4/int8 widths and escaped timestamps; a presentation Type is bounded
by its immutable Definitions release byte limit. These are SQL declarations, not complete operation reservations.

Preview declarations freeze every parent-array operand once for the member and final fence batches. Their raw
quota includes tombstones and repeated originals, before current Semantic display coalesces identities. Empty-parent
outer rows, parent/fence points, member scan/limit/join/order and final generation reads are distinct producers.
There is no retained preview preparation, refill, partial pending success, Search request, receipt or event in these
SQL closures. Native generation comparison remains after display verification, followed by parent authorization.

The enclosing immutable nine-axis operation still needs account/action/group/public-view admission, builtin
discovery/presentation, both Subject resolution passes, Semantic/Content nested producers, response serialization,
connection/transaction controls and terminal cleanup composed through existing execution owners. SQL-only zero
engine requests does not establish that axis for the enclosing operation. Existing native ceilings and money
guards remain authoritative; declarations supply no new allowance. The explicit eight/nine-axis owner translation
must cover that enclosing composition rather than borrowing the unrelated ordinary Members page plan.
