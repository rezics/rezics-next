# Vault client SDK

Use [trusted host status](#trusted-host-status) to decide whether to wait or return control
to the person using Vault. Keep the [client](src/client.ts) and its snapshots in the
[authorized host](../../docs/capabilities/vault.md#trusted-host-status).

[Vault behavior](../../docs/capabilities/vault.md) · [Acceptance](../../docs/areas/vault.md)

## Observe an existing session

Import the pure [projection](src/status.ts) through [`@rezics/vault/view`](src/view.ts).
The host can read once with `vaultStatus(client.snapshot())`. For an ongoing decision,
subscribe before the first read and unsubscribe when the host leaves the session.

```ts
import type { Client } from '@rezics/vault';
import { vaultStatus, type VaultStatus } from '@rezics/vault/view';

function observe(client: Pick<Client, 'snapshot' | 'subscribe'>, update: (status: VaultStatus) => void) {
  const refresh = () => update(vaultStatus(client.snapshot()));
  const stop = client.subscribe(refresh);
  refresh();
  return stop;
}
```

After an explicit offline unlock, local browsing can resume while sync stays paused.
In this example, direct the person to Vault for account review.

```json
{ "local": "open", "canBrowse": true, "sync": "account-paused", "next": "check-account" }
```

Keep the callback synchronous and local. Recompute on each notification, including lock
and profile switches. Two profiles can have identical status. Discard prior decisions
when the underlying session changes. The projection reads a fixed number of fields
and only the length of the visible vault list. It opens no storage, worker or connection.

The [app](../../apps/vault/src/main.tsx) owns client startup and the
[manager](../../apps/vault/src/session.tsx) owns the interactive session. Creating a
client just to inspect status can open storage and start account or device work.
The full SDK also offers item and history reads, edits, sharing, backup, recovery and
provider operations. A snapshot can include account identities, entry summaries, recovery
requests and error text even when no item is open. Give a local status consumer only the
four fields returned by `vaultStatus`.

## Trusted host status

- `local` identifies startup, setup, a locked profile, an open profile or a delegated session.
- `canBrowse` means the current session already has at least one visible local vault.
  A delegated session stays within its existing scope. With no visible vaults, a pending
  first download calls for `wait`. Once the download finishes, an empty profile calls for `review-vaults`.
- `sync` reports the client's last sync state, or `unknown` before startup or for an
  unrecognized state. A locked device can receive ciphertext.
- `next` gives one suggested step. Read status again after it. For example, a locked
  independent profile with a local password can report `locked`, `false`, `synced` and `unlock`.

| `next` | Host response |
| --- | --- |
| `wait` | Observe the next client notification. Allow cancellation. If progress stops, review Sync in Vault. |
| `setup`, `sign-in`, `check-account` | Let the person [choose protection or check the paired account](../../apps/vault/profiles.md). Keep edits with the original profile. |
| `unlock`, `recover`, `device-approval` | Return to [Vault's unlock or recovery flow](../../apps/vault/recovery.md). Leave verification and code comparison there. |
| `reconnect`, `review-sync` | Wait for connectivity or inspect Sync in Vault. Local browsing can continue where available. |
| `review-unsent`, `review-password` | Let the person review isolated edits or [competing password changes](../../docs/capabilities/vault.md#master-passwords-across-devices) in Vault. |
| `review-vaults` | No local vault is visible. Review the profile and its vaults before choosing what to create or connect. |
| `none` | No follow-up is indicated by this snapshot. |

Keep [provider verification](../../apps/vault/PROVIDERS.md), [site consent](../../apps/vault/AUTOFILL.md)
and recovery decisions in their original flows.
