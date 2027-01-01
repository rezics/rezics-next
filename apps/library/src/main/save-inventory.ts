import { createKernelClient, listPrivateFiles, deletePrivateFile, type PrivateFileList } from '@rezics/client';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { trashProjection } from '../shared/saves-cloud';
import type { AccountStorage } from '../shared/save-inventory';
import type { CloudContext } from './cloud-context';

type Inventory = { id: string; owner: string; list: PrivateFileList };

/** The private file store outlives profile labels and local installations. */
export function accountStorage(
  ctx: Pick<CloudContext, 'catalogUrl' | 'tasks' | 'authorize'>,
  fetcher: typeof fetch = fetch,
) {
  let inventory: Inventory | undefined;
  let latest = 0;
  const origin = new URL(ctx.catalogUrl).origin;
  async function inspect(write = false) {
    const grant = await ctx.authorize(write ? ['private_file:read', 'private_file:write'] : ['private_file:read']);
    const client = createKernelClient(origin, { fetch: grant.signedFetch(fetcher) });
    const list = await listPrivateFiles(client, grant.accountId, grant.signal);
    grant.signal.throwIfAborted();
    return { grant, client, list };
  }

  const handlers: AccountStorage = {
    async inspectAccountStorage() {
      inventory = undefined;
      const request = ++latest;
      const { grant, list } = await inspect();
      const review = randomUUID();
      if (request === latest) inventory = { owner: grant.accountId, id: review, list };
      return { ...list, review };
    },
    async removeAccountSave(review, snapshotId) {
      const prior = inventory;
      const snapshot = prior?.list.snapshots.find((row) => row.snapshotId === snapshotId);
      if (!prior || prior.id !== review || !snapshot) throw new Error('Review the current account backups.');
      inventory = undefined;
      const { grant, client, list } = await inspect(true);
      const current = list.snapshots.find((row) => row.snapshotId === snapshotId);
      if (
        prior.owner !== grant.accountId ||
        !isDeepStrictEqual(current, snapshot) ||
        !isDeepStrictEqual(trashProjection(prior.list, snapshot.bytes), trashProjection(list, snapshot.bytes))
      )
        throw new Error('The backup changed. Review the account backups again.');
      await ctx.tasks.run({ kind: 'sync', signal: grant.signal }, async ({ signal, commit }) => {
        commit();
        await deletePrivateFile(client, grant.accountId, snapshotId, signal);
      });
    },
  };
  return { handlers };
}
