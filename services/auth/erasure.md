# Erase Auth data and publish evidence

[Auth service](README.md) · [`erasure-native`](src/erasure-native.ts) · [`erasure-consumers`](src/erasure-consumers.ts) · [`erasure-copy`](src/erasure-copy.ts) · [`erasure-history`](src/erasure-history.ts)

Track the permanent obligation from the first fence through each native consumer and shared workflow copy. [Deletion](../../docs/capabilities/accounts/deletion.md#access-and-auth-participants) defines what counts as participant completion.

## Native erasure and custody

The existing deletion operation accepts a durable `auth_erasure` obligation after
its trusted deleted/fenced account read. The original account and epoch floor,
applicability, phase and independent raw-key cursor live in the Auth database,
outside DBOS. The recovered `erase-auth-owner` step joins the same obligation.
Default maintenance redrives one unfinished native page without a session or a
fresh approval. No production Auth module imports the kernel.

Each native page checks the current phase inventory, selects at most 48 keys,
returns at most 1 KiB per key and checkpoints with its mutations. Select and
fence an owned client under its existing lock. Subsequent pages reacquire that
client lock. Access tokens, attributed protocol
rows, refresh tokens/families, sessions, operating openings, recovery proofs and
establishments, effect receipts, provisioning receipts, credentials, assertions,
registration stages, coverage, reduction progress and client resources drain
before their parents. Native DELETE guards independently refuse user/client
cascades through remaining children. Authorized surviving password credentials
and unrelated clients are retained.

Producer-side typed columns associate reset/WebAuthn/OAuth verification, refresh
families, website client assertions, operating sessions/tokens and native stages.
These are written in the artifact's native transaction.
Provisioning receipts inherit creator/operator roles from their uniquely bound
native registration stage in the credential transaction, and retain that stage's
release witness until activation or release is terminal. Native workflow producers
pass the actual stage key; a locked point read refuses provisioning if erasure has
already removed that stage. Native account and client
fences reject late issuance, recovery and reduction writes; minimal client replay
fences survive metadata deletion. Verified-account recovery counters keep exact
native HMAC-key associations, including retired secret generations. Anonymous
transport counters are never assigned by IP address.

User deletion writes the original `clock_timestamp() + 310 seconds` consent
cutoff once. Website access/ID token lifetime is 300 seconds; the native signing
and verifier limits accept no additional leeway. The extra ten seconds therefore
covers the composed maximum. Retries retain the original cutoff. Each due page
selects one account and one client, takes that client's lock, removes its consent,
and checkpoints on the same transaction. Only actual residue absence removes the
marker and persists completion, including the final page. Live-user stale markers
are discarded without changing live consent. Sleep holds no connection.

## Retire exact native consumers

Native request rows have typed subject/human/operator/client/stage locators. The
default deletion caller and maintenance scheduler compose the same native consumer
continuation. Its held key and pending reason checkpoint before the Auth connection
is released; foreign source commands finish before another connection is acquired.
Neither a session nor a renewed approval supplies mechanical release authority.
Confirmed deletion first commits its permanent Auth obligation, then finishes the
original source responsibility releases and deleted-handle redirect under that
same committed continuation before waiting on native Auth pages. A registration's
source deadline can outlive the continuation; waiting does not renew its authority
or postpone those already authorized source consumers.
The pinned SDK's workflow patch preserves the old step order for existing
histories. An old continuation that already expired before its source release
remains refused; this path never restores its former authority.

- Registration records its original workflow/activation keys before source work,
  and its actual operator reservation when that command returns. Erasure removes
  ciphertext and credential digest while retaining this release witness. A lost
  activation reply consumes the private `OriginalLifecycleResultPort` reader's
  actual committed result without invoking activation or transient provisioning
  evidence. The exact original stage, provisioning receipt, reservation and
  activation key form its `OriginalLifecycleRequest`. Auth releases its checkout
  before the reader, then independently reacquires its erasure/obligation and
  stage/receipt locks and compares the original bindings before recording the
  existing terminal activation proof from the returned outcome. The producer's
  native transaction, epoch and position describe the original source command;
  Auth's consumption commits in a separate transaction. Otherwise the
  existing source expiry command decides whether its original thirty-minute
  deadline is due. Only actual expiry, handle release, operator retirement/release
  and child Auth obligation acceptance establish release completion. Full native
  proof retains those exact reservation bindings and returned results until the
  LAST original stage, provisioning receipt and workflow request is deleted.
  Stage deletion alone does not retire the request's exact binding reader.
  Indexed final-reader checks run in each deletion transaction, including the
  ordinary SDK request-retention trigger. Expired proof then retains only its
  existing `(store,key)`, JSON `binding: null` and `result: {outcome: 'expired'}`.
  Permanent original native expiry/release commands and operator slots still
  refuse old writes; no new stage, receipt or request can reuse that proof key.
  Existing exact-key request/receipt replay may finish while its original row
  remains. The minimal skeleton supplies no authorization or source outcome.
  Unknown source/release/responsibility returns retain the original witness and
  the existing `native-stage`/`native-release` pending branch, never a success.
  Completed/expired timestamps alone cannot close a registration consumer.
  Activation drops its handle, reservation and operator links after the same
  final-reader boundary, retaining only `[registrationId, workflowId,
  activationKey, accountId]` and the exact actual activation result. The original
  result reader remains usable after transient provisioning evidence expires,
  without renewing its deadline or supplying caller disclosure/session authority.
  Missing, imported, minimized or mismatched originals remain
  `native-stage`/`native-release`; the actual current account state never
  reconstructs an activation result. The retained
  actual result must not be nulled to pretend that missing reader is delivered.
- Credential consumers lock the actual receipt under the existing permanent
  account/client fence. A real committed CAS result is retained with its original
  operation, effect reference, digest, subject, floor and opening receipt. An
  uncommitted effect receives a terminal refusal only while that permanent fence
  excludes every later credential writer. Proof, physical witness removal and
  checkpoint share the same transaction. A source identity fence prevents receipt
  reuse after cleanup. Credential application takes the client/role admissions
  before its source-row lock, matching erasure's producer order. Surviving
  credentials are never reapplied or removed on behalf of an erased client owner.
- Recovery consumes a lost committed result through the producer's
  `readRecoveryResult(reference)` composition and actual private original-result
  port. The producer derives the original operation key from Auth's establishment;
  Auth independently compares the account, receipt, establishment and floor with
  that returned outcome. Both lifecycle consumers validate the original native
  partition, epoch, position and transaction ID before recording a proof. No
  checkout spans the foreign read. Recovery reacquires the same erasure obligation
  lock as activation, then locks and compares its exact six-field establishment
  binding, original Auth floor and receipt. Its existing terminal proof records
  `{outcome: 'released', sourceResult: original.outcome.value}` in the consumer's
  separate transaction, without invoking `completeRecovery` or reading current
  account state as proof. A missing, imported, minimized or mismatched original
  retains the establishment and `native-release` pending state even after account
  deletion. Only a still-active fenced source may use the ordinary live completion
  port, which keeps its existing authenticated establishment and expiry checks.
  After that live completion returns, the native continuation rereads the private
  original result and uses the same locked binding, floor and receipt comparison.
  It records no result-less terminal marker on the strength of the effect reply;
  an unavailable or mismatched original keeps the establishment pending.
  No source lifetime or user/session disclosure authority is renewed. This supplies
  no retention exception for creation descriptors, request JSON, handles or
  approval business payload.
- Reduction retains the original operation, delivered ordinal page and count of
  acknowledged owners. The permanent erased-client obligation admits only that
  existing gate. Continuation uses each original page/owner source key, its actual
  barrier and the existing bounded session cleanup/completion primitives. The
  source floor invalidates remaining sessions; the native page eagerly removes at
  most one. Native finish and request terminality commit together. A disappeared
  delivered owner without acknowledgement leaves a precise count gap pending.

Credential proof is one point operation per raw receipt, with the original page
transaction and checkpoint. Other consumer pages admit one outer locator within
the 48-key budget, reserving space for its proof, indexed final-reader checks and
nested continuation work, including reduction's existing eight-row ordinal batch.
Ordinary pages also reserve child and client seeks. Only one held consumer is
continued per page. Locators stay within 1 KiB each and 64 KiB total;
there is no workflow-history search or account-map fanout. The native consumer
growth acceptance measures proof, trigger work, cleanup, transaction and checkpoint
at 256, 1024 and 4096 unrelated stages, effects and native request histories with
constant rows/statements/output and logarithmic blocks using the shared harness.
The real source-expiry acceptance waits for Access's actual deadline; it never
backdates source state or removes a responsibility hold to make deletion eligible.

## Native shared-copy custody and proof publication

`erasure-copy.ts` installs an Auth-owned recorder on the pinned SDK's real
`auth_dbos` tables after native schema compatibility probes. Transactional
`DBOSClient.enqueueInTransaction`/`sendInTransaction` commit exact work, complete
typed account roles and actual copies together. Registration and account workflows
include operating-human, initiator, operator, member, previous operator, delegate
and client-owner roles supplied by native inputs/approval context. Client-reduction
pages keep transient owner IDs inside their native step and carry independent
ordinal boundaries; child creation records its exact parent and native progress
locator. The last actual native consumer records an exact, bounded result
commitment in `auth_copy_work` outside DBOS, atomically with the native operation
terminal marker. Registration and reduction verify their original native source
keys, bound atomically with the actual SDK copy at creation, before recording it.
Native source cleanup cannot remove that exact handoff identity.
`completeCopy(database, workflowId, result?)` consumes the actual SDK return and
compares it with that commitment. Caller consumption precedes private disclosure,
so a lawful disclosure denial cannot strand native retirement. Default history
recovery invokes the same consumer for a lost caller, without a caller retry or
reopening an approval/session. SDK SUCCESS only guards a nonblocking result read;
a missing commitment, failed/live return, mismatch or unmapped copy stays pending.
No private result or exception is retained in the native commitment.

An execution has at most 139 native rows and 10 MiB: three status/input/output
rows, 60 operation rows, eight event keys, 64 event-history rows and four messages.
A status is at most 4 KiB; another artifact is at most 64 KiB including SDK
bookkeeping. The recorder refuses undeclared streams, incomplete roles and budget
overflow before the native write. Erasure uses eight exact locator keys per page
and one execution per minimization unit. [`sdk-retirement-fence.ts`](src/sdk-retirement-fence.ts) binds the SDK
owner's actual `DBOS.retireWorkflow(workflowID, invocation)` returning
`{fence, attempts, failedWork}` and
`DBOS.getWorkflowWriterFence(workflowID)` in this same Auth runtime and database.
`closeAuthSdkWriters` stays one-argument and funds that invocation internally.
The SDK one-argument `retireWorkflow(workflowID)` call stays unfunded.
Its receipt type comes directly from the installed SDK's original
`WorkflowWriterFence` export. Missing methods, native migration/coverage, malformed
receipts or any generation other than the producer's closed generation `2` stay pending before
request retirement or physical deletion. Method presence alone proves no closure.

## Prove a workflow copy can be deleted

`eraseCopy` first locks the original copy generation, exact roles and native source
mapping. Its producer commitment and actual caller/recovery result consumption must
already exist; live or historically unclassified request consumers remain pending.
The Auth parent continuation link stays unchanged across retirement; transactional
`DBOSClient` enqueue does not stamp that link into the SDK's native parent column.
An original erasure-source workflow additionally requires its exact applicable
obligation's accepted, discharged and published source facts. Deadlines, SDK status
and current account state cannot supply these facts. The native obligation retains
its original floor, kernel version/time and continuation/receipt identities.

The SDK retirement body joins all native writers, including old executors, and
revokes their execution token without cancellation. Auth releases its recorder lock
before that supported call, whose transaction also touches the recorder, then
reacquires it and revalidates the same original custody and bounded artifacts.
The returned `{workflowID,generation,closureID,closedAt}` must exactly match a genuine
native reread. Auth persists only generation, closure UUID and closure timestamp
beside the existing workflow ID in `auth_copy_work`, atomically with local retirement
and before request minimization. These fields and the original source key, result
commitment and result-finished timestamp are immutable. No payload, error, stack or
data hash is stored as fence evidence.

Only then does supported `deleteWorkflows([workflowID], false)` remove history.
Every existing exact physical family probe must be empty, and a post-delete native
reread must still match, before `absent` is recorded. Cancellation after closure
would itself be a forbidden writer and is never attempted. Lost replies resume
from the same permanent native receipt, including after physical deduplication
deletion. The SDK owns its guards, permanent control identity and backup custody;
Auth adds no SDK retirement SQL or second maintenance runtime; retention reads only a bounded existing PK range. Default history and retention
use this same primitive and retain precise pending codes in receiving progress.
Unknown old copies or native rows preceding the creation cut remain pending;
no scan attempts to infer their account roles. Native/source proof, final Auth or
shared-history participation, root completion and external backups remain independent.

[SDK binding](test/sdk-retirement-binding.test.ts) and [retirement fence](test/sdk-retirement-fence.test.ts)
cases require eligible, genuinely consumed
registration retirement and exact receipt persistence across physical deletion and
idempotent retry. Unknown mappings and living histories remain pending and present.
Missing capability still refuses retirement.

## Publish Auth evidence to Access

`AuthService.internal.consumeAccountErasure(accountId, receiptId, workflowId)` is
called by the actual `erase-auth-owner` step, in its SDK context, after the real
committed continuation authorization. The native obligation writer commits source acceptance atomically with its
obligation/progress under the producer fence, separately from the final validated
native transfer. Acceptance alone emits no witness and
blocks native cleanup. The native transfer preserves the original kernel
version/T and continuation/receipt identity in the existing `auth_erasure` root;
exact replays do not reopen the discharged source dependency.

The default maintenance host independently redrives the early native-consumed
witness and later local-copy completion through `TrustedAccessPorts`:
`readAuthErasureBarrier`, `readAuthErasureSource`,
`recordAuthNativeConsumption`, `recordAuthHistoryCompletion`. A missing capability
is unavailable/pending. Publication failure leaves the permanent phase pending
for default redrive and does not abort the other already-authorized source
releases. Final completion additionally requires the kernel's matching earlier
native-consumed fact. Pending-registration expiry retains separate native
cleanup semantics and emits no active-account barrier proof. Explicit older
separate-store workflow hosts retain their SDK behavior but have no Auth-local
coverage cut or completion proof.

The kernel sees only the immutable technical tuples through the fixed Auth-only
binding. Auth imports shared types from `@rezics/auth-contract`, never kernel
runtime modules or a kernel pool. Local completion and submission progress live
outside DBOS, so final purge, executor loss and lost replies cannot erase them.
The [terminal Auth step](src/erasure-acknowledgement.ts) runs after local history publication.
Under the native writer fences it reads the current receipt, deployment coverage, original
source and consent cutoff, remaining roles and persisted applicability. It releases Auth
before calling Access. The Access acknowledgement transaction locks the same current
receipt, binding, original source, physical and receiving custody and verifies the historical
copy proof. The immutable initial inventory and subsequent discoveries determine
`erased` or `none`. The absence of a user row cannot establish `none`.

The ordinary maintenance turn takes one indexed, rotating retry from previously published
native obligations independently of its copy page. Existing publications enter this queue
on upgrade. Order by first publication, then by the most recent attempt for a retried item.
The number of native pages already completed never lowers its priority. A successful Access commit records `acknowledged_control_revision` against the
local receiving receipt. A crash before that write retries the same obligation through
Access's idempotent acknowledgement. Imported obligations keep their [restore path](restore.md).
See the [deletion owner](../../docs/capabilities/accounts/deletion.md#access-and-auth-participants)
for independent participant obligations.

## What can still block erasure

Auth acknowledgement stays pending when any required owner cannot prove completion.

- Kernel shared history requires independent producer and minimization evidence after
  consuming the separate Auth-local completion fact. Neither Auth phase waits for the
  final global acknowledgement.
- Historical opaque protocol rows and historical role fields lack a deployment
  proof when their original typed source custody is unavailable. The [role inventory](parties.md)
  classifies supported sources. Ambiguous or untyped original parties stay unknown.
  Finishing an [ordinal page](retention.md#erasure-cursors) does not establish role coverage.
- [Metadata disposition](src/metadata-privacy-contract.md) removes opaque configuration fields.
  Arbitrary contacts remain closed to new writes. Typed creation and request roles come from
  their original native producers. Fences and source approvals cannot be inferred from personal text.

- A stalled registration on a surviving subject can still require its native
  release consumer's stage witness. That lifecycle must supply a terminal proof
  before the witness can be removed; history deletion is not such a proof.
- An unfinished credential-effect witness for a surviving subject remains pending
  when an associated account or client is erased. Its native consumer must supply
  a terminal-refusal proof; a missing user or shared-history deletion cannot
  substitute for that proof.
- Unknown historical registration bindings, lost operator-reservation identities,
  unresolved delivered reduction owners and unknown native requests remain pending.
  Their surviving release witnesses are not discarded or called complete.
- Ordinary live activation/recovery still resolve their current Auth evidence
  before command replay. Mechanical erasure consumers separately use the private
  original-result reader described above for genuine lost committed results.
  An absent original result or source capability retains the exact stage,
  provisioning or establishment witness; elapsed time, current account state and
  workflow terminal status cannot reconstruct that result or authorize a new effect.
- External delivery-provider diagnostics/logs and backup restore deletion replay
  are specified by the [external custody and restore contract](src/external-custody-contract.md).
  Native Access point and feed discovery bind restored Auth import and isolated reconciliation.
  [Restore admission](restore.md) still requires actual receiving adapters and independent proof
  of physical readiness. A callback cannot establish provider deletion or restore safety.

The five indexed roles of `auth_recovery_copy_source` retain their original delivery
identities while provider custody is unknown. A single such role blocks acknowledgement
even after receiving installation. With no known delivery, independent physical coverage
is still required. Elapsed credential lifetime cannot complete erasure.
