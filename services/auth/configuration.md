# Configure Auth and bind the host

[Auth service](README.md) · [`index`](src/index.ts) · [`host`](src/host.ts) · [`deployment`](src/deployment.ts)

Use the [production guide](production.md) for deployment. For a local stack see [development setup](../../docs/development/local-stack.md). Auth and Kernel must always have separate product databases.

## Database and checks

Run the workspace commands from the repository root.

```sh
bun install --frozen-lockfile
bun run --cwd services/auth check
bun run --cwd services/auth typecheck
```

The standalone typecheck follows the [compiler placement contract](../../docs/development/compiler-check-placement.md)
and creates one throwaway compiler database on an approved check host. This database receives both kernel and Auth
migrations because the compiler also follows imports of kernel SQL. An explicit `DATABASE_URL` requires an already
admitted physical run. Unavailable placement fails closed; the wrapper preserves Bun's status and diagnostics.

The check always creates a throwaway **separate** database using the same pinned
PostgreSQL 19 image as kernel. It never uses `DATABASE_URL`, `AUTH_DATABASE_URL`
or the development database. It applies committed dbmate migrations twice,
compares the normalized schema dump, checks the schema against the installed
Better Auth migration API, runs strict root TypeScript, root lint/format tools
and the frozen Bun tests. Throwaway `docker run -d` uses `--rm` plus
`rezics.auth.check.pid` labels and disk-backed volumes. Owner exit, failure,
SIGINT and SIGTERM remove only those labelled fixtures; later checks remove
stale ones. Auth test databases run through [`scripts/stack-run.ts`](../../scripts/stack-run.ts) on a
performance-approved check host. A worker does not start a local PostgreSQL
container when no host answers; that placement is unavailable. An admitted
check publishes `AUTH_TEST_DATABASE_URL` and `AUTH_CHECK_CONTAINER`; bun-test
workers consume that migrated copy at import and do not start a second server.
`ownDatabase` waits until `pg_isready` on the owned identity before migrate.
A spawnSync timeout names the exact owned `docker` argv. Fixture commands keep
the 120-second default. The check migrates a separate Kernel template once.
Reylo typecheck clones it into `rezics_compiler` and applies Auth migrations on
that copy. Native tests clone the untouched template independently. Docker is required. A missing
database URL never skips tests. Direct database tests must use
`bun run --cwd services/auth check <file>` so the whole test can be placed.
For a focused diagnostic run, `bun run --cwd services/auth check --tests-only
<test-file...> [Bun test options]` keeps the same placement, schema/database
setup, test lanes and cleanup while skipping package typecheck, lint and format.
It requires explicit existing test files and does not replace the full check.
`AUTH_TEST_DATABASE_URL` is reserved for the check's fixture, never a development database.

## Prepare the Auth database

Start with an empty, separate Auth database. The [dbmate baseline](db/migrations/) creates the
Better Auth tables, Auth constraints, indexes, triggers and initial control rows. Recreate local
databases that have earlier pre-release migration histories before applying this baseline.
Apply pending migrations before starting the application.

```sh
AUTH_DATABASE_URL='postgres://…/rezics_auth' bun run --cwd services/auth db migrate
```

Use the [shared migration version rules](../kernel/docs/database.md#database-changes). Auth and Kernel
share a migration ledger only in the compiler database.
Regenerate and commit [the schema dump](db/schema.sql) from a freshly migrated database with
`AUTH_DATABASE_URL=… bun run --cwd services/auth db dump`. The pinned PostgreSQL image dumps
schema only, so keep required initial rows in the migration. DBOS manages `auth_dbos` separately.

To inspect just the installed Better Auth library's proposed tables, run
`AUTH_DATABASE_URL=… bun services/auth/scripts/generate-schema.ts` against another empty database.
Auth also enforces inert mandatory profile placeholders and credential ownership in its own SQL.

## Application boundary and configuration

`src/index.ts` exports `createAuthService(options): Promise<AuthService>` and the
`AuthServiceOptions`, `TrustedAccessPorts`, `AccessAccount`, `SessionProof`,
`PublicJwks`, `AccessTokenClaims` and `VerifierConfiguration` types. The returned
service has `handler(Request): Promise<Response>`, `verifier` and `internal`.
The host owns the injected `pg.Pool` and closes it on shutdown.

Required production configuration:

- A PostgreSQL pool restricted to the separate Auth database. Kernel and clients
  must have no access to its credentials or private signing keys.
- An HTTPS issuer origin, without a trailing slash, and the fixed HTTPS rezics
  API audience. These are server configuration, never request fields.
- A persistent, high-entropy Better Auth secret of at least 32 characters,
  supplied through Auth's secret configuration. Changing it invalidates cookies.
- `signing: { activeKid, privateKeys }`. Bootstrap with Auth-only ES256/P-256
  private JWKs bearing unique `kid` values. [The signer](src/signing.ts) accepts up to three keys,
  validates them with JOSE and keeps private material in Auth. With a configured active ID, later
  starts can load persisted material using `privateKeys: []`. Changing a key under the same ID fails.
  Stage a fresh key, then rotate to its ID using the current generation. Instances recheck that
  generation on every call. A restart naming an archived key cannot roll it back. A retiring key
  must remain available for 990 seconds before pruning. There is no public key deletion endpoint.

- Trusted Access application ports and configured registered clients.

`trustedAccess.readAccount(accountId)` must perform an authoritative current
read and return the matching ID, structural kind, state and integer epoch floor.
Missing, inactive or fenced accounts, organizations and unavailable dependencies deny establishment,
ordinary session reads and token issue. A trusted response can explicitly return `fenced: true`.
Access owns automation and operator relationships. Auth stores the [original parties](parties.md)
needed to bind evidence and erase it, without acquiring authority over the relationship.

`trustedAccess.authorizeProvisioning(commandReference)` resolves an already
approved Access registration command to its account ID. The host must supply a
real trusted implementation; parsing a caller's ID or unsigned grant is not an
implementation of this port.

## Sign-in providers

The Auth host offers [linked sign-in](sign-in.md#linked-sign-in-providers) only for complete
`AUTH_<PROVIDER>_CLIENT_ID` and `AUTH_<PROVIDER>_CLIENT_SECRET` pairs. Use `GOOGLE`, `GITHUB`,
`MICROSOFT`, `DISCORD` or `X`. Omit both values to keep a provider off. A partial pair fails startup.
Register the exact public issuer followed by `/api/auth/callback/<provider>`, using the lowercase name.
The Microsoft adapter uses the common v2 endpoint and binds the subject to its tenant.

Production reads the native Auth process environment. The default local issuer at `http://127.0.0.1:4200`
reads each pair from the primary checkout's private `.temp/.vault/oauth/dev/<provider>.env` file.
Use mode `0600`. Isolated walk slots and test mode skip these files. Keep client secrets out of the page
worker and browser bundle. The adapters request identity and limited read scopes and discard upstream
tokens after verification. X also requires tweet read access for its profile lookup. No adapter can post.

## Bind provisioning to the original reservation

Production activation requires the optional typed `receipt` in the internal
`authorizeProvisioning` result:

```ts
type ProvisioningAuthorization = {
  accountId: string;
  receipt: {
    registrationId: string;
    reservationId: string;
    authnEpoch: number;
    expiresAt: string; // canonical UTC ISO timestamp, original pending deadline
  };
};
```

The Access binding/composition owner must populate these from the verified native
pending receipt and its exact current registration/reservation read. In the
current native Access lifecycle, `registrationId` is the pending command's
`reservationId`; supply that identity in both fields, not the Auth staging ID.
`authnEpoch` is the trusted account read's original pending epoch and must match
that read exactly. Do not use a constant or upgrade it on replay. An omitted `receipt` produces no proof.

An invalid or partial receipt fails closed.

`provisionPassword` and `provisionCredentialless` return
`{ accountId, provisioningEvidence? }`. With exact metadata, both write the native
Better Auth owner, credential row (null password for credentialless automation)
and immutable `auth_provisioning_receipt` together. An explicit `idempotencyKey`
is supported by both; without one, the evidence path uses a stable kind/account
key. Exact retries preserve the native credential ID and reference. Existing user
or staging rows never substitute for this commit. Pending authorization is
rechecked against the original binding before commit and again before publishing
the reference; expiration, fencing or any binding change denies publication.

`createProvisioningEvidenceVerifier({ database })` exports internal read-only
capabilities. `createReference({ receiptKey, accountId, registrationId,
reservationId, authnEpoch, expiresAt })` returns a typed nonsecret reference only
for the exact committed receipt and bound native owner/credential. The composition
owner must verify the original pending authorization before publishing a reference;
the provisioning methods perform that check themselves. Pass `resolve` as Access's
`provisioningEvidence` resolver. It returns only `{ accountId, registrationId,
authIdentityId, authnEpoch }`, or null for malformed, missing, expired or mismatched
evidence. It reads no staging or kernel database and exposes no HTTP minting API,
password, hash, token or private profile. Native owner/credential deletion cascades
through indexed receipt references, permanently revoking proof. Old receipts
without evidence columns remain unproven idempotency history.

Activation must compose the [pending receipt verifier](src/provisioning-evidence.ts) with the actual
Access lifecycle command. A callback, stage or existing user alone cannot authorize activation.

## Call internal effects only from a trusted host

Only trusted application code may call the internal effects:

- `internal.provisionPassword({ authorization, email, password })` resolves the
  approved command, checks the current pending actor, hashes through Better Auth
  and atomically creates its credential owner and password credential. It creates
  no session and performs no Access activation. People and automated actors use
  the same credential type; credentialless actors cannot independently sign in.
- `internal.revokeSessions(accountId)` uses Better Auth's
  `internalAdapter.deleteUserSessions`. Operator authorization and any epoch fence
  must already have succeeded as Access commands before this effect is called.
- `internal.registerClient({ clientId, firstParty, scopes, displayName?, mode? })` persists trusted
  client configuration. When supplied, `displayName` must contain 1–100 characters
  after trimming; invalid names are refused with 400. Re-registration replaces the
  display name, and omitting it stores null. Only trusted deployment/application code decides which
  clients are first party. Scope growth does not change existing sessions.
  Removing scopes or changing a first-party client to third party uses the workflow
  host's `reduceClientScopes`; direct `registerClient` calls continue to refuse reductions.
  With `mode: 'create-or-match'`, the same native client lock and reduction guards
  protect insertion or an exact first-party flag and normalized scope-set match.
  A match preserves all existing metadata; a mismatch rolls back without writes.
  The decision reads the committed client under that lock, including a concurrent
  insertion. A refused match does not open a consent transition or block later
  client reduction. Startup probes each built-in client by its exact key independently of unrelated clients.
  The native device binding enables [personal agent registration](device-authorization.md#personal-agents).
  Its reserved name and permission ceiling must also match. Library registration remains separate.
  Invalid modes are refused. Omitting the mode retains the ordinary upsert behavior.

These are in-process methods, with no internal HTTP authorization endpoint.

## Use the Access account identifier

Better Auth 1.8.0-beta.13's installed public `$context.adapter` types support
`create({ forceAllowId: true })` and `transaction()`. Provisioning uses that
facility with `user.id = account_id`, and credential `accountId = userId`.
No internal identity mapping is necessary. The tests inspect actual PostgreSQL
rows to prove those IDs and the persisted password hash. `name` is always the
mandatory empty placeholder and `image` is null. Password verification, signed
cookies, session persistence, expiry and revocation are Better Auth operations.

## Ordinary native host assembly

The Auth application owns this assembly. Neither the membership worker nor the
pure `createNativeAccountBindings` factory constructs an Auth host or launches
DBOS. Migrate two separate databases first. Supply persistent reference, routing,
staging and signing keys from host configuration; keep Auth database credentials
and private keys out of the kernel worker. The host owns its Auth pools and
`auth_dbos` system schema; the caller retains the kernel pool.

Trusted composition defers Auth construction and uses public inward imports, preserving store entry,
canonical errors, erasure, verification and durable fences. For policy placement see the
[architecture](../../docs/architecture/scale.md).

Automated and organization creation must verify the actual Auth session before and after released I/O. A
fresh-human precheck, unchanged Access proof or token floor alone is no post-callback live-session proof. Native
acknowledgement and browser private-result disclosure are separately owned by the [page contract](../../apps/auth/page-lifetime.md#mounted-operation-lifetime).

Ordinary hosts install both management ports returned by `createNativeAccountBindings`.
Its [`auth-host-management.ts`](../kernel/src/access/auth-host-management.ts) adapter shares one approval producer with workflows, the same Kernel Pool,
Access, action catalogue, Auth proof ports and persistent reference keys. One 10-second context bounds each
HTTP request. Only organization approval invokes native `organizations` admission; closed refusal is false,
dependency failure throws. Deletion confirmation reads the actual target's current handle, including managed
organizations and automation; it supplies no authority. Caller-bound resolution and native commands remain
mandatory. Construction starts no resources; stop the host before closing its borrowed Kernel pool.

[Kernel binding tests](../kernel/test/access/auth-host-management.test.ts) cover bounded target reads and confirmation.

## Assemble a native host

Import paths below start at the repository root; `actions` is the installed catalogue.

```ts
import {
  createAuthHost,
  createBarrierProofVerifier,
  createNativeWorkflowProofPorts,
  createProvisioningEvidenceVerifier,
  type AuthHostOptions,
  type AuthService,
} from '@rezics/auth';
import type { Pool } from 'pg';
import { createAccess } from './services/kernel/src/access/index.ts';
import { createNativeAccountBindings } from './services/kernel/src/access/native-account-bindings.ts';
import type { LifecycleRequest } from './services/kernel/src/access/lifecycle.ts';
import type { ActionCatalogue } from './services/kernel/src/request/access.ts';
import type { KeyRing } from './services/kernel/src/tokens/seal.ts';

type Options = Omit<AuthHostOptions<LifecycleRequest>, 'database' | 'trustedAccess' | 'access'> & {
  kernelPool: Pool;
  authPool: Pool;
  actions: ActionCatalogue;
  routeKey: Uint8Array;
  referenceKeys: KeyRing;
};
export async function ordinaryHost(options: Options) {
  const { kernelPool, authPool, actions, routeKey, referenceKeys, ...auth } = options;
  let service: AuthService;
  const access = createAccess({
    actions,
    auth: {
      issuer: auth.issuer,
      audience: auth.audience,
      jwksUrl: `${auth.issuer}/.well-known/jwks.json`,
      fetch: async () => service.handler(new Request(`${auth.issuer}/.well-known/jwks.json`)),
    },
  });
  const proofs = createNativeWorkflowProofPorts({ database: authPool });
  const bindings = createNativeAccountBindings({
    pool: kernelPool,
    access,
    actions,
    routeKey,
    referenceKeys,
    auth: () => service,
    proofs: {
      workflow: proofs,
      provisioning: createProvisioningEvidenceVerifier({ database: authPool }),
      barriers: createBarrierProofVerifier({ database: authPool }),
    },
  });
  const host = await createAuthHost({
    ...auth,
    database: authPool,
    trustedAccess: bindings.trustedAccess,
    access: bindings.workflowPorts,
    accountOperations: bindings.accountOperations,
    accountManagementReads: bindings.accountManagementReads,
  });
  service = host.service;
  const COMMANDS = {
    lifecycle: bindings.lifecycle,
    internalLifecycle: bindings.internalLifecycle,
    operators: bindings.operators,
    grants: bindings.grants,
    delegations: bindings.delegations,
  };
  await service.internal.registerClient({
    clientId: 'ordinary-import-client',
    firstParty: true,
    scopes: [
      'subject:create',
      'subject:batch_write',
      'source_fence:read',
      'media:import_from_url',
      'account:manage',
      'access:grant',
    ],
  });
  await host.start();
  return { host, access, approvals: bindings.accountOperations, COMMANDS };
}
```

## Publish commands and recover a lost response

Call `host.workflows.register({ key, handle, email, password })`, then use real
`POST /signin` and `POST /token` with that registered client. Access verifies the
ordinary API bearer with Auth's public JWKS. To create automation, obtain a native
`approvals.approve` reference for the exact initial descriptor
`{ kind: 'automated', registrationId: '', operatorAccountId, handle, operationKey,
authorization: 'approval-request' }`. Pass the same logical key, normalized handle,
operator and returned reference to `host.workflows.createAutomated`. Compose the
approval factory's optional `creationBinding` reader with the same Auth-owned
`createNativeWorkflowProofPorts` instance. A generated registration is admitted
only when that indexed reader proves its original descriptor and logical key.
Opening an operator session similarly requires an exact native `opening` approval;
`host.workflows.openOperatorSession` consumes the real opening capability, after
which `/token` issues a bearer whose subject is the automated account. Its public
operator marker comes from the actual native relation command.

`COMMANDS` exposes the composed native lifecycle, operator, grant and delegation
commands for private fixtures. Use these commands for setup and subsequent grants;
initial Global governance authority comes only from the bootstrap CLI. Ordinary
issuance itself needs no seeded Global grant. Client scopes confer no resource
grants. This assembly neither registers a website client nor grants its exclusive
`media:complete` scope.

Pending references are written only after the actual native command commits. A
crash before the Auth staging write replays that same command and stores its exact
receipt locator. The unique staging owner binds account and reservation immutably;
its deletion removes both pending references. Automated provisioning additionally
checks the original pending receipt, one exact relation receipt, current operator
and version, the immutable Auth stage and the current operator-management approval.
Ordinary person references keep their original transaction/provenance denials.
Auth's native provisioning receipt and owner/credential rows supply activation
evidence through exact unique-key reads; staging or user existence alone is never
a witness. The dedicated pending reader verifies the original epoch, registration,
reservation and expiry before forwarding receipt metadata to Auth. Public account
reads remain active-only.

Each protected step resolves a persisted native approval again, including cached
operation returns. Logical native command keys survive fresh approvals and process
restarts. DBOS stores nonsecret locators and outcomes; only encrypted Auth staging
contains registration credentials. Stop with `await host.stop()` before closing
the caller's kernel pool. Reuse the executor identity and persistent keys when
restarting the same host. An optional injected `systemDatabasePool` must belong to
the same Auth database and is also closed by the host.

Native suites use separate migrated databases, real Auth routes and Access. Process-death cases interrupt
pending-reference persistence, provisioning, activation and operator-reference persistence. Growth checks capture
Auth, DBOS and Kernel at 1x/8x/64x: fixed indexed steps O(log R), plus O((1+K)log G), K<=1000.
No history scan or cross-anchor held connection locates proofs.

The installed binding supports organization creation, membership, rename, automated creation/opening,
two-party operator transfer and deletion through the [account workflows](workflows.md).

The ordinary host constructs its service through the internal service factory. The package entry point only
re-exports that factory; deployment composition does not feed back through the package entry point.
