# Enroll a private Auth Kind consent

[Kernel Work](../README.md)

[Consent transport](../kind-consent-transport.ts) binds the owner origin, request identity, deadline and cost. This participant covers the private Auth leg only.

## Private Auth Kind enrollment participant

The default `WorkContext` exposes the additive synchronous
`getKindConsentParticipant(deadline)` getter. It reads the existing
`KERNEL_AUTH_CONSENT_URL`, `CF_ACCESS_CLIENT_ID` and
`CF_ACCESS_CLIENT_SECRET` group. An absent group returns `undefined`; a partial
or invalid group fails closed through the existing config validation. The URL
continues to name `POST /internal/v1/consents:read`; enrollment derives the fixed
`POST /internal/v1/kind-consents:enroll` path on that exact origin. No caller URL,
Auth runtime, Pool or signing key enters Kernel.

The returned Auth-contract participant closes over the same absolute deadline.
Kernel sends the unchanged `{ input, deadline }` JSON and adds the enrollment-only
`X-Rezics-Kind-Deadline` header whose value is exactly `String(deadline)`. That
header carries only the caller's resource deadline; it is not identity or
admission authority. Auth requires its canonical positive integer form and exact
equality with the JSON number before native dispatch. Auth reads it before JWT
verification or body I/O, then uses one cutoff, `min(originalDeadline,
arrival+3000ms)`, through JWKS, body, pool checkout, transaction, rollback and
response. No stage renews a window. Owned JWKS fetch/body streams and the
transaction are cancelled at that cutoff; a raced promise alone is not used.

The shared declaration is derived from the literal native query trace. Source is
candidateKeys=1, nativeRows=2, identityMetadataRows=0, emptySeeks=3,
nativePoints=4, witnessKeys=3 and statements=11. Access is keys=1, rows=2,
emptySeeks=3, points=4 and witnesses=3. A new insert is 10 SQL statements;
duplicate enrollment is 9; a closed-frontier refusal is 7; a current-client
refusal is 8. The full 11-statement ceiling includes attempted COMMIT and
ROLLBACK after a late failure. It counts BEGIN, the one combined timeout
configuration statement, each of the three frontier/client/consent locks,
no-open-transition, current client/consent metadata, existing consumer lookup,
INSERT and transaction completion. Pool wait has no SQL. Dispatched failures or
uncertain commit effects have no reusable actual receipt and retain the full
reservation.

Let `I = 128 + UTF8(accountId, clientId, route, ownerAccountId, collectionId,
preparationId, originId, requestedScopes)`. For one admitted input, the native
byte ceiling is `I + max(2*JSON([])+JSON([currentRow])+JSON([insertRow]),
3*JSON([])+JSON([currentRow]),
JSON([])+JSON([currentRow])+JSON([existingRow]),
2*JSON([])+JSON([currentRefusalRow]), JSON([{ "?column?": 1 }]))`. Every
nonempty query result is the JSON array actually measured by
`JSON.stringify(rows)`; each empty query result is `JSON([])`. The current row
maximum uses `first_party=false`, `ready=true`, `reducing=false`, three maximum
stored scope arrays and the 19-digit signed-BIGINT revision ceiling. A current
refusal uses `first_party=false`, `ready=false`, `reducing=false`. The existing
consumer row maximum uses `active=false`, both requested and effective scope
arrays and a 36-byte UUID text reference. The left-joined consent arrays and
revision may be null; those shorter forms are included by the array and
19-digit maxima. Each stored array admits at most 512 scopes of 128 ASCII
bytes (67,073 JSON bytes). A 1,024-byte visible identifier
can be 1,024 backslashes, which serializes as 2,050 JSON string bytes. Complete
metadata-result path maxima are 203,482 bytes for a new insert, 203,427 for a
suppressed insert, 352,144 for a duplicate/inactive/refused consumer, 203,426
for a current refusal and 16 for a closed frontier. The native result maximum
is 352,144 bytes before adding `I`; at maximum admitted identifier and scope
lengths, `I` is 72,832 bytes. This max selects mutually exclusive paths without
adding their rows together. A successful new insert has two empty results; a
suppressed `INSERT RETURNING` has three and returns an unavailable result from
the committed transaction.

Auth's verified actual adds the exact Access JWT bytes, JWKS request bytes, JWKS
response body bytes and Auth-side HTTP control bytes (incoming URL/method/headers
except the separately counted JWT, JWKS response headers and Auth response
headers). Their ceilings are 16,384, 4,096, 65,536 and 8,192 bytes. Kernel's
one-use `enroll.actual(input, result)` adds the measured JSON request/response
bodies, bounded at 90,000 and 80,000 bytes, and its measured private URL/method/
explicit-header control, bounded at 8,192 bytes. Thus both byte axes reserve
`I + maxNativeReturnedMetadata + 16,384 + 4,096 + 65,536 + 8,192 + 90,000 +
80,000 + 8,192` (native plus 272,400 transport/verifier bytes). It validates
the Auth receipt against every native and verifier axis and consumes that
invocation once. Missing, malformed, late, dispatched-failure and repeated-call
receipts leave the full existing reservation spent; a retry needs another paid
reservation. No child refund, local ledger or guessed parent allowance is added.
Any consumer parent that lacks this complete declaration remains unavailable.

This composes only the private Auth enrollment leg. Source invalidation and
verification, Library adoption and restore fences, and native consent-erasure
receiving remain with their original owners; an enrollment reference does not
establish currentness or authorize those operations.
