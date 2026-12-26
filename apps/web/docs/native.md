# Personal and account fixtures

Use the [native test guide](../tests/native/README.md) for lifecycle ownership, deployed client settings
and service-specific journeys. Select these fixtures through [the Web host commands](../README.md#testing).
A driver binding describes how a case can run. Check the recorded run and revision for its result.

## Personal outcomes

`bun apps/web/scripts/check.ts --personal-host` loads `tests/native/web-personal-driver.host.test.ts`,
which binds `tests/native/web-personal-driver.ts#createWebPersonalDriver` to
`specs/web-personal-outcomes.test.ts`. The wrapper runs the current suite with independent `beforeEach`
factories, the original 180-second case limits and per-case cleanup. Ordinary host discovery and Auth
database placement are unchanged. Within its native integration environment the host wrapper sets
`WEB_PERSONAL_DRIVER` to the absolute file URL of that driver.

Native Web stack loads Commerce, Stripe and Work runtime modules only after DATABASE_URL and environment
setup.

The adapter composes `startNativeWebStack`, `startAuthStack`, the existing Auth TLS/WebAuthn setup,
the integrated discussion fixture and the verified Stripe provider fixture. Browser contexts begin with no login;
served forms create their cookies. Setup uses native HTTP, profile choices come from the activated bundled release,
and bounded read-only database snapshots observe personal facts independently. The stack's optional Access observer
records actual authentication and permission results on its installed Access object, preserving its registrations;
direct fixture requests are marked and excluded from BFF transport observations. The production worker owns queued
work; settlement only waits for this fixture's delivered orders. No exposure group is opened by this adapter.

For the first-public personal browser fixtures, set `NATIVE_WEB_BUNDLED_CLIENT=prebuild` on the selected host check
to compile the production Worker and browser assets before starting native services. Preview supplies the owning
fixture's current bindings to the emitted Worker. Use fixture-owned builds for cases with a different Worker
entrypoint or compile-time bindings.

Fixture wire decisions follow `packages/definitions/src/released-discovery-fixtures.md` and
`services/kernel/test/support/released-discovery.ts`: signed integer quantities, expanded native minute units,
source-labelled controlled assertions, monolingual ingredients and licensed authored instruction documents.
The protected discussion helper runs on the same stack with the moderator as setup owner and Alice as an ordinary
member, so the ban does not target a protected owner.

See the [original fixture observations](evidence.md#personal-outcomes) for capabilities that were
unavailable when this adapter was introduced. Keep the expected outcome even if the real service refuses
a request. Never infer an entitlement from a payment or substitute a word count for a character count.

## Native account-operation fixture

`tests/native/native-agent-identity-fixture.ts` uses the semantic driver's existing Auth host and database.
The driver retains the actual Kernel `access(config)` result after final route composition, and binds
`createNativeAccountBindings` plus `createWorkflowApprovals` with that Access, pool, routing key and reference keys.
The Auth database supplies the native provisioning, barrier and staged `creationBinding` proof readers. Closing
the driver releases registration, trusted Access and account-operation ports before closing the Kernel pool.
When a caller supplies a runtime pool, native bindings use that same pool as the captured Access. Isolated Auth
callers retain their existing registration-only child process; an omitted account-operation port stays unbound.

The identity fixture opts into a private supervisor transport with `NATIVE_AUTH_FIXTURE_KEY`, scoped to the child
environment captured by `startNativeWebStack`. `startAuthStack` mounts the served Auth app on that host's listener
and unmounts it on cleanup, keeping the original workflow executor and native bindings. Other callers retain the
existing page bridge. The supervisor wraps a public transport facade retaining the actual Auth internal capabilities
and verifier; the host's own service fallback remains intact, preventing recursive host dispatch. No second Auth
host or database is created for account operations.

Organization creation and erasure use the ordinary served confirmation and step-up forms, their exact pending
body/key and the dedicated `rezics-auth-account-operations` client. Its only registered actions remain
`organization:create` and `account:delete`; the server's action catalogue adds no client scopes. Automation setup
uses the selected operator's actual native API bearer and served human session, checks that both identify the same
account, obtains an exact native automated-creation approval and calls the existing Auth workflow. The generated
registration must resolve through the Auth-owned staged creation binding. The supervisor key itself grants no
account authority, and no bearer is injected into a browser.
