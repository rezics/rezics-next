# Create, transfer or open an automated account

[Auth pages](README.md) · [`automated-account-create-page`](src/automated-account-create-page.tsx) · [`operator-transfer`](src/operator-transfer.ts) · [`operator-session-opening-page`](src/operator-session-opening-page.tsx) · [`publisher-keys`](src/publisher-keys.tsx)

Keep the acting human, operator and automated account distinct. See the [native creation and opening contract](../../services/auth/automation.md) for the authorized identities.

## Reading an operator and a software account

Compare the software account's handle with the operator's handle. Two operators can share a display
name. Keep the role readable even when a long name and the full handle wrap. Keep each short ID with
its account. When the page supplies only IDs, use the same role labels and compare the IDs directly.
[Identity examples](src/stories/account/managed-accounts/identity-labels.stories.tsx)

[GitLab’s member view](https://gitlab.com/gitlab-org/gitlab/-/blob/8884b4787219b2db8bc57e9643020dd4d9e458ff/app/assets/javascripts/members/components/avatars/user_avatar.vue)
pairs a name with a separate username. Its
[bot badge](https://gitlab.com/gitlab-org/gitlab/-/blob/14fc5aaba197cb5bd1d67805633370e7bf4b162a/app/assets/javascripts/members/utils.js#L28)
depends on an explicit bot flag. [GitHub organization names](https://docs.github.com/en/organizations/managing-organization-settings/renaming-an-organization)
can be reused after a rename. REZICS keeps the handle as a recognition cue alongside the account
reference. Use the supplied role for the icon and label. Never infer a bot or its operator from a name.

## Publishing keys

An operator can open **Publishing keys** on the automated account creation receipt or the reviewed
session-opening page before switching accounts. The dialog rechecks the human management session and
current operator relationship. It accepts the public output of the [publisher key generator](../../packages/client/README.md#automated-publisher-setup)
or an exact key ID for removal. Review the Actor, operator and key ID before approval. Retain an
uncertain attempt in memory with its original key and phase, and discard it on departure.
The private signing key stays with the deployment. Posting authority belongs to Web Settings.

## Automated account creation

Show the proposed automated account handle first, then the operator who will be publicly responsible
and the signed-in account when different. Keep the new account's label consistent across Web, Auth
home, approval and the receipt. Explain before confirmation that creation adds no sign-in or publishing key
and grants none of the operator's permissions. See [choosing a personal or organization operator](../../docs/research/product-visits/accountdecision.md)
for the Chinese navigation, refusal and recovery examples.

`/automated/new` keeps the existing native operator selection, normalized handle review, confirmation, management-profile sign-in and exact retry flow. The current signed-in account is an explicit operator choice. From organization management, Web can supply a single public `#operator=<uuid>` fragment. Auth treats this as a suggestion and reads the operator name and handle only through current native advice for the exact target. A stored attempt always takes priority. Choosing a listed operator clears typed input and selecting a different account by exact ID clears the listed choice. Auth verifies the selected operator again on review. Entry never selects or approves a command automatically and performs no directory scan. Each explicit retry and persisted return rechecks the initiating human and rereads current page advice before showing work. Read Retry and restoration never approve or submit a command. Signed-out and unavailable states keep read Retry and fixed Security and Account exits.

**Change details** returns an unsent review to the selected operator or the open manual ID field.
Keep the original spelling in the mounted form. A restored review can recover only the stored
normalized values. Clear confirmation and discard only the exact matching unsent review. A different
or unreadable saved request, a submission marker, an approval reference or an unresolved outcome
prevents correction. Dismissing history cannot make a request editable. The local return makes no
network request. Each valid new review repeats the selected-operator read and up to three session
reads before fresh confirmation. [Compare a change of operator with a lost reply](../../docs/research/product-visits/changereview.md).

## Bound operator advice and command storage

The advice page uses UUID IDs (36 ASCII characters), nullable native handles (up to 64 ASCII characters) and nullable display names (up to 4,096 UTF-16 code units). The native handle source permits 1–64 ASCII characters matching `^[a-z0-9][a-z0-9_-]{0,63}$`, including historical punctuation endings; the page's fixed creation rules remain 3–64 characters ending alphanumeric. The Auth projector returns unavailable for over-bound native labels and never truncates. `AUTOMATED_CREATION_PAGE_MAX_RESPONSE_BYTES` is 24,969 UTF-8 bytes: the maximum, over authentication-needed/authenticate, select-operator/select-operator, review/confirm and refused/none, of each closed ASCII JSON skeleton plus 36 ASCII viewer-ID bytes, and for review another 36 ASCII operator-ID bytes, 64 ASCII handle bytes, and six bytes per display-name UTF-16 unit (4,096 maximum). The skeleton includes every key, quote, punctuation mark and fixed rule string. Six bytes per name unit covers JSON escaping and UTF-8, including lone surrogates; nullable values and null operators are no larger than the included maxima.

Browser UUID selection accepts a case-insensitive 8-4-4-4-12 hexadecimal shape. Kernel routing requires lowercase UUID-v7/v8 plus the RFC variant nibble, so some browser-admitted selections may still be refused natively. Native selected labels are bounded from the Access account row contract; `display_name` is an unconstrained database `text` field, so old rows above 4,096 code units remain stored and cause unavailable advice.

The local attempt reader measures raw `sessionStorage` text in UTF-16 code units and rejects a value above `AUTOMATED_ATTEMPT_MAX_SERIALIZED_UTF16` (51,168 code units) before `JSON.parse`, without reserializing or copying the excess value. The finite ceiling is the maximum over all four optional reference/submitted marker combinations of the closed JSON skeleton length plus `36 accountId + 2×36 operator IDs + 2×64 ASCII handles + 6×(2×128 operation-key units + 4,096 display-name units + optional 4,096 reference units)`. UUIDs and normalized/native handles are restricted to ASCII by their existing contracts; keys, names and references receive six output units per input UTF-16 unit for worst-case JSON escaping, including lone surrogates. The skeleton includes JSON syntax, quotes, fixed kind and empty registration ID. This preserves worst-case escaping, repeated command keys, and the retained approval reference. Save applies the same parser and ceiling after merging prior reference and monotone submitted state. Invalid, unreadable or unrelated stored data stays untouched and cannot become absence or allocate a fresh key; failed storage writes remain unavailable.

Mounted history contains only generic classifications: the first unresolved possibly-sent creation and the latest review interruption or native acknowledgement, at most two records. It has no account binding, identity, operator, handle, key, reference, credentials, payload or timestamp, and adds no persistence. Current matching advice, missing details and later refusal or acknowledgement never erase an earlier unknown. A native `complete` result records its generic acknowledgement before the independent final caller check; if that check fails, private result details are cleared while the acknowledgement remains. Dismissal clears displayed history only. An ordinary new document makes no historical claim without a submitted continuation.

Pagehide, explicit Leave and authority loss invalidate the current lifetime before a synchronous React commit clears the private account, selected operator, page advice, draft, attempt descriptor, result and credentials from the mounted view. The exact saved native continuation remains under the producer's existing rules; only an exact unsent review may be discarded. A cached page shows generic history and fixed Security and Account exits. Stay retains a current unsent review and restores focus to its prior control.

Whole-call bounds use the installed Auth session and page reads. A successful entry, persisted return or visible Retry uses at most four `GET /session` reads and one bounded `POST /account-management/automated/operator` read (five requests total): the route session, the loader's preflight and postflight sessions, and the route's final caller check. Selecting an operator adds at most three sessions and one selected-operator page read. An explicit submit adds at most four sessions, one `/account-operations/approve` and one `/account-operations/execute`. A fresh creation without corrections or step-up is therefore at most eleven sessions, two page reads and two command requests (fifteen Auth requests total). Existing sign-in adds its native `/signin` and six session reads, plus the selected-operator page read; no new preparation or retry behavior is introduced. Each ordinary window-focus validation adds at most one session read. History display, dismissal and retirement add zero requests; there is no polling, list scan, refill or background command.

## Recognize a creation receipt

Automated command receiving consumes only exact producer DTOs. Approval is exactly `{ reference, expiresAt }`: the Access seal and the existing execute input cap the opaque reference at 4,096 characters; `Date.toISOString()` supplies a canonical 24-character expiry, which must still be in the future before execute. Execution acknowledges only an exact `{ accountId }` UUID, bound locally to the current immutable account, operator, handle and key. The approval response ceiling is `UTF8(JSON({ reference: '', expiresAt: '' })) + 6 × 4,096 + 24`, maximized with the closed known-error bodies. Execution uses `UTF8(JSON({ accountId: '' })) + 36`, maximized with the same known errors and `{ error: 'account_operation_unresolved' }`. The execute request reader admits `UTF8(JSON({ operation: { kind: 'automated', registrationId: '', operationKey: '', operatorAccountId: '', handle: '' }, operationKey: '', accountId: '', reference: '' })) + 6 × (4,096 + 2 × 128) + 2 × 36 + 64` bytes, covering the maximum opaque reference, two key copies, UUIDs and normalized handle. Compact skeletons include keys and punctuation; six bytes per reference unit covers worst-case JSON escaping. Responses are byte-counted before fatal UTF-8 decoding and JSON parsing, regardless of `Content-Length`.

Each approval and execution POST has its own five-second lifetime across fetch headers and the bounded body. It keeps same-origin credentials, no-store, redirect refusal and the original request body; the two existing caller-session reads keep their separate five-second budgets. The request sequence and ceiling remain unchanged: one caller check, one `/session`, approval, one `/session`, execute, then the final caller check (four session reads and two commands including the route checks). No deadline restarts after headers, and one command does not consume another command or session-read budget. Exact `401 step_up_required/not_applied` returns to deliberate reauthentication; exact supported approval `403 platform_closed/not_applied` or non-503 `account_operation_denied/not_applied` is a refusal only when there was no earlier uncertain send. A 503, malformed status/body pair, unknown field, oversized or undecodable body, timeout, cancellation or lost reply stays unknown. A newer refusal never erases earlier unknown history.

Only a valid execute acknowledgement adds generic acknowledged history, before the independent final caller check. An admitted acknowledgement survives later session/readback failure as generic history, while created-account details remain visible only while the same current route still owns the original request. Invalid native output and exceptions after workflow dispatch use the unresolved response without `not_applied`; they cannot manufacture a refusal after a possible commit. Retry always obtains current approval for the exact retained request and never reuses, renews or resubmits automatically.

Each operator-page loader call has one five-second `privateAuthRead` lifetime across its installed management-session preflight, bounded page fetch/body and current-session comparison. Its effective signal reaches both session reads and the response stream; an abort-ignoring body cannot publish advice after cancellation or timeout. The loader retains the same two session reads and one POST, exact account/client/ordered-scope/epoch/auth-time/amr comparison, same-origin credentials, no-store and redirect rejection. Success and error bodies use the finite page allowance.

## Return to Security

Deletion, creation, rename and operator-transfer pages provide a fixed local return to `/security`, including their
loading and refusal states. Query parameters and response text cannot replace that return target. Leaving performs
no cancellation, approval or operation-key cleanup; a submitted or uncertain operation still needs its original
review/reconciliation flow. Completed deletion offers no session-dependent action. Auth bounds the page grid, nested
form/card items and wrapping actions at phone widths without clipping details or focus. Rename confirmation appears
only for a valid normalized change or an exact submitted retry. Show forwarding terms only when the reviewed
account has a former handle to forward. Password guidance is shown before the Security password field.

Automated creation asks Stay/Leave for meaningful input or unresolved review; Leave discards only unsent review, while a tab-local submitted marker preserves the original command for recovery. Caller replacement or permission loss revokes review without prompting.

## Operator transfer

The two roles have independent entry forms. Keep the walkthrough after both forms. Put imported provenance
before the three account IDs and show the relationship version that participants confirm. Keep local-file,
approval, responsibility and unknown-outcome warnings beside their corresponding actions. Replacing a file
clears the local selection and confirmation, even if the replacement fails. It never replaces a saved command.
Request fields accept original UTF-8 JSON. Acceptance fields take the original UTF-8 plain-text reference.
When the acceptance is locked, show the read-only reference without upload or paste instructions.
After an acceptance import, check source authority before focusing the unchecked confirmation. Show current
observations separately from the operator at request time and any unresolved earlier outcome.
A conflict hides the saved request and response. Offer a check of the same request beside the
explanation for that participant. Only an open import form can suggest asking for an updated file.
Matching advice replaces the conflict and restores review with confirmation unchecked. When an
acceptance is already saved, keep it read-only and skip the instructions to send the request again.
A missing submission reply has one unresolved status and a read-only review action. Keep the earlier event
independently dismissible. Only offer another execution after the current relationship matches and the same
step can be confirmed again. Destination acceptance leads to returning the file to the sender for submission.

Imported data follows the [Accounts operator contract](../../docs/capabilities/accounts/management.md#operators-and-automated-accounts).
Destination advice cannot establish source approval or execution.

## Keep the original transfer request

The stored attempt envelope is bounded to 54,109 UTF-16 units: nested request 4,096; quoted accountId
770 (128 units); acceptance and reference together 49,156 (4,096 units each at six escaped units per input unit);
outer syntax 87. The separate handoff request limit remains 4,096 units.

Failed reads offer deliberate exact Retry. A failed session read preserves the saved attempt; only its initiating
account may recover it, after fresh confirmation. Signed-out or changed accounts cannot act. Relation Retry repeats
the selected read; submit-failure Retry retains the original tuple, key, references and command stage for separate
explicit reconciliation. A current relation cannot attribute that relation to an earlier operation. Native retries
keep their original deadlines, relation lock and current-authorized confirmation.

Retirement invalidates operation, read and file generations before synchronously removing private identity,
credentials, handoff, references, relation and advice from the DOM. Generic mounted history keeps the first unresolved
source execution and latest review/outcome (at most two classifications), without identifiers, timestamps or account
binding. Acknowledgement survives matching, failed or conflicting readback, missing/invalid/replaced storage and
cached return. Destination acceptance is separate from source execution. Later acknowledgement, refusal or current
advice cannot settle an earlier unknown. Dismissal clears presentation only; exact descriptors and submitted markers
retain their installed ownership. Ordinary documents without saved evidence make no historical claim.

Retired Retry creates a fresh read lifetime with current management session/readiness and the exact saved
descriptor. Missing, invalid or replaced continuation cannot reconstruct credentials or enable a replacement command.
Matching same-account advice still requires separate human confirmation of the exact next command.

Whole-call costs: recovery reads one session binding and one selected review (two Auth requests), with zero commands.
Source uncertainty/acknowledgement recovery reads the relation; destination recovery reads destination advice only.
Entry costs one session plus readiness with a supplied initial session, otherwise two sessions plus readiness.
Restoring approval-stage work adds one session plus selected review. Cached return and retired Retry cost at most
five requests: three sessions, readiness and selected review. Active read Retry costs two requests. Source preparation
uses one session/selected-source pair and allocates one local key; destination import uses one session/selected-
destination pair. Retry after unavailable source preparation reads that relation without allocating a key; new review
requires deliberate preparation. Each native review retains its ten-second deadline and at most two bounded selected
snapshots, including source consistency or destination preparation. No list scan, refill, polling, per-row authority,
file replay, approval or execution is added to return/Retry.

## Check the destination and submit the transfer

Selected read-only POST uses `privateAuthRead`/`readJsonBounded` and the public `@rezics/auth-contract`
operator-page bounds. Shared fields are UUID36 and canonical nonnegative PostgreSQL bigint decimal19, from Kernel's
closed relation projection; opening owns its separate endpoint allowance. Source costs its empty-field JSON skeleton
plus `3 × 36 + 19`; destination adds 36. Fixed viewer/continuation, stages, actions, quotes and punctuation are counted.
IDs/versions are unescaped ASCII; no arbitrary text or catalogue C enlarges the projection. The error allowance is the
larger refused/refused or ready/unavailable skeleton. Actual bytes are limited before fatal UTF-8 decoding and parsing;
Content-Length cannot raise the limit. One five-second lifetime covers headers/body even when abort is ignored.
Invalid/excess advice becomes unavailable, preserving original handoff, command stage and unknown history for exact
Retry. This adds zero native calls and cannot approve, accept or acknowledge execution.

Transfer approval and execution use installed `readJsonBounded` with public account-operation bounds,
counting raw bytes before fatal UTF-8 and JSON parsing. Approval allows its empty JSON skeleton plus `6 × 4096 + 27`
bytes for opaque reference escaping and native ISO expiry; only an unexpired exact `{ reference, expiresAt }` advances
its original attempt. Exact execution is `{ accountId }` for the original UUID36 subject (skeleton plus 36 bytes).
Expired/pending/extra-field/wrong-subject results never acknowledge execution. Error bytes are the maximum fixed
native denial/step-up/platform-closed and uncertain envelopes. Only `account_operation_denied` with
400/401/403/409/413/415/503, `step_up_required` with 401, or `platform_closed` with 403, each with exactly
`effect_status: "not_applied"`, classify known refusal. Malformed 200/4xx, decoding failure, overflow and stalled/
missing replies remain uncertain. A later refusal cannot settle a prior unknown source send.

Each existing command has an independent five-second headers-and-body lifetime, including abort-ignoring fetch/body;
the route signal also reaches existing session, advice and readback reads without combining their budgets. Generation,
exact command and storage replacement are checked before dispatch, phase saves and later stages. Retirement before
dispatch sends nothing; retirement after dispatch cannot cancel native completion. Old completion cannot overwrite
replacement storage, read back after retirement or reveal former operands. Valid original acknowledgement survives
failed persistence/readback and account loss in generic mounted history. Relation observation alone cannot acknowledge
the send; strict newer version and different reservation remain required for matching readback.

Whole-call command costs are unchanged: fresh source submit uses five session reads, selected advice, approval,
execution and selected readback (nine Auth requests); destination submit uses three session reads, selected advice
and approval (five). Exact source execution retry uses three sessions, execution and selected readback (five).
No automatic command, renewal, queue or history format is added. Reauthentication consumes sign-in's admitted fixed-
profile receiver and retains its existing confirmation and session comparisons.

Stay/Leave protects meaningful input and unresolved review. Only a review created here and never submitted is
discarded; restored attempts are retained because approval may already have reached native. Caller replacement and
permission loss retire authority without prompting away an unresolved send.

## Operated session opening

The Web managed account detail may select an automated actor and its matching visible operator on
`/automated/open` with the exact `#subject=<uuid>&operator=<uuid>` fragment. These public IDs are visible
in browser history. Never include the acting human as a separate field, labels, relation evidence, approval,
operation key or return address. Auth treats both IDs as unverified input. Direct visits and malformed
selections offer the configured managed directory and manual entry. A retained continuation takes priority
over a link. Explicit review checks the current human, requires the opening profile and observes the relation
before confirmation. Only the requested operator is shown before that check. Show the signed-in person
once when their ID also identifies the operator. Keep the target distinct, and show the confirmed operator kind
when it is a different account. Use exact, inspectable and copyable references without sourcing profile labels.
Explicit Leave discards only a matching unsent continuation.

Router departure protects nonblank input, prepared review and unresolved opening with Stay/Leave and reload/close warnings; Stay preserves the exact in-memory review and focus, Leave retires callbacks while retaining submitted readback, and fresh-human authentication or invalidated caller authority bypasses the guard.

Read recovery keeps the selected human, subject, operator and original opening key; cached-document return discards private review state and restores only reads from the existing pending descriptor. Submitted openings retain their command for native session readback, and departure retires browser continuations before their next stage.

Cached-document retirement synchronously removes the keyed review before the browser can save it. The bounded generic history stays in mounted memory outside that review; it contains no identity, operation key, labels, scopes, proof, timestamp or payload. Dismissing the summary clears its presentation only. A later acknowledgement or refusal does not settle an earlier unknown opening.

An unconfirmed switch shows the requested account and prioritizes checking the active session. Keep the
live result out of the earlier history until retirement or an intentional restart. Returned history follows the
current decision in a disclosure. Submitted return and explicit Retry call only `GET /session`. A matching automated session is displayed in a separate current-state region and is labelled as an observation; it does not prove which request created that session. Unknown issuance is never replayed. A new opening uses a fresh human step-up, current metadata, and a new explicit confirmation.

On a confirmed switch or a matching session check, show the active software account's full copyable ID.
The current proof supplies that ID, the operator sign-in method and the exact permissions to display.
Do not reuse earlier human or operator details. Explain that the software account keeps its own authority.
Describe `account:manage` as requesting management actions, without promising any specific operation.
Keep unfamiliar permission codes visible with one explanation. An empty list stays empty even if the
opening requested management access.

## Check an opened session

Opening readback consumes the admitted `trustedSecurityResponseConfiguration` and
`readSecurityIssuerResponse` seam, the same server-only `AUTH_SECURITY_SCOPE_CONFIGURATION` provenance as human
account and selected inventory reads. Before parsing it uses `readJsonBounded` with
`securityResponseByteBudgets(C).session`, then requires the closed operated proof, selected subject, opening client,
one operator AMR, safe nonnegative epoch/time and no future time. Identifier/scope maxima are 1,024/128 UTF-16 units
and C entries; there is no scope-membership requirement. C is the native mounted action/protocol union documented
under [private review reads](page-lifetime.md#private-review-reads). Missing, malformed or overflowing configuration makes no GET.
A matching current observation and every refused observation leave earlier unknown issuance unresolved.

## Approve and issue a session

Opening approval uses `authPostBounded` with the closed native approval envelope
`ACCOUNT_OPERATION_APPROVAL_MAX_RESPONSE_BYTES = JSON.stringify({ reference: '', expiresAt: '' }).length + 4096 + 27`.
It admits only the exact ASCII base64url reference and canonical ISO expiry before marking submitted. Malformed,
excess or expired approval output sends no issuance request.

Issuance remains one native `POST /operator-sessions/open`, received through the Auth server function so the bound
uses trusted `AUTH_SECURITY_SCOPE_CONFIGURATION` value C and the exact opening profile. The JSON limit is
`max(securityResponseByteBudgets(min(C, managementOperationProfile('opening').scope.length)).session,
ACCOUNT_OPERATION_MAX_ERROR_BYTES)`. It includes punctuation, escaping, opaque native proof IDs (1,024 UTF-16 units),
profile-limited receipt scopes (128 units each), safe numeric fields and the closed operator `amr`. The proof must
match the original subject, exact client and requested scope profile. The displayed scopes remain the native
receipt-bound values. Native `Set-Cookie` values, including cleanup values, are forwarded before body projection and
unchanged. Only `step_up_required/401/not_applied` and `account_operation_denied` with
`400/401/403/409/413/415` plus `not_applied` are refusals; `503/unknown`, a status alone,
malformed/excess output or a mismatched proof stays unknown. Each command POST has one five-second lifetime through
headers and body. A late reply after departure is discarded without restoring the private review; issuance is never
replayed. The `/session` reader above remains a distinct observation consumer and does not settle command outcome.

Opening metadata uses `OPERATOR_OPENING_PAGE_MAX_RESPONSE_BYTES` from the public browser-safe
`operator-page-response-bounds` module before UTF-8 decoding or JSON parsing. Its own C-independent closed envelope
counts the opaque native viewer ID as S(1024), three routed UUID36 IDs, canonical PostgreSQL nonnegative bigint19,
fixed actor/operator kinds, undisclosed profile, opening action and every terminal stage. It does not reuse transfer's
budget or require a UUID human proof. The producer projects selected IDs from the admitted request and bounds
native viewer/relation fields before serialization. Invalid historical projection, streamed overflow, malformed or
retired metadata is unavailable; exact Retry retains its original selection/key and sends no approval or issuance.

Each explicit opening metadata or session-readback attempt has one five-second private browser-read lifetime through body and BFF completion. Route retirement aborts active reads on pagehide, departure, page replacement and unmount; a deliberate retry receives a fresh lifetime. A timed-out metadata read is unavailable and a timed-out readback remains unknown. The native opening-page service keeps its separate ten-second deadline. Each deliberate readback costs one native GET and zero metadata/mutation calls; no discovery or automatic retry is added.

Keep public identity labels explicitly undisclosed under the opening profile; recovery links to `https://rezics.com/{locale}/accounts` and a confirmed operated session can continue to `https://rezics.com/{locale}/`.

Opening advice uses a dedicated native management observation; the exact manage-only client keeps identity labels undisclosed instead of acquiring read scope. The read remains advice, never an opening approval.

The Auth host installs `POST /account-management/operators/opening-page` from the native account bindings. Its closed current response identifies the acting human, installed actor target, installed operator kind, reservation/version and supported `opening` action. Missing authority returns refused; missing infrastructure returns unavailable. A single ten-second deadline covers one authentication, two bounded native transfer-state reads and one full-key operator-kind read. The two relation observations must agree. The endpoint performs no command, approval or credential staging; the page consumes one observation and preserves its exact tuple for explicit opening review. Public labels remain undisclosed under the manage-only profile; submission still needs the existing fresh-human approval and opening command.
