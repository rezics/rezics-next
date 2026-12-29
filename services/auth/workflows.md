# Register accounts and resume durable commands

[Auth service](README.md) · [`workflows`](src/workflows.ts) · [`account-workflows`](src/account-workflows.ts) · [`host`](src/host.ts) · [`native-workflow-proofs`](src/native-workflow-proofs.ts)

The [host assembly](configuration.md#ordinary-native-host-assembly) supplies the command ports. Preserve the original identity, operation and proofs across a process restart. Follow the [creation party rules](parties.md) before storing credentials or writing a workflow request.

## Durable account workflow host

`createAccountWorkflows(options)` is exported from [`src/index.ts`](src/index.ts) with
`AccountWorkflowOptions`, `AccountWorkflowPorts`, `AccountOperation`,
`RegistrationReference`, `WorkflowHandleTransition`, `WorkflowFence`,
`WorkflowMembership`, `WorkflowResponsibility` and `WorkflowAccount`.
The returned host exports:

- `start()` and `close()` for the official pinned DBOS SDK executor;
- `beginRegistration`, `installRegistrationCredential`, `activateRegistration`
  and `register` for staged human registration;
- `expireDueRegistrations` for expiry work using the authoritative clock;
- `renameHandle`, `createOrganization`, `setMembership`, `createAutomated`,
  `transferOperator`, `deleteAccount`, `fenceOperator`, `reduceConsent`,
  `revokeSessions` and `resumeOperation`;
- `reduceClientScopes` and `resumeClientReduction` for bounded client reductions;
- `authorizeOperatorOpening` for a replayable native Access opening receipt;
- `openOperatorSession` for immediate composition of that workflow and Auth issuance;
- `handler(Request): Promise<Response>`, which adds `GET /registration-page` for
  current viewer state, native registration requirements and available actions,
  the staged `/signup/passkey/` routes below and strict Standard
  `POST /signup` with `{ key, handle, email, password, turnstile_token }`.
  The read is an observation only; the write remains authoritative. It verifies each
  token with Cloudflare Siteverify before registration work and delegates other routes
  to the guarded Auth handler. The handler also serves `POST /account-operations/approve`
  and `/account-operations/execute` when `AuthHostOptions.accountOperations`
  supplies the kernel `approve`, `resolveForCaller` and `admitGroup` ports (see
  [public HTTP contract](protocol.md#public-http-contract)). Without them both routes answer 503
  `account_operation_denied`. Delete execute carries `confirmation` when Access binds a
  handle reader and the account has a live handle: it must match that handle after NFC
  and case-folding. Handleless accounts and omitted readers skip typed confirmation.

## Register a passwordless account

Passwordless sign-up begins with same-origin `POST /signup/passkey/start`, carrying
`key`, `handle`, `email` and `turnstile_token`. Auth reserves a pending subject and handle
through the same DBOS workflow. It returns only `registration_id` and delivers a
ten-minute verification code to that address. Send the ID, email and code to
`/signup/passkey/options`. The response binds the pending subject to the creation,
discoverable sign-in exercise and first approval challenges. Send the same proof,
`registration`, `exercise`, `enrollment` and `new_key` to `/signup/passkey/finish`.
Auth verifies both WebAuthn credentials with user presence and verification,
checks the installation signature and commits the verified mailbox, passkey,
Enhanced policy, first approver and recovery key digest with the provisioning
receipt. No password or session is issued. Exact completion retries return the
original account ID. Posting the ID to `/signup/passkey/cancel` invalidates an
unconsumed ceremony. Access releases its handle on normal reservation expiry.
The signup proof remains bound to that reservation until erasure or the original
reservation deadline. The maintenance tick prunes up to 128 expired proofs per
table. [Mail disclosure tracking](src/external-custody-contract.md) survives proof
expiry and records unknown receiving custody.

## Restore a protected account

Protected owners can use a surviving approver or begin total device loss recovery
at `POST /recovery/passkey/start` with their verified email and saved Account key.
`/recovery/passkey/prove` requires that same input, attempt ID and a fresh email
code for Enhanced or registered spare key assertion for Advanced. Auth alerts
the prior mailbox and waits at least 72 hours. The owner can check `status` and
`cancel` the exact hold in Security. Pending requests leave sign-in unchanged.
After the hold, repeat start and prove within seven days to obtain a ten-minute
replacement ticket. `/recovery/passkey/finish` checks this ticket, the original
key, current generation and fresh bootstrap credentials. The Access fence precedes
session and credential retirement. The replacement preserves the original subject
and protection level and rotates the recovery key. Access re-reads the committed
replacement before clearing its fence. Exact retries and bounded maintenance
resume a pending effect during its native proof lifetime. Recovery grants no Vault
authority. The signed-in `enroll-mail/start` and `enroll-mail/verify` commands under
the same prefix prove an existing address before upgrading a Standard account.

During native erasure, each session owns one browser binding, installation binding
and optional Vault review. Their writes recheck all session owner and client fences.
Pending approvals also check the previous session. The existing client, session
and account phases drain at most eight related approvals at a time. The account
phase drains up to twelve installations per page before deleting the remaining
singletons and fixed security-key roles. Erasure leaves the native reservation
witness available for handle release, with its mailbox challenge removed.

## Publish a handle and acknowledge registration

Sign-up validates the case-folded handle against
`^[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]$` before staging or calling Access: 3–64 ASCII
characters, letters or digits at both ends, and letters, digits, `_` or `-` inside.
Whitespace is refused without trimming. Both the workflow entry point and `/signup`
use the same Auth constant; a source-parity test keeps it equal to Access without a
runtime kernel import. Access owns reserved-name refusals and its audited governance
exception. Protected handle reservations pass the freshly resolved workflow context
to Access; public sign-up supplies none. Expected old handles retain lookup validation.
The page read returns password bounds from Better Auth's native password configuration;
the signup endpoint and credential writer use that same configuration.

Registration returns native 201 with exactly `{ accountId }` after begin/install/activate, without a session.
Its public projection accepts nonempty opaque IDs of at most 128 UTF-16 units: native Access's
`registrationTarget(key)` uses `derivedId` in Kernel's route producer (a routed UUID), while historical callback
hosts are supported only within this explicit allowance, not assumed to generate UUIDs. Unsupported targets fail
before staging/reservation; an invalid historical completed echo returns uncertain 503, never not-applied.
Compact success costs `16 + 6 * 128 = 784` UTF-8 bytes including punctuation and worst-case escaping.
Exact compact errors cost at most 31 bytes: 400 `registration_denied` for request/verification refusal,
409 `handle_unavailable` or `registration_denied` from RegistrationFailure, and 503 `registration_denied`
for dependency/ambiguous execution. There is no mounted workflow 429 variant. No diagnostic fields are public.
The browser spends one five-second lifetime on fetch plus bounded streamed body admission before decoding/parsing.
Only an exact admitted 201 starts its original attempt's one separate existing sign-in; malformed or lost output
retains immutable exact-key recovery with fresh verification. No receiving probe or automatic resend is added.

## Start and stop the host

Production uses `await createAuthHost(options)`, exported from `src/index.ts` with
`AuthHostOptions` and `AuthHostConfigurationError`. Supply the migrated Auth
`database` pool, the existing service options, persistent Auth-only 32-byte
`stagingKey`, account-workflow `access` ports, and `turnstile: { secret }` for
Cloudflare Siteverify. `AuthHostOptions.turnstile.fetch` can inject the Siteverify
transport for tests. Without Turnstile configuration, `/signup` answers 503. Call
`await host.start()` before
serving `host.handler`; `host.service`, `host.workflows` and nonsecret `host.config`
are also exported. Call `await host.stop()` at shutdown. Repeated/concurrent starts
launch once, and repeated stops join the same shutdown. `host.start()` registers
the first-party client `login` with no scopes when that client is absent, and
leaves an existing `login` client unchanged. Repeated or concurrent starts
register it once. `createAuthService` does not register it. SIGINT/SIGTERM stop
DBOS before closing the product pool and any injected `systemDatabasePool`.

Each workflow host keeps one token through startup and teardown. `start()` claims
that token, joins an in-flight launch on the same host, and refuses when another
host already owns DBOS. A different token is not treated as a leak and does not
shut down a healthy executor. `close()` is idempotent: it marks the generation
stopped, waits for that generation's launch to settle or cancel, then releases
owned resources and the token. A later host starts only after that explicit close
or a failed-start release. Failed-start cleanup cannot replace the first causal
error. Late cleanup of a previous generation cannot clear or shut down a
successor.

A staged provisioning receipt copies reservation identity from the locked registration row if Access omitted the receipt.

A registration whose workflow stopped reports the durable failure, and this process's
first actual step failure rides along as its `cause`, including when the workflow is
still pending. Durable steps journal only the generic step message; the retained
failure is bounded to 64 workflows and is never persisted or exposed outside the host.
Failed start clears partial registrations through the SDK shutdown API when no
executor is running. Only the generation that initiated launch may stop its
executor, including when launch rejects after initialization. Isolated
system-store hosts still persist `auth_workflow_request` on the Auth database so
resume can read the original operation. They still have no copy custody.
A public registration records expiry and handle release before `erase-auth-owner`.
After approval, automation saves the handle reservation and deadline before
dispatching `createPending`. A lost reply still leaves an indexed due stage.
The reservation alone proves neither account creation nor expiry. The running
workflow clears ciphertext on expiry but keeps that stage due until the native
consumer proves release and the subject's erasure obligation is accepted.
Access proves pending-registration cleanup with a deleted, fenced account and Auth
checks its incomplete stage. Native operations require the original creation context,
actor roles and approval bindings. `authorizeOperation`
receives the host-bound `operationKey` on that same operation; the shared contract
carries the optional key so native bindings keep one port type. Kernel durable
approvals use that same host operation type: revoke and transfer-acceptance carry
the optional key on the variant.

## Select the first-party client

Before resolving, `host.start()` also registers the first-party client
`rezics-auth-account-operations` through trusted `registerClient` in
`create-or-match` mode. `@rezics/auth-contract` exports its nonsecret
`AUTH_PAGE_OPERATION_CLIENT_ID` and readonly `AUTH_PAGE_OPERATION_SCOPES`:
`organization: ['organization:create']` and `delete: ['account:delete']`.
Its ceiling is exactly their deduplicated union. An incompatible existing party
or scope set fails startup with `AuthHostConfigurationError`, code
`operation-client`, preserving the registry and native reduction fences.

The existing `POST /signin` (`email`, `password`, `client_id`, `scope`) and
`POST /signin/passkey` (`response`, `client_id`, `scope`, after its options ceremony)
accept one selected fixed profile after real authentication. Their sessions and
live proof tokens retain that exact client and scope. This registration supplies
no grant, managed-account deletion or security-setting authority, and never enables
cookie sign-in as the confidential `rezics-website` client.
Web owns the step-up consumer: retain the initiating account, exact pending operation
key and body, verify the returned account, and require normal confirmation plus
fresh caller-bound native approval. `return_to` is navigation only; it selects
neither client nor scopes. The native organizations platform gate remains mandatory.

The native registration pending event is observed under its original workflow identity. If its producer has
failed before publishing that event, observation surfaces the stored workflow exception. A still pending or
missing workflow reports its status; callers retain their original registration key for deliberate recovery.

## Keep DBOS in the Auth database

The native DBOS system schema is `auth_dbos` in the **same Auth database**.
`systemDatabaseUrl` defaults to the product pool URL; an override or injected
system pool must name that same database. An absolute libpq `host` socket
directory is that identity; a TCP `host` or `hostaddr` override is refused. The SDK creates and migrates its schema;
Auth's schema dump excludes only `auth_dbos`, retaining native credential tables.
Configuration errors have the name `AuthHostConfigurationError` and nonsecret
codes. Set `executorId` uniquely for each replica and retain that identity when
restarting it for native recovery. `maintenanceSchedule` is numeric UTC cron
(five or six fields), defaulting to once per minute.

Register account workflows and both [maintenance workflows](src/maintenance.ts) before DBOS launches.
The `auth-maintenance` queue permits one run globally and one per worker. Both schedules use UTC and
disable automatic backfill. Each step records only a count. Failed steps omit provider error details.

- Each ordinary tick prunes up to 1,000 expired sessions, retires at most one eligible signing key
  and deletes at most 1,000 expired verifications from up to 2,000 candidates. Each of the three
  [metadata stores](src/metadata-privacy-contract.md) admits two keys. Native erasure and Kind consent
  invalidation run before one [due consent page](work-bounds.md#count-consent-fanout-and-delayed-erasure).
  The remaining steps advance shared copies, email changes, authenticator cleanup and passkey recovery.
- The independent [history retention](retention.md#workflow-history-retention) workflow runs every ten minutes.

Backlog waits for another tick. Kernel receives no Auth queue entries, maintenance RPC, credentials
or keys. Ordinary `createAuthService` callers never start DBOS.

`createAccountWorkflows` remains available for explicitly composed hosts and
isolated fixtures, including a separate native system database. The application
calls `expireDueRegistrations` when advancing its authoritative clock. Public
registrations receive durable expiry messages. A stale approval cannot resume,
provision or activate an automation. Access decides when a reservation expires.
For pending accounts, retry the original [release commands](erasure.md) and
record expiry only after accepting the subject's erasure. If another sweep
retired the stage, verify its obligation, barrier and proof. For a lost activation
reply, match the committed result against the locked stage, request and receipt
before clearing the staged secret. Return no result. Missing evidence stays due.
Fenced creators and operators keep their erasure consumers.

## Journal only the required references

Registration arguments contain only an opaque stage reference. AES-256-GCM
staging binds encrypted credential input to that reference, account and normalized
handle. Purpose-separated HKDF keys protect encryption and credential binding.
Only the credential step decrypts; DBOS receives a nonsecret owner reference.
Auth credential installation and its idempotency receipt share one Auth transaction.
Pending accounts cannot establish sessions. A provisioned handle barrier precedes
activation; expiry terminalizes/fences the pending Access account before releasing
its exact claim and erasing its Auth owner. Terminal/completed stages clear ciphertext.

`AccountWorkflowPorts` consumes structural shapes of real Access command results.
Commands return native receipts; the coordinator journals their nonsecret values
and stable keys. `authorizeOperation` must resolve a durable approval to a currently
authenticated kernel context and check current authorization with the installed
Access formula before returning, including on workflow replay/resume. Approval
references are opaque, nonsecret references, never cookies or bearer tokens. All
workflow methods are trusted application APIs; public JSON cannot select account
identity, kind, epoch, operator or an authorization context. A workflow failure remains durable. `resumeOperation` uses
the SDK's rewind API from the failed step, retaining successful Access barriers.

Handle publication uses the actual lifecycle exports `holdHandle`,
`transitionAccountHandle`, `bootstrapOrganizationHandle`,
`finalizeHandleTransition`, `redirectTransitionHandle` and
`completeHandleTransition`. A purpose/account/reservation/operation-bound hold
never expires merely because DBOS pauses. The account-anchor command checks
`account:update` through `accessCommandAuthorization` before receipt lookup,
conditionally changes the expected current handle and serializes outstanding
operations. Final claim, old redirect and completion are separate partition
commands. Old redirects retain the original 30-day interval. Trusted cancellation
uses `cancelHandleTransition` followed by `releaseHandleTransition`; its permanent
account-local terminal slot prevents delayed publication and stale releases.
`expireRegistration` fences the pending account. `releaseExpiredRegistrationHandle`
consumes its exact reservation once on the handle partition, including after
reassignment. Resume with the journaled key. Generic patches reject handle changes.

## Release a membership hold

Membership coordination uses `reserveCoordination` on the member anchor,
`setMembership` on the organization anchor and `releaseMembershipCoordination`
on the member anchor after removal or cancellation. Release independently reads
the exact permanent terminal organization slot before checking out the member
connection, then deletes only the matching membership-purpose hold in one native
command. Active, absent, mismatched or nonterminal evidence denies. Operator
responsibility release remains operator-only. See the [durable membership cases](../kernel/test/access/workflow-membership-durable.test.ts).
