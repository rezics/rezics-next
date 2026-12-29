# Accounts and platform gates

## Outcome

A person can create and recover an account, manage a public identity and limit what a connected app
can see. Organizations keep their apps when an owner changes. A delegated agent can act only within
its current authority. Operators can open product operations through ordinary grants.

Use [account acceptance](accounts.capabilities.md) to choose the checks for a task. Follow the
[account journeys](accounts/walk-evidence.md) to reproduce a native or mounted result.

## Done when

- **Sign in and recover.** A human can register, sign in, authorize a device, step up, review sessions
  and recover without a password under the [protection policy](../capabilities/accounts/sign-in.md#passwordless-accounts-and-device-approval).
  A suspended account cannot establish or continue a session.
- **Connect an app.** The publisher can register a test client, request review, publish it and retire it.
  Another person can approve, decline or disconnect [Sign in with REZICS](../capabilities/accounts/clients.md#sign-in-with-rezics)
  independently of private API access. The person can review and withhold optional identity fields
  and one book's reading status, or stop either category without ending sign-in.
- **Manage trust.** A member can test a private organization client. Current owners with management
  authority can work together and must revisit stale decisions. A customer can identify the publishing
  organization before sign-in. A Realm manager can feature listed apps. Readers can inspect the current
  listing before visiting the service. The selection grants no access to the Realm or its members.
- **Control identity.** People, organizations and software agents each have one public identity.
  The site discloses only authorized fields. The actor or authorized organization manager can inspect
  the latest verification request and current advice in one deadline-bound read snapshot through the
  admitted query-only client.
- **Check authority.** For anonymous, ordinary, automated, organization, delegated, suspended and
  revoked callers, remove each permission independently. The operation list reflects current grants
  and public openings. A ban or loss of membership protects every affected read immediately, including
  while cleanup is running.
- **Control personal data.** Change preferences, download selected private data and follow deletion
  across all participating stores. Old authority stops working immediately. Retained public
  contributions disclose only the attribution allowed by [deletion policy](../capabilities/accounts/deletion.md).

## Scope

[Public scope](../products/scope.md#public-systems) governs availability. A native operation, a developer
listing or a successful fixture cannot grant exposure. Test restricted paths under explicit grants.
Unreleased adapters have no acceptance obligation solely because operation discovery can list them.

## Ownership

[Accounts policy](../capabilities/accounts/README.md) owns identity, delegation, consent, publication of identities and
preferences. The [module manifest](../architecture/modules.json) assigns these implementation boundaries.

- Accounts owns [Auth](../../services/auth/README.md), the Auth contract, [Access](../../services/kernel/src/access/README.md),
  [platform gates](../../services/kernel/src/access/gates/README.md), pure policy through
  `packages/access/src/index.ts`, and the Web account and verification modules.
- [Web](web.md) owns [Auth pages](../../apps/auth/README.md), the shell and navigation between
  applications. Performance owns [Settings](../../apps/web/src/settings/README.md) and
  [Inbox](../../apps/web/src/inbox/README.md). Each implements the corresponding account decisions.
- [Kernel](../../services/kernel/README.md) owns shared commands, storage, request and execution
  machinery and default integration composition. Content, Commerce, Semantic, Search and generated
  publication keep their own operations, fixtures and disclosure decisions.

## Dependencies

Native Auth and Access use Kernel commands, routed storage, ordinary grant routes and resource
declarations. They supply authentication, authorization, creation grants, membership and lifecycle
interfaces to product modules. Batched viewer-action advice uses a request-bounded repeatable-read
snapshot. The mounted resource owner decides disclosure and checks authority again at execution.

## Acceptance

Choose the relevant [credential and delegation checks](accounts.capabilities.md),
[resource permissions](accounts/authority.md) or [preference and erasure checks](accounts/lifecycle.md).
Run denial, replay, revocation, lifecycle and unavailable-dependency cases through the real boundaries.
[Post-seed API capture](accounts/walk-evidence.md#post-seed-api-capture) covers the three independent
recovery, replacement and revocation paths. Mounted journeys require separate observations.

Use [verification](../development/verification.md) for evidence selection. Record source, exposure,
execution, browser review and promotion separately. Completion requires scoped outcomes on `main`
with workspace, native and growth evidence covering the promoted revision.

## External conditions

Production identity, mail and abuse prevention use the supported integrations. Keep private deployment
values outside Git. Deterministic acceptance uses isolated fixtures and can proceed without production provisioning.
