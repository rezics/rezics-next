# Request verification and representation

[Settings](README.md)

From [account safety](account-safety.md), submit a request with the intended
Subject, revisit it and withdraw it. Watch for an acknowledged receipt followed by
a failed current read. Recovery must preserve what the applicant actually submitted.

## Apply for verification

Applicant verification requests use the same ten-second account budget, including headers and bodies, with
caller cancellation. A verified receipt, lost response or conflict completes one current status check for the
same live applicant. A wait instruction, denial or failed read leaves recovery deliberate. An unknown
request can regain native retry advice but stays unresolved. An exact withdrawn request can retire the
withdrawal without another command. The private status read carries the native
`{ verificationRequest, viewerActions }` envelope; Request and Withdraw follow returned admission plus local
CSRF and lifetime, never browser-inferred state. A readable status may admit no command. Unavailable or
malformed advice is never no request and never unlocks Request. Review and command readback never await
optional subject titles: a separate cancellable title read enhances the existing generic label and cannot
empty an admitted request. Subject suggestions require a fresh caller-bound eligibility release; unavailable
reads remain retryable failures, never empty or definitive ineligibility. Withdrawal confirmation binds the
current request identity, state and advice; a newer request or pending-to-approving transition needs a fresh
decision. Uncertain commands retain their exact original input and key, and cancellation grants no replay or
completion authority. Reviewer transport remains separate.

A validated command receipt remains historical acknowledgement through failed current reads; the next
readable snapshot at the ordering floor retires the attempt regardless of current request identity. Without
a receipt, matching request payload does not prove success, and withdrawal recovery still requires the exact
request identity and native advice. Receipts offer only current-status recovery and never show
original-command retry guidance. Uncertain 503 without a receipt still offers original retry; that is not a
contradiction of the lifetime contract.

Viewer preparation, client construction and native transport or body failures for current-status, request
and withdraw return the same private success/failure envelope as subject search, with native wait metadata
when the response supplied it. A timeout or matching current fields still does not prove native cancellation
or commitment.

The [verification port](ports/verification.ts) supplies status, request,
withdrawal, eligibility, title and suggestion operations. The
[application](application/verification.ts) owns recovery and term selection.
The [native reader and commands](verification-core.ts) validate the response
against the [contract](contract/verification.ts). The [adapter](adapters/verification.ts)
supplies the exact status read to Staff. Only Settings provides the Content fault reader. Applicant
and reviewer views share [evidence presentation](verification-evidence.tsx).
The [React adapter](adapters/verification-view.tsx) binds the chooser to the card’s
search operation. Use the supplied `SettingsAmbient` clock, identity and timer
for recovery. A suggestion retry belongs to this Settings visit.

Search by name or paste a Subject ID or site link. Use the identifier beside each name to
distinguish people and organizations with the same label. Only the exact Person and Organization
types can pass [Semantic verification](../../../../services/kernel/src/semantic/docs/agents.md).
An inherited type alone cannot satisfy the account agent's matching-kind requirement.

Use a subject name only when the returned ID matches the request. Without a readable name,
show the short ID from the application beside its catalogue link. Refreshing the application
checks the private decision. An approved applicant can
[check the current public identity](../account-verification/README.md) in a separate visit.
Approval alone does not establish a current public link.

### Cost: session preparation

- Touches: one current website session credential read through `prepareSession`, including headers and body, under the existing ten-second managed deadline and the caller's cancellation.
- Bound: constant work on the current session identity. Settings does not list Auth sessions, passkeys or consent pages.
- Growth check: Auth `test/growth-sessions.test.ts` measures native session inventory, not this website credential lookup. Examined-row evidence for the website session read as unrelated Auth sessions grow is unavailable here.

### Cost: exact-account verification status and advice

- Touches: one `GET /v1/accounts/{accountId}/verification` for the signed-in account. Nested Accounts work is the latest-request point read plus closed `viewerActions` for `account.request_verification` and `account.withdraw_verification`. Empty advice is a complete negative. Missing authority still returns the latest request.
- Bound: one exact account; independent of other accounts' request history. One current snapshot; a later read replaces it. Ten-second deadline, independent of command and title reads.
- Growth check: Accounts `test/access/growth-agent-verification.test.ts` names request insert (`agent verification request stays bounded as decided requests grow`) and the pending review page, not this latest GET. Examined-row evidence for the consumer status read as unrelated request history grows is unavailable. Do not infer it from browser call counts.

### Cost: admitted Subject suggestion

- Name lookup applies the two allowed types in `GET /v1/subjects:suggest` before the eight-result limit. Send at most 64 complete code points from the 100-code-unit field. A nonempty page requires one active digest and matching release read. Empty suggestions describe this prefix only.
- A pasted link is parsed locally. Its ID uses the same authenticated client for the active release, Search admission and one exact Subject read. Refuse redirects, changed identity and types outside the predicate. A newer term cancels the previous lookup. Keep one active request and up to eight results without a shared session cache.
- Growth check: Search Suggest (`test/search/service.test.ts` “typeahead suggests only subjects that pass the final check”; `test/search/disclosure.test.ts` “partitions are read once each with bounded concurrency”; `test/semantic/growth-search-source.test.ts` Source snapshot bounds). Eligibility uses Semantic `test/semantic/growth-definitions.test.ts` “Active definition lookup stays within its bound as D grows” and “Definition read stays within its bound as D grows”. Settings adds no Settings-owned native growth suite.

### Cost: request and withdraw commands

- Touches: one `POST /v1/accounts/{accountId}:requestVerification` or `:withdrawVerification` with the frozen original body, credential and JSON-string idempotency key. Nested Accounts work is the anchored account read, unique pending probe and insert on request, or the exact pending-request decision on withdraw.
- Bound: one unresolved original; later draft edits and later advice cannot rewrite it. Ten-second deadline, independent of status and suggestion reads. Cancellation does not prove completion.
- Growth check: request insert as above; withdraw is `Agent verification decisions stay within their bound as decided requests and pointer history grow` in the same Accounts suite. Review, revoke and release commands are not this consumer.

### Cost: current-read and title enhancement

- Touches: the same exact-account status GET after an acknowledged command, lost response or conflict. Optional `GET /v1/subjects/{id}` for labels is a separate cancellable read and cannot empty an admitted request.
- Bound: one current snapshot; a validated receipt remains acknowledged through a failed readback. Matching current payload without a receipt does not manufacture one. Ten-second deadline, independent of the original command wait.
- Growth check: status GET evidence is unavailable as named above. Title enhancement uses Semantic `test/semantic/growth-subjects.test.ts` “Anchored subject read stays within its bound as N grows”. Browser call counts are not examined-row evidence.

### Cost: verification consumer recovery

- Touches: one controller keeps one active read, one accepted snapshot, one optional title, at most eight suggestions and one unresolved original. Viewer, account or CSRF replacement aborts the lifetime, drops the query and ignores late callbacks.
- Bound: retained original bytes are the captured subject, statement, ≤5 links, key and request identity. Sequential visits 1, 10 and 100 replace that window; they do not accumulate prior pages, searches or commands. Unrelated account or request history is not read.
- Growth check: focused Settings suites pin call counts, retained snapshots and released callbacks. Native SQL growth stays with Accounts, Search and Semantic.

Subject lookup carries a private success/failure envelope with a safe localized message and supported native
status details. A valid native Retry-After becomes a response-time deadline: edits retain only the current
term, and retry remains deliberate after expiry. Refusal, closed service and unavailable reads stay visible
failures; only a successful eligible suggestion can be selected.

Private verification status uses owner verification authority for request and withdraw advice; a missing
authority handle returns the latest request with empty viewerActions and never treats that read as no
request.

A transient failed status read neither grants nor proves denial of native admission; original-command retry
stays unavailable until a fresh readable snapshot supplies that exact operation.

Subject search maps native 403 `platform_closed` to closed, other native 4xx responses to refused, and
malformed, deadline, transport or server failures to unavailable; valid Retry-After gates only a deliberate
retry.

### Requesting representation

[Accounts](../account-verification/README.md) and Settings share one applicant. Settings
always targets the signed-in actor. Accounts can target a managed organization while retaining
the current viewer as the session owner. A viewer or target change retires the previous read
and draft. The request gate controls evidence submission. Local pen names and external
identities retain their own entry points when reviewed applications are unavailable.

Choose a catalogue person or organization, the relationship and a statement. Only the
account identity uses public self-verification. A personal account may request a private pen
name for a Person. A representative link also starts privately. Include the relationship
and audience in the frozen request and receipt comparison. Withdrawal sends the original
request ID even on retry. Add supporting links on demand. Keep the
owner-bound chooser mounted after submission. Once the current application matches, show the
receipt and shared evidence disclosure. Keep later changes editable, and distinguish the original
command from those edits throughout recovery. Review the result in Accounts, where the public identity and independent links have separate reads.
