import type { AccessClient } from '../request/access.ts';
import { authoritativeTimeValue, CommandUnavailableError, type AuthoritativeTime } from '../command/command.ts';
import { routeOf, partitionOf } from '../route/route.ts';
import { readPartition } from '../partition/partition.ts';
import read from './member-count-read.sql';

export type RealmMemberCount = Readonly<{ count: number; version: string }>;

/** Native same-home source data only. The caller owns current Realm disclosure. */
export function readRealmMemberCount(
  client: AccessClient,
  input: Readonly<{ realmId: string; at: AuthoritativeTime }>,
): Promise<RealmMemberCount | null> {
  const route = routeOf(input.realmId);
  if (route === null) throw new TypeError('Invalid Realm member count key');
  const at = authoritativeTimeValue(input.at);
  const partitionNo = partitionOf(route);
  return readPartition(client, partitionNo)
    .then((partition) => {
      if (!partition) throw new CommandUnavailableError('contention', partitionNo);
      if (partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo, partition.movedTo);
      if (partition.writeState !== 'active') throw new CommandUnavailableError('fenced', partitionNo);
      return read.run(client, { route, realm_id: input.realmId, at });
    })
    .then((row) => {
      if (!row) return null;
      if (
        typeof row.version !== 'string' ||
        row.version.length > 19 ||
        !/^(0|[1-9][0-9]*)$/.test(row.version) ||
        BigInt(row.version) > 9223372036854775807n
      )
        throw new TypeError('Invalid Realm member count version');
      const count = Number(row.count);
      if (
        typeof row.count !== 'string' ||
        row.count.length > 16 ||
        !/^(0|[1-9][0-9]*)$/.test(row.count) ||
        !Number.isSafeInteger(count) ||
        count < 0
      )
        throw new TypeError('Invalid Realm member count');
      return { count, version: row.version };
    });
}
