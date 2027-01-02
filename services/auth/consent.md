# Read current grants and fence consent changes

[Auth service](README.md) · [`current-consent`](src/current-consent.ts) · [`internal-consent`](src/internal-consent.ts) · [`kind-consent`](src/kind-consent.ts)

The [public consent flow](protocol.md#project-reviewed-consent) records a decision. Private consumers must still read the current effective grant and follow the applicable invalidation protocol.

## Native current consent: usage, security and cost

`@rezics/auth/current-consent` exports
`createCurrentConsentReader({ database }).readCurrentConsent({ actorAccountId, clientId })`.
It reads one exact Auth-owned consent, intersected with the current registered
client ceiling. Missing consent/client/ready coverage or an active client
reduction returns null. First-party standing consent requires the native issuer's
actual materialized row; this reader performs no materialization or refresh.
Access epochs and caller timestamps do not replace this current fact.

First-party consent materialization reuses an identical current consent under the native issuance barrier. It reads
one exact account/client consent and the indexed pending-transition range; only an absent or changed consent enters
the existing writer after release. It reuses an unfinished materialization for the same target, while a new operation
restores consent removed after a completed write; completed transition history is not searched. Pending transitions
still require that writer. Repeated live-proof signing during
a credential transaction therefore does not request an exclusive client lock against its own shared lock.

`@rezics/auth/internal-consent` exports `createInternalConsentHandler` with the
Auth pool, `issuer`, `jwksUrl`, `audience` and `allowedServiceTokenIds` supplied
by trusted server configuration. Its current-consent route is
`POST /internal/v1/consents:read` with exactly `{ actorAccountId, clientId }`.
Bind it on a separate private listener behind Cloudflare Tunnel, with no public
hostname, public Auth handler mount or diagnostic route. The JSDoc provides the
listener composition recipe; retain the pool in the existing Auth host.
The [private worker listener](production.md#private-worker-listener) also accepts
`POST /internal/v1/session-revocations:resume` when the host installs that
workflow. It resumes only the committed Access continuation. No generic
internal dispatch or operation creation is available.

Configure the existing kernel worker's service token in an Access Service Auth
policy. Verify `Cf-Access-Jwt-Assertion` against the configured Access JWKS,
issuer and sole application audience using RS256 and mandatory current expiry.
Cloudflare's [application token contract](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/application-token/)
defines service authentication by an empty subject and the Client ID in
`common_name`; the allowlist contains those Client IDs. Human subjects, provider
signing keys, cookies and bearer authorization cannot authorize this listener.
See also [JWT verification](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)
and [service token transport](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/).
Missing trust configuration fails startup. Runtime denial and unavailability are
sanitized, and every response is `private, no-store`. No credentials, emails,
other owners or history are selected or returned.

## Native Collection Kind consent closure

`@rezics/auth-contract` exports `KindConsentParticipant` and
`KindConsentInvalidationReceiver`; `@rezics/auth/kind-consent` exports
`createKindConsentParticipant`. These are trusted native composition ports.
`participant.enroll` binds the account, client, original requested scopes and
the exact Collection Kind route/owner/collection/preparation/origin locators.
It returns only an opaque Auth lookup reference and the intersection of stored
consent, current client coverage and any pending consent ceiling. First-party
client status does not imply consent. The reference is not a grant or an allow
verdict. The Source consumer must establish request provenance before calling
the participant and must keep its own adoption guard.

Auth consent and client writers close the durable enrollment frontier before
making their exact authority change visible. Auth releases its database checkout
before calling the native same-home receiver. Each transition advances at most
100 enrolled consumers per call; the receiver must commit an immutable fence and
then verify that exact current fence before Auth records the receipt. Lost or
ambiguous replies retry the same transition identity. A missing receiver or an
unverified result keeps the transition pending and prevents the Auth mutation.
Maintenance rotates pending transitions by last turn, including when a receiver is unavailable.
Each page seeks the earliest active enrollment through the fixed frontier in numeric order.
A verified receipt removes that entry from the active index. The recorded high water cannot
hide an older missing receipt. Only the locked empty-set check can mark a transition ready. Restored
Auth service and isolated restore-host admission fence the restored generation
before opening normal admission. Database guards also reject direct consent,
client, coverage and client-reduction authority writes that bypass an active or
unresolved Kind closure.

The [Kernel receiver](../kernel/src/library/collection-kind-consent.ts) implements invalidation and fence verification.
An assembled host must supply that receiver and serialize adoption against the Source’s local fence.
Auth enrollment alone cannot prove an automatic Collection Kind decision.

## Enroll Collection Kind requests on the private listener

The same private listener can also serve the installed Auth Kind enrollment
participant at `POST /internal/v1/kind-consents:enroll`. Set
`AuthHostOptions.privateConsent` to the trusted Access `issuer`, `jwksUrl`,
`audience` and `allowedServiceTokenIds`. After `host.start()`, serve
`host.privateConsentHandler` on its own Tunnel-only listener; it is not mounted
on `host.handler` and returns 503 before host start or after shutdown. Host
start/stop gates the handler and owns the existing Auth pool and the one
`service.internal.kindConsentParticipant` instance. The listener does not make
a second participant or pool. Kernel keeps the exact JSON `{ input, deadline }`
and adds only the enrollment-specific `X-Rezics-Kind-Deadline` header with the
same original integer deadline. The header is resource/deadline input, never
service identity or admission authority. Auth reads and strictly parses it
before JWT verification or body I/O, requires canonical positive-integer text
and exact equality with the JSON number, and then fixes one cutoff at
`min(originalDeadline, arrival+3000ms)`. That cutoff bounds verification, body,
native pool checkout, transaction, response and rollback; there are no renewed
per-stage windows. Owned JWKS/body streams and the native connection are aborted
or cancelled at the cutoff. A detached raced promise is not used.

Enrollment request bodies stay bounded at 90,000 bytes for the 80,000-byte
canonical input; response bodies are bounded at 80,000 bytes. The JWT is limited
to 16,384 bytes, JWKS request to 4,096 bytes and streamed JWKS response to
65,536 bytes. Auth control input (URL, method and headers other than the
separately charged JWT), JWKS response headers and the fixed Auth response
headers share an 8,192-byte ceiling. The separate `/consents:read` route keeps
its existing fixed verification/body behavior and 16,384-byte body ceiling.

## Account for native and verified enrollment work

The canonical native Source bound is candidateKeys=1, nativeRows=2,
identityMetadataRows=0, emptySeeks=3, nativePoints=4, witnessKeys=3 and
statements=11; Access is keys=1, rows=2, emptySeeks=3, points=4 and witnesses=3.
Literal successful new enrollment uses BEGIN + timeout configuration + three
locks + frontier + current client/consent + existing consumer + INSERT + COMMIT
(10 statements). Duplicate enrollment stops before INSERT (9); closed-frontier
refusal stops after the frontier query (7); current-client refusal is 8. The
ceiling's 11 includes attempted COMMIT and ROLLBACK after a failure. A pool wait
executes no SQL. A failure or uncertain commit has no reusable actual charge,
so the caller retains its full reservation. The producer traces each literal
statement, lock, returned row, empty seek and JSON-serialized metadata result;
the native actual is tied to the exact input/result and can be consumed once.

For admitted input, `I = 128 + UTF8(accountId, clientId, route, ownerAccountId,
collectionId, preparationId, originId, requestedScopes)`. The native byte
ceiling is `I + max(2*JSON([])+JSON([currentRow])+JSON([insertRow]),
3*JSON([])+JSON([currentRow]),
JSON([])+JSON([currentRow])+JSON([existingRow]),
2*JSON([])+JSON([currentRefusalRow]), JSON([{ "?column?": 1 }]))`. Every
nonempty query result is the JSON array actually measured by `JSON.stringify(rows)`;
each empty query result is `JSON([])`. The current row maximum uses
`first_party=false`, `ready=true`, `reducing=false`, three maximum stored scope
arrays and the 19-digit signed-BIGINT revision ceiling. A current refusal uses
`first_party=false`, `ready=false`, `reducing=false`. The existing row maximum
uses `active=false`, two maximum stored scope arrays and a 36-byte UUID text
reference. The left-joined consent arrays and revision may be null; those
shorter forms are included by the array and 19-digit maxima. Each scope array
is bounded at 512 scopes of 128 ASCII bytes
(67,073 JSON bytes). A 1,024-byte visible identifier can be 1,024 backslashes,
which serializes as 2,050 JSON string bytes. The complete metadata-result path
maxima are 203,482 bytes for a new insert, 203,427 for a suppressed insert,
352,144 for a duplicate/inactive/refused consumer, 203,426 for a current
refusal and 16 for a closed frontier. Thus the maximum native result is
352,144 bytes before adding `I`; at maximum admitted identifier and scope
lengths, `I` is 72,832 bytes. This `max` accounts for mutually exclusive paths
without summing their rows. A suppressed `INSERT RETURNING` row is the
three-empty-result new path and commits an unavailable result.

Auth's verified actual adds the measured JWT, JWKS request/response and Auth
control bytes to the traced native work. Kernel's actual adds the measured
90,000-byte-bounded request body, 80,000-byte-bounded response body and
8,192-byte-bounded URL/method/explicit headers. Both Source and Access byte
reservations therefore add at most 272,400 transport/verifier bytes to the
native input-plus-metadata ceiling. Auth returns `{ result, work }` only when
the one-use native actual and measured verification work fit that declaration;
Kernel validates every axis and consumes its invocation-bound actual once.
Absent, malformed, late, dispatched-failure and repeated receipts leave the
full same-frame reservation spent; a retry uses the same consumer identity and
a new caller reservation. No parent allowance, ledger or child refund is added;
a consumer parent without this complete declaration remains unavailable.
This private transport does not implement Source invalidation/verification,
same-home adoption fences, restore recovery or consent-erasure receiving.

The [cost table](cost-contract.md) derives the standalone exact current-consent reader and cites its
native growth series. The private listener adds one bounded HTTP request/response
per durable step; unauthorized requests execute zero SQL. No issuance, refresh,
mutation, delegation enumeration or consent cache participates.
