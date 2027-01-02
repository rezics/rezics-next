import { directorySelectionLimit, isDirectoryAppId } from '@rezics/auth-contract';
import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { RealmAppPage } from '../realm-app-directory-data';

const uuid = v.pipe(v.string(), v.uuid());
export const realmAppSelection = v.pipe(
  v.array(v.custom<string>(isDirectoryAppId)),
  v.maxLength(directorySelectionLimit),
  v.check((ids) => new Set(ids).size === ids.length),
);
export const realmAppsCommand = v.strictObject({
  realmId: uuid,
  subject: uuid,
  head: uuid,
  key: uuid,
  appIds: realmAppSelection,
});

export type RealmAppsCommand = v.InferOutput<typeof realmAppsCommand>;
export type RealmAppsResult =
  | { kind: 'saved'; head: string }
  | { kind: 'denied' | 'conflict' | 'invalid' | 'unavailable' | 'unknown' };

export function sameApps(before: string[], after: string[]) {
  return before.length === after.length && before.every((id, index) => id === after[index]);
}

const denied = (status: number) => status === 401 || status === 403 || status === 404;

export async function changeRealmApps(
  client: KernelClient,
  command: RealmAppsCommand,
  resolve: (input: { appIds: string[] }) => Promise<RealmAppPage>,
): Promise<RealmAppsResult> {
  const { realmId, head, key, appIds } = command;
  const route = client.realms({ realmId });
  let replayHead: string | undefined;
  try {
    // Only the native snapshot can establish which delisted IDs may be retained.
    const read = await route.get({ fetch: { cache: 'no-store' } });
    if (denied(read.status)) return { kind: 'denied' };
    const realm = read.data?.realm;
    if (
      read.status !== 200 ||
      read.error ||
      !realm ||
      realm.realmId !== realmId ||
      (realm.appIds !== undefined && !v.is(realmAppSelection, realm.appIds))
    )
      return { kind: 'unavailable' };
    if (realm.state !== 'active' || realm.ownershipState === 'orphaned' || realm.governanceReadOnly)
      return { kind: 'denied' };
    const current = realm.appIds ?? [];
    // A lost acknowledgement can leave the requested order at a newer head. Only Kernel
    // can confirm the original receipt, under current management authority and the original If-Match.
    if (realm.headRevisionId !== head) {
      if (!sameApps(current, appIds)) return { kind: 'conflict' };
      replayHead = realm.headRevisionId;
    }
    const added = appIds.filter((id) => !current.includes(id));
    if (added.length) {
      const page = await resolve({ appIds: added });
      if (
        !sameApps(
          added,
          page.apps.map((app) => app.app_id),
        )
      )
        return { kind: 'invalid' };
    }
  } catch {
    return { kind: 'unavailable' };
  }

  try {
    const result = await route.patch(
      { appIds },
      {
        headers: { 'if-match': JSON.stringify(head), 'idempotency-key': JSON.stringify(key) },
      },
    );
    if (denied(result.status)) return { kind: 'denied' };
    if (result.status === 409 || result.status === 412) return { kind: 'conflict' };
    if (result.status === 400 || result.status === 422) return { kind: 'invalid' };
    const saved = result.data?.realm;
    if (
      result.status !== 200 ||
      result.error ||
      !saved ||
      saved.realmId !== realmId ||
      !v.is(uuid, saved.headRevisionId) ||
      saved.headRevisionId === head ||
      !sameApps(appIds, saved.appIds ?? [])
    )
      return { kind: 'unknown' };
    if (replayHead && saved.headRevisionId !== replayHead) return { kind: 'conflict' };
    return { kind: 'saved', head: saved.headRevisionId };
  } catch {
    return { kind: 'unknown' };
  }
}
