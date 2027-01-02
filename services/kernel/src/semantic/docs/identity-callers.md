# Identity callers and reviewed Person checks

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Caller contracts

The [native call](#exact-existing-callable-compatibility) and [asynchronous HTTP operation](#ordinary-http-asynchronous-identity-operation)
have different completion points. A 202 acknowledges durable admission. Only the original job and both
participant receipts can establish publication.

### Reviewed Person identity precondition

Check paired evidence with the existing [native guard](../reviewed-person-identity.ts) on the original
Subjects. Preserve authorization, replay and admission order. Refuse an unsupported observation.

Optional expectedIdentity.endpoints is a strict pair bound to subjects BEFORE sorting/hashing. Endpoint has
subject UUID, positive safe all-kind revision, canonical nonnegative decimal securityRevision (zero at birth),
source bangumi/vndb or their exact bangumi_cross_media/vndb_cross_media claim aliases, externalId,
claimTransactionId UUID, property and value. Bangumi person:N maps to wdt:P6298=N; VNDB sN to
wdt:P3180=sN, using canonical positive numbers. externalId/value each spend at most 255 UTF-8 bytes;
expectation spends at most 4096 bytes. Same/cross-provider pairs are legal. Evidence fixes Person/Global,
grants no authority and leaves equivalence to the reviewer.

Subject GET accepts paired reviewIdentitySource/reviewIdentityExternalId; partial/malformed pairs fail.
Optional reviewedIdentity is Endpoint|null; null means incomplete/ineligible evidence. Read claim, latest
all-kind revision/security and selected Global identifier in the final authorized transaction, preserving
freshness/disclosure, sessions, documents/viewerActions and private/no-store. Redirect following cannot yield
positive original evidence. Only positive original claims expose their transaction identifier.

After authorization, exact replay and saved preflight errors, BEFORE terminal capture/effects, resolve both
tuple homes with server routeKey and both Subject homes. All four must share the admitted partition;
foreign/fenced/moved/unresolved incarnation or unsupported coverage is atomic_guard_unavailable via native
HTTP503. Lock positive claims FOR SHARE in tuple order, then Subjects FOR UPDATE in ID order. Compare claim
binding/transaction, visible Person, absent redirect, security and all-kind revision. Missing claims fail
without gap locking. Reuse effectiveGlobalSlotFacts: require complete selection, at least one nondeprecated
string and exact agreement of every nondeprecated value. Display/rejected candidates never count.

Editorial/type/moderation/disclosure writers update Subjects. Erasure independently mutates claims,
fact/candidate payload and adoption heads: hold selected-row/head SHARE locks too. Hold exclusions through
effects/receipt/outbox COMMIT or ROLLBACK; drain/restart reacquires and compares. Retain SERIALIZABLE,
200ms lock timeout, bounded retries/deadline. Exact replay wins before comparison after mutation/redirect;
current authority/erased results remain. Digest the whole validated ordered body with actor/operation.
Changed evidence, omission/presence or swaps conflict. AccountAgent gets no implicit Person guard.

Price prevents redirecting an unreviewed identity: four primary locks, two claim/Subject/latest-revision/
redirect seeks and two slots. Compact slots have at most 32 assertions (33rd expands), expanded slots at most
32 candidate points. Up to 64 selected-row plus two head locks yield 70 locks. Oversized/incomplete evidence
is unavailable, never sliced. Evidence is 4KiB, digest 32 bytes, no ledger. Logical bounds are not measured Cost.

Ordinary HTTP merge admits the native identity job and answers 202 `{operation:{id}}` with Location polling;
`mergeSubjects` keeps the completed callable DTO for AccountAgent and unguarded callers. The Person guard runs
in the admission first-effect after authorization and replay. Legacy-only coverage refusal remains until
incarnation/fence exclusion is separately proved. Guard success proves no publication. Imports retains
original bindings and withholds credits until independent current canonical Person and mapping/Search/Library
publication. Content keeps its sole publisher; Rating/Content retain original COMMIT/ROLLBACK obligations.
Native races/growth and integration remain required.

Colocated store callers keep a single `authorization`; HTTP merge supplies `authorizationFor` per
partition because admission home and the redirected Subject partition can differ. Closing an unreserved binding
asks `authorizationFor` for the job home and each source home it delivers. Independent public readback is
the one-hop 308 plus the survivor GET. Foreign-home reviewed Person evidence answers HTTP 503
`atomic_guard_unavailable`. `done: true` still requires mapping and both participant receipts.

Original-funded Identity Source receiving prepares, checkpoints and finishes through Core's
`event-callback-source-association` profile on the same Pool, Work client, ledger, reservation,
receipt, source position and deadline. Publication rereads Mapping `readJob` and the three
complete participant ACKs without inserting a new event. Access owns the original-source reader
and reversal settlement; Commerce and Search own their participant bodies; Library owns
`revalidateHold`. Installed owner declarations determine the disposition. Absent operands name
that owner and callable. Subject erasure keeps a separate source walk. Native History composition
installs the Accounts declaration binder before commands; merge, replay, custody and Accounts
readback keep those original bodies. Worker-installed Search and Library participants remain
required before Accounts verify/unverify can resume a job. Original-source native cases install
those participants, then run Accounts verify through `mergeVerifiedAgent` so the published job
and participant receipts exist before original-funded prepare/checkpoint/finish. The independent
Source maintenance Library emptySeeks ceiling is 128, matching its statement axis, because
coordinator produce runs Search/Library participants inside that frame and Search `readJob`
alone dispatches partition, job and ack seeks. Admission-only cases may still call
`prepareAdmission` without resume. Library cutover Access keeps
`collection:delete` with `library.collection` owner/type metadata so native grants compile.

## Exact existing callable compatibility

`merges.ts` exports `mergeSubjects(pool: Pool, options)` with `subjects: string[]`, optional `survivor` and expectedIdentity, actual
`AccountActor`, `idempotencyKey`, `Uint8Array digest`, `{digest, release: Release}`, `CommandAuthorization`, optional
`deadline` and `clock`. It returns `{survivor, redirected, revision, component}`; component is
`{partition: number, epoch: number, position: bigint}`. `mergeSubjectsInCommand(tx, transactionId, options)` shares
revision/redirect work with account verification; its options are survivor, redirected, release, optional
verificationReceiptId and allowAccountAgent. The helper performs effects, not admission.
The type aliases `MergeSubjects`, `VerifyAccountAgent` and `UnverifyAccountAgent` reference actual exports so their
callable types cannot silently diverge in this specification.

`account-agents.ts` exports:

- [`ensureAccountAgent`](agents.md#account-agents) takes `{account, projection: {revision, mainPosition}}`
  for delivery and repair, or `{account, kind, name, language?}` on a combined store. Both return
  `{subject: Item, created: boolean}`.
  account is `string | Pick<AccountActor, 'accountId'>`; kind is person, organization or software.
- `verifyAccountAgent(pool, {account, catalogue: string, receipt: string})`;
- `unverifyAccountAgent(pool, {account, receipt: string})`.

The latter two return exactly `{survivor, redirected, revision, subject: Item, component}` with the component above.
Their successful inputs and DTOs remain unchanged, with no pending DTO or polling. Each successful return MUST wait
for its job to publish, including the already-verified/same-receipt branch and the reversal replay branch. A mapping
or merge revision alone cannot satisfy replay. Idempotence means the same job/receipt and no repeated structural
effect; the existing already-verified branch can report the current catalogue revision/component. Do not impose
byte-identical historical DTO values or freeze the native component position as a new replay contract. Keep the deterministic `accountAgentId(account)`, native kinds,
matching Person/Organization restriction, catalogue survivor, reciprocal backlink and verification receipt on the
merge revision. Software verification remains rejected. Reversal restores only exact recorded moved links, including
Context/filter identity, without undoing unrelated subsequent facts or creating an account lifecycle generation.

Existing `access/agent-verification.ts` has `mergeVerifiedAgent(pool, AgentVerificationWorkflowRequest &
{receiptId: string}): Promise<void>` and `unmergeVerifiedAgent(pool, AgentVerificationReversal): Promise<void>`.
They call those exact native Semantic inputs. `registerAgentVerificationWork` registers durable
`accounts.agent-verification.merge` and `accounts.agent-verification-reversal.unmerge` DBOS steps. Publication wait
belongs INSIDE the same step, before success lets the workflow write its public page/approve/finish or remove the
page/finish reversal/clear pending. A crash resumes that same receipt-bound step, including after effects committed
but before its output was journalled. Do not add another Accounts status, decision receipt or intermediate approval.
The current reversal's pending receipt/catalogue comparison still prevents an old delivery undoing newer review.

Ordinary merge uses real Global `subject:merge` through `authorizeSemanticWrite` and `globalContextAnchor` in
`semantic/http/subjects.ts`, preserving native current required anchor checks. A cross-partition proof is bound to one
command partition, so every identity command obtains its own through `authorizationFor(partition)`: receipt lookup and claim
at the actor partition, admission at the home partition, acceptance at the binding partition, and the terminal merge at
the redirected partition. `runCommand` mints native time and
calls `authorization.authorize` before `readReceipt`, even on replay; `currentCommand(tx)` exposes the completed
binding only on that live transaction. Never serialize that binding as permission. Replaying a user response must
re-authorize the current request. In contrast, admitted immutable job intent is trusted internal durable work
already committed by that admission, not a fresh command on behalf of a fabricated user. Existing platform work
uses `runCommand` without a user basis, and account verification/reversal checks `currentCommand(tx).basis === null`.
Bind job execution to the persisted job, exact scope and native home fences, through the existing outbox/DBOS
composition. This is not a new bypass port or a kernel-wide rule about user authorization after admission.
Account/follow effects retain their real active/terminal account locks and current nativeT contract.

## Ordinary HTTP asynchronous identity operation

Ordinary merge keeps `POST /v1/subjects:merge`, body `{subjects: [id, id]}`, the current native Global
`subject:merge` authorization and quoted structured-field `Idempotency-Key`. After durable admission it answers
**202** `{operation: {id}}` with `Location: /v1/subjectIdentityOperations/{id}`. This acknowledges admission only.
The opaque operation ID identifies the same durable native identity job and receipt, not a separate HTTP scheduler.
Identical authorized replay returns the same operation and Location, including after publication. Different-body
reuse remains `422 idempotency_conflict`; authorization precedes receipt lookup. Admission commits the immutable
intent, pending control/epoch and wakeup atomically before returning the locator. No completed merge DTO is returned
from this POST. An overflow is `409 identity_group_overflow` before ANY job, control, epoch, revision, redirect,
mapping, participant, receipt or outbox effect; the cap stays 4096 originals per resulting group.

`GET /v1/subjectIdentityOperations/{id}` uses CURRENT native authorization on every request, including after
publication. It requires the ordinary merge authority and current disclosure of the original and terminal subjects;
operation possession and an old admission receipt provide no authority. A hidden original cannot be exposed through
a public terminal. Unknown and denied operations return the same concealed `404 not_found`, without a session
component or result disclosure. POST and GET authenticate before operation lookup, including unknown operations.
The native Accounts producer issues a bearer before suspension; suspension advances the authentication floor and
fences the account before Auth revokes sessions. That pre-suspension bearer receives **401**, JSON problem code
`invalid_credentials` and exactly `WWW-Authenticate: Bearer error="invalid_token"` on both admission and polling.
`invalid_token` is the challenge text, not the JSON code. Invalid credentials never become anonymous; an absent
GET route returning 404 does not satisfy authentication or polling acceptance.

Correct-password sign-in is Accounts' own native `403 ACCOUNT_SUSPENDED` with no session, cookie or token;
wrong-password sign-in retains ordinary 401. This is Accounts evidence, not a second Semantic fixture or API.
The kernel's verified-suspended `403 account_suspended` remains a defensive branch for a verified bearer of a
suspended, unfenced account, not a native persona. Current source and original/terminal disclosure on polling and
bans over independent grants remain mandatory.

An authorized GET answers exactly one of:

- `200 {operation: {id, done: false}}` while the native identity epoch is pending.
- `200 {operation: {id, done: true, result: {survivor, redirected, revision}}}` ONLY after the epoch is durably published.

The result uses the native completed merge fields. Neither response includes affected-original vectors, private
participant state, work frontiers or internal receipt details. A committed redirect/revision, mapping step,
ordinary Search checkpoint or local participant completion is insufficient for `done: true`. Completion requires
control custody of mapping and BOTH fixed version-1 Search/Library receipts, covering every prior home removal,
addition and fence installation before publication. Receipt verification binds native `transactionId` together
with `{partition, epoch, position}` and job/step/version/scope. A native `noEffect` command may reuse a position;
position alone cannot identify a transaction or certify completion.

The existing request deadline, Access evidence TTL, global problem `effect_status` and its
`not_applicable | not_applied` values do not change. Do not report a durably admitted operation as `not_applied`
when a request deadline expires: after admission, recovery is through the same receipt and locator. A lost response
or process crash leaves the operation pending and replay recovers that same admission; neither failure cancels
committed work nor declares early success. This response binding is required implementation work, not permission
to extend deadlines or add a global problem status.

Accounts verify/unverify use this SAME native job and publication boundary. Their callable successful DTO remains
unchanged. The existing durable DBOS merge/unmerge step waits internally for publication before approval or clearing
pending; Accounts adds no polling step, pending success DTO or second operation protocol.
