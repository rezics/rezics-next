# Authorize an installed REZICS client

[Auth service](README.md) · [`device-authorization`](src/device-authorization.ts) · [`device-grants`](src/device-grants.ts)

Use this contract for a client that shows a user code and polls for a token. [Device approval for account protection](sign-in.md#installation-and-approval) serves a separate purpose.

## Device authorization

The issuing device and approving browser use different channels. Keep the code review on the issuer origin.

## Choice of flow

REZICS Library, its headless command and a personal agent host use outbound requests only. These installed
clients have no registered redirect or inbound listener. Use [OAuth device authorization](https://www.rfc-editor.org/rfc/rfc8628.html#section-1)
for these flows. Keep authentication in the external browser and credentials out of the renderer. The client is
public and has no shared client secret. A future redirect-capable native flow should use the external browser,
authorization code and S256 PKCE under [OAuth for Native Apps](https://www.rfc-editor.org/rfc/rfc8252.html#section-6).

Recurring authorized desktop work warrants refresh credentials only on explicit named approval. Use rotation
and replay detection for this public client, with idle expiry and a fixed reapproval deadline. This follows
[OAuth Security Best Current Practice, section 4.14](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14).
The 30-day idle and 90-day absolute limits are product policy. The Library CLI uses a single short read. A settings command can request a named grant and revoke it on exit.

## Personal agents

When the native device admission port is present, [host startup](src/host.ts) uses trusted
`registerClient` with `create-or-match`, the reserved public client `rezics-personal-agent`,
**REZICS Personal Agent**, the first-party flag and the exact
[personal permission ceiling](../../packages/auth-contract/src/personal-agent.ts). No shared secret,
Developer Connect grant, Library registration or platform agent assignment is required. A current,
active human account with its own interactive browser session may approve. Native account state,
authentication epoch, browser installation policy, product gates and resource authority still apply.

Both reserved device registrations use their own fixed scope lists, including on installations
with a smaller Website catalogue. This does not change the Website limit or mount any operation.
The human approves a subset of the registered list for each device.
Startup rejects a reserved registration with a different ceiling. For a pre-release installation
with an older ceiling, the operator must update that registration through trusted `registerClient`
before startup. Existing approvals keep their original scopes.

The [trusted host](../../examples/agents/personal.md) must send `device_name` and a nonempty selection of
personal permissions. Each approval uses a fresh key. The name comes from the requesting host and does
not prove identity. The browser shows the selected account, registered app, host name, exact scopes and
durations. Enter only a code you just requested, as described in
[RFC 8628 section 5.4](https://www.rfc-editor.org/rfc/rfc8628.html#section-5.4).

Inspection returns `clientId` for either app and `lifetimes` only for the personal client. Personal approval
requires one `lifetime` chosen by the browser. Denials and Library decisions omit that field. The sealed
approval binds the selection to the reviewed request. Both personal token responses add `agent_lifetime`
and the fixed `approval_expires_at` in Unix seconds.

| Value | Maximum after redemption |
| --- | --- |
| `once` | Five minutes or one admitted Kernel request. The first non-catalogue admission atomically removes the session before dispatch. A later failure still spends the request. |
| `session` | Eight hours. |
| `day` | 24 hours. |
| `extended` | 90 days with a 30-day idle window. |

Only the last choice slides the personal idle deadline on rotation. An issuer renewal or status check
does not extend a fixed lifetime. The host can discover the live OpenAPI index and operation details
before spending one request. Kernel derives this exception from the mounted `openapi.read` operation.
Neither a client header nor a query parameter can select it.

The signed scopes identify reviewed capabilities. Kernel derives allowed native actions for the
matched operation alone. For example, `agent_memos:create` enables `knowledge_memo.create` without
authorizing a different route that uses `account:update`. Viewer OpenAPI uses the same operation list.
A missing operation, unsupported capability, ordinary bearer or delegated identity fails closed.
Keep [research table permissions](../../docs/capabilities/knowledge/research-table.md#keep-findings-from-a-personal-agent)
separate from private notes. `agent_tables:revise` allows full versioned replacement even if a
particular host accepts only additions. The personal progress reader can check
`hosted_catalogue.get` and `hosted_catalogue.resolve_metadata` as a reader of published content.
It gains no manuscript access. The sidebar update additionally rejects other preference fields.
Split Main retains its progress-only
route restrictions. Each connection appears under Security → Devices and sessions with its own
reference, deadlines and permissions, independent of other hosts with the same name.

The Blog CLI uses this same personal client with [Blog permissions](../../examples/agents/personal.md#select-permissions).
The Page endpoints dispatch several operations. The [scope projection](../../packages/auth-contract/src/personal-agent.ts)
retains Blog permission markers for the matching Page operation. [Kernel](../kernel/src/content/pages/index.ts)
checks the requested selector before reads, writes and receipt replay. Draft permission alone can
save revisions. Publication and Page management each require their own additional permission.
Other routes using the same account action remain subject to their own operation grants.

## Registration and exchange

For Library use trusted `registerClient` with display name **REZICS Library**, the first-party flag and the exact
[`LIBRARY_DEVICE_SCOPES` ceiling](../../packages/auth-contract/src/device.ts). Discovery advertises the device
endpoint, grants, public authentication and supported scopes when the registered client is ready and Access is
composed. The reserved client can establish sessions only by redeeming approvals. A separate direct Global
`gate:device_authorization` for the human is required. No product permission follows from registration or that gate.

Named devices can request `library_resource:read` to find and open [portable resources](../../docs/architecture/library.md)
and `library_resource:write` to create, edit or retire them. A shelf or Launcher settings grant provides
neither permission. The unnamed CLI can request only shelf and progress reads. Register the full ceiling
before accepting requests. Existing approvals retain their reviewed subset. The [Website client](website.md#registration-and-key-rotation)
receives the two actions through the mounted catalogue. Kernel checks
[`gate:personal_library` and current authority](../kernel/src/library/cost-personal.md#portable-resources)
on each request, including continuation and replay.

A named device can request `launcher:observe` to submit voluntary game diagnostics for its account.
Library also requires the player's separate [local choice](../../apps/library/packages.md#optional-game-diagnostics).
The extension reporting permission `launcher:report` stays independent. Neither permission is
part of the unnamed CLI request.

A named Library device can separately request `account:read` for on-demand team discovery. This is
the existing account information permission. Neither resource permission implies it. Library calls
`GET /v1/me/managedAccounts` with the signed viewer and an optional `organizationsCursor`. The
desktop renderer receives only admitted organization IDs, display names, handles, ownership flags
and the next organizations cursor. A direct team ID uses the resource permissions alone.

Both clients send their own `client_id` and the exact API `resource` on every device form. Use issuer HTTPS, no redirects,
no cookies, no Authorization header, no browser Origin and no query parameters. Keep credentials, codes, reviews
and protocol bodies out of logs and URLs. The browser uses only same-origin Auth JSON with its human session.

For [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html#section-4.3), generate a fresh P-256 key before
requesting a device code. Send one `DPoP` header signed with ES256 on `/device_authorization`, every `/token`
poll and renewal, and `/revoke`. Auth binds the thumbprint to the attempt, browser review and eventual grant.
Use `typ=dpop+jwt` and a public `jwk` containing only `kty`, `crv`, `x` and `y`. Include the exact HTTP method
in `htm`, the absolute URL without query or fragment in `htu`, integer Unix seconds in `iat` within 60 seconds
and a fresh random base64url `jti` (16–128 characters). Proofs are limited to 2,048 bytes.
Auth records a digest of the key thumbprint and proof identifier across all endpoints for at least 125 seconds.
The indexed protocol expiry sweep reclaims expired digests.

Kernel requests require `Authorization: DPoP <access_token>` and a new proof with `ath` equal to the
base64url SHA-256 hash of the access token. The signed access token's `cnf.jkt` must match this key.
Preserve the public Host and path at the TLS proxy. Kernel uses the configured HTTPS origin. Both device clients require
proof of possession on every API call.

| Endpoint | Contract |
| --- | --- |
| `POST /device_authorization` | The unnamed Library form omits `scope` or sends exactly `DEVICE_AUTHORIZATION_SCOPES`. Named form includes `device_name` and a nonempty space-separated `scope` subset without duplicates. A name opts into renewal. Returns `device_code`, `user_code`, `verification_uri`, `expires_in=600` and `interval=5`. |
| `GET /device` | The person enters the user code in the external browser. |
| `POST /device/verify/inspect`, `POST /device/verify/decide` | Browser JSON. Inspection returns registered application, account label, untrusted device name or null, exact sorted scopes and sealed review. Decision takes this review and explicit `approve` or `deny`, plus `lifetime` on personal approval. |
| `POST /token` | Use `grant_type=urn:ietf:params:oauth:grant-type:device_code` and the private `device_code`. Wait for the interval, continue on `authorization_pending` and add five seconds on each `slow_down`. |
| `POST /token` | Use `grant_type=refresh_token` and the current `refresh_token`. Omit `scope` to accept the current grant, including browser reductions. A supplied subset permanently narrows the grant. |
| `POST /revoke` | Send a refresh credential or live signed device access token as `token` with optional `token_type_hint`. Ends that session. Unknown and already revoked values also receive HTTP 200 per [RFC 7009](https://www.rfc-editor.org/rfc/rfc7009.html#section-2.2). |
| `POST /device/reduce` | Browser JSON with `reviewed_session_id` of the viewer, target `session_id`, exact `reviewed_scopes` and a strict nonempty `scopes` subset. Returns `{ "status": "reduced" }`. Stale or foreign targets cannot be changed. Use `/sessions/revoke` to end the session. |

Names are trimmed, printable labels up to 64 UTF-16 units under `isDeviceName`. Never populate one from a path,
credential or stable installation identifier. Names may repeat. The sealed review binds the browser session,
human proof, client ID, application label, attempt, device name and requested scopes. Account or session changes require a
new review. Auth stores keyed code digests and allows eight concurrent approved attempts per browser session.
Removing the approving browser cancels unredeemed approvals. Indexed maintenance reclaims expired unlogged
attempts. Poll pacing uses an exact locked row. Consumption, session creation and signing commit together before
the issuer replies. A lost exchange requires a new approval.

Both token responses include `access_token`, `token_type=DPoP`, `expires_in` (at most 300 seconds) and `scope`.
Named responses also include `account_id`, random `grant_id`, opaque `refresh_token` and `refresh_expires_in` in
seconds. Preserve the original authentication time, methods and epoch on renewal. Serialize refreshes and
atomically replace the protected credential. Never retry an ambiguous refresh. Require new approval if the
replacement is lost or more scopes are needed.

## Grant lifetime and enforcement

One bounded native session owns the grant. It holds the label, current scope set, random family identifier,
rotation counter and deadlines. The issuer authenticates a counter with a purpose-separated HMAC bound to
issuer, resource, client, key thumbprint and family. It stores no refresh credential or token history. The current counter
advances under the session row lock. A valid earlier counter deletes that family, including a racing winner.
A forged value cannot trigger revocation. Session removal, eviction and account erasure remove the grant.
Each client’s empty consent marker keeps the owner in the client reduction and erasure traversal. It grants
no scopes and is omitted from the account consent list. The device session alone carries the approved subset.

Kernel verifies the signed access token, then checks the device on **every** request, including signature cache
hits. Route `POST /device/status` to the same trusted issuer over HTTPS or the in-process binding. Never cache
the response. The [introspection caching risk](https://www.rfc-editor.org/rfc/rfc7662.html#section-4) would
otherwise delay revocation. The private check carries the verified client ID, a catalogue flag, a random grant ID,
expiry, a SHA-256 binding of the
signed session, subject, epoch, original authentication evidence, scopes and key thumbprint, the replay digest
and a dedicated HMAC proof.
It carries no JWT, refresh credential, account ID, cookie or session ID. The proof authorizes only that status
check. Auth verifies it before reading live session, exact scopes, current registration and owner coverage,
account state, floor and, for Library, the direct platform grant. Only HTTP 204 with `X-Rezics-Device-Status: active` admits the
device. Unavailability fails closed. Normal Kernel account, client scope and action checks remain mandatory.

After a committed removal, subsequent admissions fail for every outstanding access token of that session. A scope
reduction invalidates all broader access tokens. Already admitted requests may finish. Neither action advances an
account-wide floor. Other sessions retain their independent grants. Account-wide credential changes, client
reductions and website refresh revocation retain their existing Access barriers.
