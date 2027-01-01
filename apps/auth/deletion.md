# Review and confirm deletion

[Auth pages](README.md) · [`account-deletion-page`](src/account-deletion-page.ts) · [`organization-deletion`](src/organization-deletion.ts)

Verify the selected account and the consequence before dispatch. [Native deletion review](../../services/auth/management.md#personal-account-deletion-review) supplies the target. [Erasure](../../services/auth/erasure.md) continues independently of the browser.

## Delete account

Account and organization deletion share the [typed confirmation field](src/deletion-confirmation-field.tsx).
Each route supplies its own localized phrase, validation rule and admitted workflow. The field binds the
error to the same input and leaves focus, pending behavior and exact step-up continuation with the route.

`/account/delete` reads current advice and session-bound identity through
`POST /account-management/deletion-page`. Ordinary sessions receive authentication-required without private identity
or deletion preparation. Deletion is permanent, signs out everywhere and has no account restore. Review operated
responsibilities, last organization ownership and pending transfers; application/consent inventories cannot establish
eligibility. Keep owned applications and their warning visible with the prerequisites. Granted permissions are
read-only supporting detail here. Link to Security for owned registrations (`/security#applications`) and
granted access (`/security#connections`). Deletion cleanup disables and removes remaining owned registrations.
Their users lose access through those apps. Data stored outside REZICS is out of scope. Repeat the reviewed
email or fallback account ID at confirmation and provide a local Security exit beside the decision. Native refusal
identifies no prerequisite. Operator guidance uses the existing transfer route. Organization ownership uses
supported management, with Security as fallback when no trusted selected target exists.

Entry, retained-document return, an unknown execution in the current review and deliberate read Retry
each send one advice POST with the five-second
private-read lifetime and no automatic retry. Admitted advice mounts one clients and one consents inventory page,
20 rows each; further pages require navigation. Retirement aborts that lifetime and invalidates both inventories.
Return, read Retry, focus, dismissal and navigation send no command or extra session GET.
Advice uses `readJsonBounded` before fatal UTF-8/JSON: `105 + 128×6 + 252×6 + 2 + 64×6 = 2771` bytes for fixed
syntax, account id, email and nullable handle. Existing bounds remain 128 UTF-16 id units, nullable 254-unit email
with `@` and `.`, and a nullable 64-unit current handle used only as execute confirmation. The localized phrase
stays a client-only gate.
An authoritative identifier outside this browser bound makes the review unavailable.

Each attempt retains its original account, key and descriptor. Authentication saves an unsent continuation;
only execution dispatch's exact stored `submitted:true` proof permits sending. A missing dispatch hint invalidates
the continuation. Step-up compares human/target/key, refreshes advice, clears confirmation and requires another
explicit choice. Confirmation uses the localized phrase, trimmed, case-insensitive and NFC-normalized; execute sends the reviewed
current handle, not that phrase. Privacy
contact remains required. Stay preserves confirmation, feedback and focus; Leave retires receiving. Unresolved
sends retain their departure warning independently of current advice; dismissal hides only generic history.

## Confirm a personal deletion

Self-deletion reuses the shared sealed-reference approval contract and admits only exact original
`{accountId}` completion. Every POST has its own five-second headers/body lifetime, including abort-ignoring
transport. `readJsonBounded` rejects raw overflow before fatal UTF-8 decoding and JSON parsing. Approval is exactly
`{reference,expiresAt}`: nonempty sealed ASCII reference up to 4096 units, canonical ISO expiry up to 27 bytes,
usable only before expiry. Its allowance is the empty JSON skeleton plus `6×4096 + 27` bytes, including legal
reference escaping. Execution is exactly `{accountId}`: nonempty opaque id up to 4096 units, original identity
only, empty skeleton plus `6×4096` bytes. Extra fields, expired/incomplete variants and wrong targets cannot acknowledge.
Error bytes are bounded by the larger serialized closed refusal: `{error:account_operation_denied,
effect_status:not_applied}` at 400,401,403,409,413,415,503 or `{error:step_up_required,effect_status:not_applied}`
at 401 (JSON string values). Exact `{error:unavailable}`/503 also fits. Bare statuses/malformed bodies prove nothing.

Lost, timed-out or unreadable execution stays unknown through later refusal, absent account, sign-out, unavailable
advice, dismissal and replacement. Restored submitted hints supply no command evidence. Only original acknowledgement
resolves uncertainty; it survives private retirement as generic completed history, with cleanup/downstream custody
pending. Late results cannot complete replacement views, clear another continuation/key or reveal former identity.
An unknown execution clears old authority and checks current advice once for the same person and
operation. The review stays blank until the person confirms the same deletion again. If the check fails,
offer a read retry. A proven refusal never starts this automatic check. Advice grants no authority.
Native delete execute confirmation is the current handle; this page's localized phrase remains a client-only gate.

Submission costs two POSTs normally. Approval retries exact `503 unavailable` once; explicit deletion recovery may
retry execution once while current, preserving its identical key, descriptor and reference. Malformed output,
transport loss, timeout and proven refusal never retry. A later refusal cannot resolve earlier uncertainty.
Thus command cost is at most four POSTs: 10 seconds normally, 20 with both independent retries. Admitted entry adds
one advice and two inventory reads, for five requests normally or seven with both retries. An unknown
execution can add one same-view advice read and up to two inventory reads, ten requests total.
Each admitted return or read Retry adds
three reads and zero commands; authentication-required advice reads no inventory. Counts are population-independent.
See [native account deletion costs](../../services/auth/management.md#personal-account-deletion-review).

## Delete organization

`/organizations/delete?organization_id=<UUID>` reviews only the selected organization through the private native
management reader in `organization-deletion.ts`. Its default same-origin POST to
`/account-management/organizations/deletion-review` binds the cookie session server-side with exactly the fixed
`account:delete` profile, returns only the selected organization's id, kind, handle and display name, and verifies
the initiating human. The native management ENTRY deletion authority and the same Auth session are revalidated
after I/O; failures retain the existing localized recovery in all eight locales. Recovery keeps
the selected organization and first discovered initiating human, and clears typed confirmation before each fresh review.
The closed response allowance is 30,946 UTF-8 bytes: the ready JSON skeleton with a UUID36 and 64-character ASCII
handle, plus six bytes per UTF-16 unit for the 1,024-unit opaque SessionProof ID and 4,096-unit display name. Handles
remain nullable and database-limited to 64 lowercase ASCII characters; display names remain nullable and use the
profile writer's 4,096 UTF-16-unit admission limit (the database column is unbounded text, so the native producer
refuses larger output). The browser still admits only lowercase UUID IDs for sessions and descriptors; the larger
native opaque-ID allowance does not widen that established browser rule. The confirmation phrase remains `@handle`,
then display name, then localized fallback, with no truncation.
Start the admitted review at the organization identity. Show available name and handle together, the exact
organization ID and the initiating human before irreversible effects and typed confirmation. Personal access
remains separate. With an unresolved send, lead with generic history and a read-only check. A readable
organization cannot settle the request. Acknowledgement establishes no cleanup status.
Submission revalidates the review and uses the installed approval, execution and step-up protocol. Accepted deletion
is distinct from cleanup completion. The browser shares [`account-operation-response-bounds.ts`](../../packages/auth-contract/src/account-operation-response-bounds.ts): approval is exactly
`{reference,expiresAt}` with
`DELETION_APPROVAL_MAX_RESPONSE_BYTES = JSON.stringify({reference:'',expiresAt:''}).length + 6 × 4096 + 27`;
execution is exactly `{accountId}` with
`DELETION_EXECUTION_MAX_RESPONSE_BYTES = JSON.stringify({accountId:''}).length + 6 × 4096`. Error receiving uses
`max(JSON.stringify({error:'account_operation_denied',effect_status:'not_applied'}).length,
JSON.stringify({error:'step_up_required',effect_status:'not_applied'}).length)`. References are opaque nonempty strings
up to 4,096 UTF-16 units and expiry must be canonical and still future. Only the exact original `{accountId}` result matching the selected organization
acknowledges this command. Advice, status, malformed output and mismatched identity do not. An acknowledgement means
the native tombstone committed with cleanup pending; it does not claim downstream erasure, backup removal or deletion
of external copies. Uncertain results retain the original human, organization and key through unavailable, missing,
denied and readable current advice, none of which establishes success or permits a fresh deletion.

Departure and selection changes retire private reviews, pending browser stages, completions and operation locks;
already dispatched native work continues. cached-page recovery is explicit Retry with fresh confirmation,
retaining the initiating human and any original uncertainty identity. warn on nonblank confirmation or a
pending or uncertain deletion; Stay preserves the exact in-memory review, while Leave retires callbacks without
cancelling or replaying native work. Authority loss releases an unsent draft warning, but every readback result
(including authentication-required advice) preserves an unresolved attempt’s departure protection independently
of current private authority. Recovery shows current advice without private labels or another command. Stay focuses
the recovery heading; Leave retires browser work without clearing its exact stored uncertainty fence. Storage loss
does not settle the in-memory attempt. Readback is deliberate, single-flight and uses the existing bounded native
page reader; it cannot settle the command or produce an authentication-and-delete continuation.
Even readable recovery advice omits private labels; it reports current readability only.

The read-only POST uses `privateAuthRead` and `readJsonBounded`: one five-second browser deadline covers fetch, headers,
and actual streamed success or error bytes before JSON parsing; the mounted reader's abort signal is forwarded and
retired responses are discarded. Step-up and unknown markers retain the closed version-1 descriptor under the existing
keys, capped at 231 raw UTF-16 code units: JSON for human UUID36, organization UUID36, original 32-hex operation key,
version 1, fixed `delete`, and `/organizations/delete`, including keys and punctuation. Oversized or unreadable values
remain invalid and block another deletion. Cleanup rereads and clears only the exact descriptor owned by an established
native acknowledgement or an explicitly abandoned unsent review. Failed bodies, unknown outcomes, sign-in, current
advice, unavailable reads and departure retain the original key and unresolved marker.

After a cached-page return, retain only generic mounted history and wait for a deliberate current review; that read never repeats or settles the deletion request. The page keeps known-unsent, dispatched/unresolved and acknowledged outcomes separate from current organization advice. History contains no identity or operation descriptor. Only the original exact native acknowledgement clears its owned uncertainty descriptor; generic acknowledgement survives private review retirement. A committed tombstone means cleanup pending, not downstream erasure, backup removal or deletion of external copies.

## Recognize an organization deletion receipt

An original exact `{accountId}` response is the only deletion acknowledgement; current organization advice
remains a separate observation. Entry costs one deletion-review POST. A confirmed submit adds one preflight review,
one approval and one execution (four POSTs through the first attempt); exact unavailable approval and execution
responses may each add one same-body retry, for six POSTs maximum through submit. Each POST has one five-second
headers-and-body lifetime. Cached return retires private advice and waits for a deliberate current review; that read and
each explicit read Retry add one review and zero commands. Focus, history and departure add zero requests. Timeout,
transport loss, malformed output and departure do not retry a command. Step-up returns to deliberate review and typed
confirmation. Every review has before/after actual Auth-session proof. Ordinary live-human advice returns
authentication-required without target, role or permission I/O, and exposes no target detail. An untrusted target/key
survives only as the auth continuation; exact-profile denial remains denial.

The exact admitted profile branch separately composes two native snapshots: four account reads, four partition-anchor
reads and two organization-role reads, plus bounded ENTRY preparations/checks and Auth proofs. If both entry and
submit use this branch, total review cost is eight account, eight anchor and four role reads, plus approval and
execution; a return adds four/four/two and no command. This arithmetic never applies to the ordinary branch.
Return compares exact human/target/key and clears confirmation before explicit review. Generic history need not
reveal private organization labels even when current advice is readable. No automatic execution or settlement runs.
