# Deliver and consume a recovery proof

[Auth service](README.md) · [`recovery-delivery`](src/recovery-delivery.ts) · [`recovery-copy-source`](src/recovery-copy-source.ts) · [`recovery-establishment`](src/recovery-establishment.ts) · [`recovery-kit`](src/recovery-kit.ts)

For a password reset, preserve the original token, account and epoch across retries. For protected accounts use the [recovery key and device flow](workflows.md#restore-a-protected-account). The [page contract](../../apps/auth/registration.md#recovery) covers private browser state.

## Guarded human recovery

Hosts configure
`recoveryDelivery.deliver({ deliveryId, accountId, email, token, expiresAt, url })` as a
private delivery port. `url` is
`${issuer}/recovery#account_id=<encoded account id>&token=<encoded token>`.
A Website recovery request sets `continuation` to `"website"`. The generated link
adds `?continue=website` before the fragment so Auth can start a fresh Website
sign-in after the reset. Auth builds the URL and the mail adapter sends it
verbatim. The native Better Auth reset facility generates and verifies all
tokens. Auth adds a SHA-256 proof binding to the exact account and issuance
epoch with a five-minute expiry.
The delivery port receives the proof; HTTP never returns it. `POST /recovery/start`
validates `{ email, continuation?: "website" }`, applies the attempt limit, and
answers `{ success: true }` without waiting for the account lookup, Access or
delivery. The detached work mails at most one link per account per 60 seconds,
and only for a current active human. Unknown, automated and inactive addresses
get the same HTTP answer and no message. Completion denies automation and
organizations, missing evidence, inactive accounts and Access outages.

Both commands project the exact acknowledgement `{"success":true}` (16 UTF-8
bytes). Their native error projection is exactly `{"error":"authentication_denied"}`
(33 UTF-8 bytes): status 400 covers request or password validation, completion
status 401 covers token, credential or currentness denial, status 429 is native
attempt admission and carries `Retry-After` as a header, and dependency failures
project as status 503. The producer validates the closed body and byte bound at
the HTTP projection boundary. The error body allowance is unchanged by the
retry header; start does not synchronously look up an account or delivery result.

`deliveryId` is the actual newly inserted Better Auth verification row ID. The
supported native Kysely adapter commits that INSERT, its typed ownership
projection and `auth_recovery_copy_source` together, before the after-create hook
or delivery. A deferred producer guard refuses typed reset writers that omit the
Source record. The original hook still binds token, owner and five-minute expiry;
it does not acquire credential authority or stand in for atomic recording.
`auth_recovery.proof_hash` remains authentication evidence only. Source metadata
contains the original nonsecret identity, pinned producer/version, native creation
and expiry and the actual known account roles. It contains no email, token, URL,
credential, identifying hash or guessed provider identity.

Before the callback, Auth commits one in-flight attempt under the current
all-role erasure fence, then releases its connection and locks. The callback wait
has a five-second deadline. Legacy callbacks cannot be cancelled; late sends
remain unresolved under their original identity. There is no automatic resend.
The existing `Promise<void>` ABI is preserved apart from the additive identity.
Void resolution records `legacy-void`; arbitrary returned values are discarded
without decoding or serialization (`unsupported-result`, zero retained response
bytes). Failure and timeout retain only fixed codes. No such result verifies a
receiver, sink generation, copy disposition or erasure. A failed technical
checkpoint cannot invalidate an otherwise successful recovery proof. Delivery
failure keeps the existing exact proof/verification cleanup; custody survives it.

Native-only `readRecoveryCopySource(database, deliveryId)` exposes the first
Source/status types. `readRecoveryCopySourcePage(database, { accountId, role,
after? })` reads one indexed typed role and at most 48 nonsecret locators, each
at most 1 KiB, below 64 KiB including status. Neither is an HTTP account lookup.
The existing native obligation records `recovery_copy_pending` separately from
shared history: `recovery-copy-custody` for a known unresolved Source,
`recovery-copy-coverage` for unconverted historical sends. This field also
defaults to unknown coverage on older obligations; pending native pages expose
it as `externalPending`. Local native cleanup and the
original 310-second consent lifecycle continue; unresolved Source metadata is
retained and indexed in the native role inventory. Empty pages, local expiry,
absence of a user and disabled callbacks never prove historical zero data.
Scoped native/shared-history proofs remain their existing proofs; neither closes
this independent external branch or supplies a terminal Auth acknowledgement.

No receiving owner with durable result verification is installed, so
`sinkGeneration` is explicitly null and custody remains unknown. There is no
optional receipt callback or configured namespace to mistake for owner evidence.
An actual receiving adapter must adopt the independent generation/fence, exact
result lookup/idempotence and bounded physical disposition boundary in the
[external custody contract](src/external-custody-contract.md) before any Source
can be minimized or certified. Restores and diagnostic Sources remain separate.

## Recovery Source recording cost

- Touches: the actual verification INSERT/typed projection, one exact Source
  key, five fixed typed-role erasure locks/probes and the existing proof INSERT.
  A native erasure acceptance or tail checks at most one indexed key per role.
- Bound: one native transaction for creation, one dispatch checkpoint, at most
  one callback outside all DB leases, and one fixed status update; no payload or
  history discovery. Status pages seek one role/key index with LIMIT 48; a full
  page of 1 KiB IDs and fixed codes stays below 64 KiB. No new erasure engine,
  scheduling loop, per-provider scan or cascade is introduced.
- [Recovery growth check](test/growth-recovery-delivery.test.ts) measures the full failed-delivery path at 1/8/64.

  [Delivery outcomes](test/recovery-delivery.test.ts) include rollback, released connections,
  ambiguous or late responses and retained identity.

## Consume the token and reset the password

Completion resolves the token with Better Auth's installed native verifier, checks
its account, expiry and issuance epoch, then atomically deletes that exact native
verification row, marks the existing Auth recovery binding consumed and commits
an immutable barrier receipt. Neither a missing token row nor a request field is
consumption evidence. Access must compare the proof epoch in its native command
transaction. Only after validating its returned account, higher floor and current
exact floor does Auth use the installed password hasher and native bounded session
revocation function to commit the credential CAS and applied receipt together.
An Access failure leaves credentials unchanged. The same token and intended
password can resume the committed consumption after restart until its original
expiry; another password or superseded credential cannot claim it.
Successful reset retains a fence. Only a later trusted Access lifecycle workflow
may clear it using fresh recovery/establishment evidence at the exact new epoch;
Auth exposes no fence-clearing effect and never upgrades an old session.

The Kernel [`../kernel/test/access/recovery-completion.test.ts`](../kernel/test/access/recovery-completion.test.ts) fixture raises its initial
fence through private `internalLifecycle.raiseFence` before actual delivery and
completion. It binds the dedicated native test receipt ring to its command pool
before registration and supplies the same ring to both crash/restart children;
missing receipt configuration must not be hidden behind a registration timeout.
It retains old cookie, bearer and password denial, new-password
sign-in and current Access readback. Its native workflow/password cases have an
individual 60-second test budget; the two-crash restart case has 120 seconds.
Fixed-name phase timings separate database/host setup, registration, HTTP calls,
delivery and host restarts without recording credentials or proof values. These
fixture budgets do not change product or global test deadlines.
