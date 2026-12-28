# Retire workflow history safely

[Auth service](README.md) · [`retention`](src/retention.ts) · [`retention-store`](src/retention-store.ts) · [`request-retention`](src/request-retention.ts) · [`sdk-retirement-fence`](src/sdk-retirement-fence.ts)

Preserve the same cutoff and raw continuation across every retry. A terminal workflow may still have a live consumer. [Copy retirement](erasure.md#prove-a-workflow-copy-can-be-deleted) must close its writers before deletion.

## Workflow history retention

The host validates `AUTH_WORKFLOW_RETENTION_DAYS` as 7–365 whole days (default 30).
`auth.workflowRetention.every-10-minutes` runs on the existing single-concurrency
maintenance queue, UTC without backfill. One registered tick calls one native page;
`runWorkflowRetentionSweep` is an administrative drain capped at 60 pages.

Auth does not query private SDK tables. Selection uses the supported
`openWorkflowStatusScan({ applicationName, createdBefore })` and
`readWorkflowStatusScanPage(continuation, { rawLimit: 1000 })` producer. Auth's
`auth_workflow_retention` singleton stores that persistable continuation
(`applicationName`, `createdBefore`, `upperKey`, `lastExaminedKey`). Keys are
`{ createdAt, workflowID }` or null. Preparation commits the opened continuation
before retirement, including before a possible lost deletion reply. A second
transaction locks that control row, reads one SDK page, retires returned copies,
then checkpoints the returned continuation or clears it on exhaustion. Advance by
raw `examined` / `exhausted` even when copies or retired counts are zero.

The producer fixes application `rezics-auth-accounts`, an inclusive `created_at`
cutoff and the indexed upper key, then applies terminal eligibility
(`completed_at <= createdBefore`) after the raw limit. Live workflows, recent
completions and pending consumers each spend a raw slot and advance the
continuation. Exhaustion clears the cut; the next tick opens a fresh sweep and
revisits recovered consumers. New keys behind the last examined key or beyond the
upper key wait for that next open. Inserts still inside the captured upper key can
appear on a later page of the same open. A capped drain keeps its original
continuation across ticks. Concurrent native callers serialize on the same
singleton; a caller whose prepared sweep was concurrently drained returns an empty
page rather than constructing a new cut mid-page.

Each personal copy still invokes `completeCopy` and `eraseCopy`: genuine native
result commitment and result read, exact roles/source/request preconditions,
artifact coverage, permanent SDK writer closure and reread, receipt persistence,
supported deletion without descendants, then raw absence probes. Missing commitment
or consumer authority remains pending; age supplies neither. A failed body rolls
back only the page checkpoint. Already committed exact retirements are idempotent
on replay, using the saved cut. Only the two closed counts-only maintenance workflow
names bypass personal custody; they still use funded native writer closure and deletion. They create no personal request binding.

## Application boundary

Retention vocabulary, admission bounds and nested dispatch prices live in the pure
`src/contract` and `src/core` modules. `src/application` orchestrates workflow preparation,
retirement and checkpoint recovery through ports; its cursor is the SDK producer's opaque
continuation. `retention-store.ts` owns only SQL transactions and the singleton lock, and never
imports orchestration. SQL request effects and SDK scanning live in `src/adapters`.
`retention.ts` composes those effects; service assembly binds the existing `completeCopy` /
`eraseCopy` capability once for both manual and scheduled maintenance. One
`AuthRetentionInvocation` travels through every copy and technical deletion. Its default
whole-operation deadline is 60 seconds; explicit caller deadlines and cancellation are
preserved. Standalone SDK closure retains its five-second default. A drain shares one
lifetime across at most 60 pages, rather than renewing time per page or copy. No second SDK writer
or retirement implementation is introduced.

Signing maintenance uses its own generation CAS and occupied-slot result through the pure
signing port/error vocabulary; key storage, raw-key custody and the 990-second horizon remain
in [`signing.ts`](src/signing.ts). Request retirement uses the caller's existing copy transaction, exact versioned
binding and original native terminal-consumer proof. Neither workflow age nor an SDK status
substitutes for that proof. Workflow, signing, request and website protocol stores retain their
independent policies.

[Application cases](test/retention-application.test.ts) cover saved-horizon replay, pending-consumer
continuation, signing admission and partial request evidence. Verify actual SDK retirement separately.

## Cost derivation

- Touches: two point-locked singleton reads, the SDK open (one indexed upper-key
  seek) when starting a sweep, and one SDK exclusive `(created_at, workflow_uuid)`
  page. Preparation is 3 statements (BEGIN/read/COMMIT), plus the open seek/update
  on initialization. Examination is 5 (BEGIN/read/page/update/COMMIT): 8 base
  statements, 10 on initialization, excluding retirement. An empty system omits the
  page query. Both phases are charged inside the ordinary operation. Each phase
  retains only one Auth connection; a retirement body uses its existing Auth/SDK
  connections while the cursor lock is held, so the composed pool needs at least
  two available connections. Indexed total-key seeks, deep timestamp ties and the
  covering scan index are producer evidence, not established by returned row counts.
- Bound: b≤1000 examined keys, p≤b personal copies, t≤b-p technical copies,
  a≤139 artifacts/10 MiB and r≤16 roles per personal copy. A page exports only
  eligible copies; its continuation retains two scan keys and createdBefore.
  Selection work is O(b) rows and O(b log N) blocks including initialization;
  discarded candidates are included. This is a raw-work budget, not constant total
  work for an entire history sweep: a sweep of H captured rows needs at most
  ceil(H/1000)+1 pages, plus replayed work.
- Complete body: add each admitted consumer's native result read (≤64 KiB output),
  its readiness read/update, two original custody/precondition passes (each reads
  ≤17 roles, exact source/request/status, ≤140 artifact-ledger keys, seven exact
  physical families with ≤139 total rows/10 MiB, and an empty stream probe), the
  funded SDK close (connect/rollback/begin/settings/reconcile/retire/commit,
  with backoff only when reached), Auth recorder expansion, local
  receipt/request retirement, supported `deleteWorkflows` payload/FK deletion and
  the final fence reread/eight raw-family absence probes.
  `AUTH_WORKFLOW_RETENTION_COST` holds those nested ceilings. Failed reservations
  are never refunded. Timeout and uncertain COMMIT propagate the original identity.
  Deletion uses the installed `maintainWorkflowOnce(pool,state,delete,deadline,reserve)`
  capability for each exact workflow: prepaid rollback, BEGIN, settings, native
  restore/fence lock, four deletes and COMMIT. Both technical and personal IDs
  retain this supported one-shot boundary. Add all FK, writer-fence and native
  request-trigger statements and their touched rows. After eight-family absence,
  the same Auth transaction clears the exact artifact inventory and sets rows/bytes
  to zero while retaining the permanent fence and original consumer commitment. Result reads, closure status mutation,
  recorder work, request consumers and delete triggers belong to this same capture.
  Thus total work is the base page plus the sum of those bounded neighbourhoods,
  with logarithmic native probes; it is never priced by callback count alone.
- Bytes: let I be the maximum admitted SDK primary-key bytes and C≤10 MiB a
  personal copy's covered payload. Selection returns at most b eligible copies; SQL requests contain the
  application, cutoff, two composite keys and the raw limit.
  Technical deletion binds at most t IDs. Personal exchanges include at most
  64 KiB of original result, two bounded C-sized custody inspections, ≤140
  artifact keys (≤384 bytes each) per inspection, ≤17 account/role keys (account
  IDs ≤128 bytes), exact source keys (≤256 bytes), fixed receipts and eight
  absence responses. Hence request/response bytes are O(bI + p(C + 140×384 +
  17×128 + 65536)), plus fixed technical workflow payloads and protocol overhead.
  There is no payload fetch for rejected raw candidates. I follows the installed
  SDK primary-key storage limit; Auth personal IDs additionally cap at 256 bytes.
  Native capture must retain actual statement and protocol bytes, including retries.
- Request boundary: the installed delete trigger already requires a versioned
  terminal registration consumer proof, looked up from the exact workflow binding.
  Other request retirement uses its existing native consumer inside `eraseCopy`.
  Synthetic technical or historical unclassified bindings remain recoverable;
  deleting a status or reaching an age does not authorize their minimization.
- Growth check: full and short suites execute registered maintenance with
  fresh 1000-key cohorts and genuine consumed personal copies, including a lost caller
  readiness write and an HTTP revoke request. Workflow history, old-created/recent-
  completed history, request bindings and irrelevant account/custody-role history grow independently
  at 256/1024/4096. Zero-eligible uses one raw page; drain plus three repeated-empty
  pages charges all four pages in one capture. Preparation does not consume measured
  targets. Raw statement/plan, examined-row, buffer and byte evidence and background
  attribution are emitted by those native checks. Fixed cohorts equal their admitted
  raw budgets; there is no deep history baseline or repricing by returned count.

The focused causal cases also pin inclusive producer cutoff ties, pending then recovered
custody, late insertion inside the captured upper key, a 60-page continuation, deletion
rollback and lost native receipt/reply replay. Personal writer closure is
`closeAuthSdkWriters(id, invocation)`. Auth passes the caller's original deadline,
signal and reservation receiver to Accounts' installed finite `retireWorkflow` overload.
Default `maxAttempts=1`, admitted ceiling 8. The supported producer reserves each actual
dispatch; synthetic attempt/wait envelopes do not establish reached work. Its returned
`{fence, attempts, failedWork}` and budget-error attempts/dispatch ledger are recorded
on the same operation, including after expiry. Aggregate failed-work counters are ignored.
A malformed funded success is an error. Failed reservations and reached failures are never
refunded. A lost COMMIT reply converges on the same permanent native closure identity.

## Share the operation budget across copies

Admission fixes pages P≤60, raw slots B=1000P and attempts A≤8 before native effects.
Each local phase has a finite invocation-wide multiplicity: preparation/open/examination
at most P, consumer/receipt/deletion/absence at most B, original custody and fence reread
at most 2B, and closure dispatches at most BA. Closure recorder expansion follows the
admitted 16 roles; physical deletion follows the 139-artifact/10 MiB custody, with
139 exact artifact removals after absence. `AUTH_RETENTION_PHASE_COST` and
`AUTH_WORKFLOW_RETENTION_COST` in [`src/core/retention-cost.ts`](src/core/retention-cost.ts) own these executable
ceilings. Reservations are dispatch ceilings, not measured native work. Snapshots expose
paid dispatches, actual raw examined keys and closure outcomes to the caller without
putting SDK payloads or keys into the counts-only DBOS result. Replaying within an
operation consumes another admitted page and retains earlier charges. A later maintenance
tick is a separately admitted operation against the same saved frontier and exact receipts.

Copy transactions check the same cancellation/deadline before native queries and set
transaction-local timeouts from its remaining time. Cleanup uses the original connection
so expiry cannot suppress rollback. Result polling receives the absolute deadline. SDK
one-shot deletion checks the same lifetime before each reserved dispatch; it never
introduces an unbounded delete retry or cancellation write. The SDK's scan and state/fence
reads use plain pool queries; admission does not claim bounded pool acquisition or wall-clock
completion of those reads. Native capture retains their entire reached work, including errors.

Capture shared caller identity across copies, paid failed or lost replies, outer replay,
post-fence deletion and inventory minimization, raw 1000-key pages, pending or rejected custody,
and drain plus three repeated-empty batches. Vary full and short pages and the independent 256/1024/4096 axes.
Include nested statements, rows, buffers, wire bytes and background work in [performance acceptance](../../docs/areas/performance.capabilities.md).

## Erasure cursors

The [Auth baseline](db/migrations/) uses a PostgreSQL identity column on each
table. Client coverage resumes from the user ordinal. Client reduction resumes
from the consent ordinal. Never compare ordinals between tables. Each sequence
starts at one and can have gaps. The update guards reject reassignment through
`SET traversal_ordinal = DEFAULT`. Deleting a user removes its ordinal binding.
Consent keeps its own ordinal until the delayed drain removes that row.

The [reduction worker](src/account-workflows.ts) accepts an empty first boundary
or a canonical decimal ordinal. A replay returns the unacknowledged portion of
the original page. The next page and final completion require matching delivery
and acknowledgement counts. The [workflow](src/workflows.ts) resumes the recorded
child or retries its failed step. Only the ready consent transition for that
client, operation, scopes and first-party status can close the terminal page.

## Workflow ID reuse audit

Retention removes execution history, not native command receipts or approval
expiry checks. Reusing an old ID does not restore an expired authorization:

- `accounts.registration`: the original native handle reservation and pending
  commands replay their receipts with their original deadline. Provisioning and
  activation enforce that deadline. Expiry requires the matching pending account;
  a completed active account fails that check before Auth erasure. An already
  expired registration replays expiry/release receipts and idempotent erasure.
- `accounts.client-reduction`, including `:page:` continuation IDs: the original
  approval expires within 300 seconds. Native progress is keyed by operation ID,
  records its cursor and completion, and refuses changed inputs. Owner barriers
  and cleanup receipts also retain their original keys.
- `accounts.operation`: automated registration, organization creation, rename,
  membership changes, operator transfer, deletion, operator fencing, consent and
  authorized session revocation revalidate native approvals (at most 300 seconds)
  before effects. Native commands use the approval's stable command prefix and
  retained receipts. Delete/revoke continuations require the exact native
  allowlisted operation and independently expire within 300 seconds; they cannot
  be recreated by workflow ID alone. Historical
  callback-only unapproved revoke paths use `wf:<ID>:<phase>` native keys;
  production bindings refuse unapproved operations.
  Operator session opening and transfer acceptance do not start a DBOS workflow.
- `accounts.membership`: the shared registrar reauthorizes reserve and new publication;
  native authorization expires independently of DBOS history. Every positive Realm operation reserves a fresh
  generation, including role confirmation and rejoin. Its registered publication step first recovers an exact
  committed source proof mechanically, without needing a lost bearer or publishing again. Registered `finalize`
  consumes proof after publication; compensation commits `cancel` before finalization, then uses the original
  `terminalize` and `release` steps and receipt keys for authoritative inverse removal. Realm work refuses missing
  protocol wiring. These steps use `wf:<ID>:<phase>` native keys and bind the original input. Stable inverse
  reservation and generation have separate lifetimes; replay cannot spend a later generation. Ordinary leave,
  organization and operator authorization/order remain unchanged. Terminal release carries the exact reservation
  and terminal proof. This registrar runs in the composing caller's executor; Auth retention never visits kernel's
  system schema/application. Access owns the reconciliation barrier.
  Cost: constant durable steps and point commands per operation; native rows/blocks/connections/output, including
  nested DBOS and proof work, are measured at 64/512/4096 in the kernel's Realm transition growth acceptance.
- `auth.maintenance.tick`, `auth.workflowRetention`, and the separately composed
  `accounts.website-protocol-expiry` schedule intentionally repeat bounded,
  idempotent pruning primitives. Signing pruning uses its generation compare and
  swap. Reusing a scheduled ID only performs another bounded maintenance pass.

Fresh approvals for the same actor and logical operation retain the same native
command prefix. The permanent native approval-binding receipt refuses changed
business input or principal assignment. DBOS history retention therefore does
not discard the effect authority or allow a second effect for that logical key.
