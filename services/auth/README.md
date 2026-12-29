# Auth account effects

`@rezics/auth` owns credentials, Better Auth sessions, registered clients, consent and signing
keys in a separate PostgreSQL database. [Access](../kernel/src/access/README.md) owns the public
`account_id`, account state, operator relationships and resource authorization. Auth uses trusted
ports to read those facts. It never queries Kernel account tables or maintains its own account profile.

[Accounts](../../docs/capabilities/accounts/README.md) defines the product. [Account pages](../../apps/auth/README.md)
own private browser state. [The shared contract](../../packages/auth-contract/README.md) sets the
wire types and receiving limits for both sides.

## Set up an issuer

Start with [local setup](../../docs/development/local-stack.md) and [platform gates](../../docs/capabilities/accounts/access.md#platform-gates).
A local persona or catalogue grants no production authority. Use [configuration and host assembly](configuration.md)
for database setup, keys, bindings and focused checks. The [production host](production.md) serves login,
registration, recovery and the optional Website and Vault clients.

Expose the [issuer handler](protocol.md#public-http-contract) through the configured origin. The
[Kernel verification contract](protocol.md#kernel-claim-and-verification-contract) covers signed tokens.
Only an assignment created by the principal and verified for the authenticated actor can supply
`requested_by`. Refuse caller-supplied `act`. This service does not implement CIBA or token exchange.

## Choose the request path

| Task | Follow the contract |
| --- | --- |
| Register an account or resume a command after a restart | [Workflows, handle publication and durable receipts](workflows.md) |
| Sign in, change an email or end a session | [Credential freshness and session revocation](sign-in.md) |
| Recover access | [Delivery and token consumption](recovery.md) or [device loss](workflows.md#restore-a-protected-account) |
| Load account identity, a Security inventory, a download or activity | [Private reads](private-reads.md) |
| Apply a protected change | [Trusted effects and approval ordering](effects.md) |
| Rename an account, change members, transfer an operator or confirm deletion | [Account management](management.md) |
| Create or open an automated account or manage publishing credentials | [Automation](automation.md) |
| Verify a grant or invalidate a Collection Kind decision | [Current consent](consent.md) |

For client-specific work, choose [Website and Vault](website.md), [Launcher and CLI device authorization](device-authorization.md)
or [Sign in with REZICS](connect.md). Use the [application review procedure](review-apps.md) for publication decisions.

## Follow the data after a write

1. Check which [metadata](src/metadata-privacy-contract.md) may be stored and which [original parties](parties.md)
   the producer records. The person supplying authority may be different from the credential subject.
2. Check [diagnostics](diagnostics.md) and [external custody](src/external-custody-contract.md) before disclosing
   a value to a logger, mail service or other receiver.
3. For a pending deletion, inspect the [native consumer and workflow copy](erasure.md) and its
   [Access evidence](../kernel/src/access/auth-erasure-contract.md). [History retention](retention.md) respects the same
   live consumers. A local cleanup result alone cannot close the participant.
4. After restoring from a backup, keep admission closed until the [restore checks](restore.md) succeed.

## Account for work

Find the entry point in the [cost table](cost-contract.md#cost). The [work bounds](work-bounds.md)
explain units, exclusions, session revocation and consent fanout. Include Access reads and durable steps
where they belong to the actual path.
