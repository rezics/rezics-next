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

### Ordering a progress save and suspension

For a direct reader's scalar progress update across the two stores, the irrevocable Platform decision
is the commit point. This is the required behavior for split admission. The current local command
alone cannot provide it.

1. Main must durably lock the exact result before requesting a decision. Bind the actor, client,
   operation, idempotency key, source revision, result and effects to one attempt. Keep it invisible.
   An intent to rerun the command later is insufficient.
2. Platform must order that attempt's final authority check and single durable decision against
   [suspension](../kernel/src/access/accounts-contract.md#suspend-or-reinstate-access).
   Suspension never waits for Main. If suspension wins, reject the save and discard its preparation.
   If commit wins, Main may finish only that locked result, once, even after a restart.
3. Resolve a lost reply against the same decision. A timeout grants neither commit nor rollback.
   Withhold affected reads and conflicting work while unresolved. After suspension deny access,
   including the original response and receipt replay. Check disclosure again after local completion.

Exercise both orders, loss of the decision reply and duplicate recovery. Reconcile decided effects
before completing erasure or reopening a restored store. This rule does not authorize a new effect
after deletion, a delegated save or a positive decision based on a replica.
