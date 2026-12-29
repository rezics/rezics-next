# Platform ownership

Platform owns the durable identity used by [Account](../../docs/capabilities/accounts/README.md), the Global governance
bootstrap, the authoritative ledger of direct product grants and the decisions on hosted Vault entry.
Auth owns credentials, sessions and factor evidence in its own store. The issuer mounts native Access
commands in process. Only the authenticated private listener exposes a Vault admission decision to other
products. A claim, a role in Main or a cached token cannot manufacture a product grant.

Account and Platform have separate release artifacts over **one** Platform authority. All mutations
use the native Access command, including its history, partition fence, receipt and idempotency key.
The shared command adapter currently lives in services/kernel. Its source location confers no ownership
on Main. The hosted Vault databases store ciphertext, pairing state and revocable device sessions.
Neither Main nor Vault has a login to the identity database. Platform cannot decrypt a user's Vault.

## Persistence

Use the dedicated platform database for Account workflows, Platform admission and governor commands.
The account database contains Auth. The kernel database belongs to the still-closed Main service.
Keep separate owners, connection permissions and backups. Do not point Main at Platform or run a second
governance bootstrap on Main.

[Shared DDL](db/shared.txt) selects the partition, Application Data, shared Core and Access baselines,
bindings and publishing grants. Even an [Account self read](../kernel/src/access/permission-self-read.sql)
filters out scoped publishing assignments. When a shared query needs new DDL, list it explicitly and
[exercise the query on Platform alone](../kernel/test/modules.test.ts). Keep Main-only files out of this list.

The [Platform baseline](db/migrations/) owns the installation marker,
the fixed Global anchor, local discovery hooks and recovery rules. The two application-data tables preserve
the account lifecycle erasure transaction. No catalogue, Library, Search or Content deployment is
required. Account's direct discovery census remains local. Main's search registration triggers and
public projection remain outside the issuer. Run the [release procedure](../../tools/release/README.md)
for storage changes and validate old readers, writers, authorization and revocation before promotion.

When adding a product, define its client identity, exact scopes, admission policy, revocation behavior,
service credentials and protocol capabilities. Protected resources remain subject to that product's
own resource checks. A private Platform outage must deny fresh approvals and remote disclosure.
Local encrypted data stays usable offline.

## Future Main admission

Main remains closed. Before its first deployment, bind its resource checks to authoritative Platform
account state, delegation and lifecycle fences. A replicated profile is insufficient for positive
authorization. Hand off changes idempotently by partition and checkpoint, verify erasure propagation,
and preserve the final authority check through a resource mutation. Test a Main outage and Main-only
schema maintenance while signing in and entering Vault. Keep the issuer independent of Main availability.
