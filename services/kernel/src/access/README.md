# Access

Use this guide when an action fails, a reader sees unexpected data, or an account change must
take effect across services. [Accounts](../../../../docs/capabilities/accounts/README.md) describes the product.
These contracts define what Kernel must prove before serving a request or committing work.

## Policy boundary

1. Resolve the authenticated actor and any principal. [Auth](../../../auth/README.md) owns the credential.
   [Access](authentication-contract.md) enforces floors, session revocation and operator fences.
2. Name the action, current resource, client scopes and authoritative time. [Prepare the facts](permission.ts),
   apply the [policy](authorization-contract.md) and check the [command](command-admission.ts) again at commit.
   Retry unavailable work with fresh evidence. Never convert an unavailable check into permission.
3. Have the resource owner validate the actual data it will disclose. A listed candidate, viewer action,
   old command receipt or signed cursor cannot replace a current resource check.

When a Global grant appears to override a local denial, inspect the [installed grant](authorization-contract.md#installed-global-grant-review)
and [governance action list](authorization-contract.md#platform-governance-reach). [Restoring a Realm](authorization-contract.md#restore-a-realm)
also depends on who removed it and under which role.

## Find the owner

| Change or investigation | Start here |
| --- | --- |
| Add an action, admission check or native binding | [Composition and registries](composition-contract.md) and [Bearer work](authentication-work.md) |
| Trace a role assignment or a scheduled change | [Current and historical role keys](roles-contract.md) |
| Grant access to a Book, a Post or a protected edition | [Publication, benefits and read authority](publishing-contract.md) |
| Start an organization, approve work or resume a committed operation | [Creation and continuations](creation-contract.md) |
| Find accounts a person operates or inspect staff activity | [Private management reads](management-contract.md) |
| Investigate suspension, reinstatement, agent synchronization or replay | [Lifecycle review](accounts-contract.md) |
| Verify or reverse an agent identity | [Verification decisions and recovery](agent-verification-contract.md) |
| Resolve a handle, profile, contribution or organization speaker | [Identity disclosure](identity-contract.md) and [Search discovery](account-discovery-contract.md) |
| Change a Realm relationship, lift a ban or claim ownership | [Membership and succession](memberships-contract.md) |
| Save a shelf, feed, notification setting or reading preference | [Private preferences](preferences-contract.md) |

## Follow deletion to the last copy

Start with the [platform deletion policy](../../../../docs/capabilities/accounts/deletion.md) and the
[barrier and status reader](erasure-contract.md). A terminal account cannot be reopened by an expired cleanup
continuation. If status is pending, inspect the [affected stores](retention-contract.md) and
[blocked native work](cleanup-contract.md). An exhausted page or completed local phase alone cannot close
the participant.

- [Auth obligations](auth-erasure-contract.md) cover sessions, credential evidence and receiving controls.
- [Shared history](history-contract.md) covers receipts, events, durable work and original producers.
- For a verified agent, trace [the original association](identity-custody-contract.md) before
  [retiring verification evidence](verification-erasure-contract.md).
- [Commerce and Library copies](live-copies-contract.md) require their own business records and consumer proofs.

## Check the work bound

Find the operation and cited case in the [cost table](cost-contract.md#cost). For the derivation, use
[permission and command costs](permission-costs-contract.md) or [account, membership and operator costs](account-costs-contract.md).
For cleanup, include the discovery, receiving and blocked paths of each participant above.
