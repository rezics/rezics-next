# Vault client SDK

Use [trusted host status](../../docs/vault.md#trusted-host-status) to decide whether to wait
or return control to the person using Vault. The [client](src/client.ts) and its snapshots
stay in the authorized host. [Vault behavior](../../docs/vault.md) · [Acceptance](../../docs/areas/vault.md)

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

For example, after an explicit offline unlock in a paused session with a visible vault,
the host can keep local browsing available and route account review to Vault.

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
provider operations. Keep those methods and the raw snapshot out of status consumers.
