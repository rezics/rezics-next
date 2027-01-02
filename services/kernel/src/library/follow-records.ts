import { resourceKey } from '@rezics/operations/resource';
import { limit, orderBy, where } from 'reylo';
import { systemClock } from '../clock.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { RECORD_WINDOW, recordWindow, type RecordSelection } from '../tokens/record-window.ts';
import { readPublicViews } from './access-port.ts';
import { withFollowCountReadConnection } from './adapters/follow-count-observation.ts';
import { followAccountTargets } from './follow-contribution.ts';
import { admitPrivateFollowRead } from './follow-read-admission.ts';
import { fullView } from './views.ts';
import records from './follow-records.sql';

type Dependencies = Parameters<typeof fullView>[0] & {
  followTargets?: readonly import('./contract/index.ts').NativeFollowTargetAdapter[];
};

export async function listFollowRecords(
  deps: Dependencies,
  actor: Actor,
  query: RecordSelection,
  deadline: number,
  publicAccount?: string,
) {
  const viewer = actor.kind === 'account' ? actor.accountId : null;
  const accountId = publicAccount ?? viewer;
  if (!accountId) throw new ProblemError('authentication_required');
  const route = routeOf(accountId);
  if (route === null) throw new ProblemError('not_found');
  const isPublic = publicAccount !== undefined;
  if (!isPublic && (actor.kind !== 'account' || !actor.scopes.includes('follow:list')))
    throw new ProblemError('forbidden');

  const admit = async () => {
    if (!isPublic) return (await admitPrivateFollowRead(deps.pool, actor, deadline)).epoch;
    return withFollowCountReadConnection(deps.pool, deadline, async (client) => {
      const partition = await readPartition(client, partitionOf(route));
      if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
        throw new ProblemError('partition_unavailable');
      const flags = await readPublicViews(client, [accountId]);
      if (!flags.get(accountId)?.collections) throw new ProblemError('not_found');
      return partition.epoch;
    });
  };

  const epoch = await admit();
  const audience = isPublic ? 'public' : query.audience;
  const page = await recordWindow(
    deps.tokens,
    (deps.clock ?? systemClock)(),
    isPublic ? 'GET /v1/publicFollowRecords' : 'GET /v1/followRecords',
    viewer,
    accountId,
    isPublic ? { ...query, audience: 'public' } : query,
    epoch,
    (after) => {
      const order = orderBy`${records.$savedAt} DESC, ${records.$id} DESC`;
      const take = limit(RECORD_WINDOW + 1);
      const statement =
        after && audience
          ? records.extend(
              where`${records.$audience} = ${audience}::text AND (${records.$savedAt}, ${records.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`,
              order,
              take,
            )
          : after
            ? records.extend(
                where`(${records.$savedAt}, ${records.$id}) < (${after.savedAt}::timestamptz, ${after.id}::uuid)`,
                order,
                take,
              )
            : audience
              ? records.extend(where`${records.$audience} = ${audience}::text`, order, take)
              : records.extend(order, take);
      return withFollowCountReadConnection(deps.pool, deadline, (client) =>
        nativeSourceQuery(client, statement, { route, account_id: accountId }),
      );
    },
  );
  const { rows } = await fullView(
    deps,
    actor,
    'FULL',
    {
      rows: page.page.map((row) => ({ targetId: row.id, targetType: row.targetType })),
    },
    {
      deadline,
      withholdChangedSource: true,
      publicFollowRecords: isPublic,
      ...(deps.followTargets ? { nativeFollowTargets: deps.followTargets } : {}),
    },
  );
  const accounts = await followAccountTargets(
    deps.pool,
    rows.map(({ target }, index) => ({ target: target ?? null, accountKind: page.page[index]!.accountKind })),
    deadline,
  );
  const key = (row: { targetType: string; id: string }) => resourceKey({ family: row.targetType, id: row.id });
  const current = isPublic ? new Map((await page.refresh()).map((row) => [key(row), row.transactionId])) : null;
  if (epoch !== (await admit())) throw new ProblemError('partition_unavailable');
  const entries = page.page.flatMap((row, index) => {
    const { target, destination } = rows[index]!;
    const category = destination?.kind === 'realm_category' ? destination : undefined;
    const account = accounts[index];
    const available =
      target &&
      (!row.accountKind || account) &&
      (row.targetType === 'subject' || target.id === row.id) &&
      (row.targetType !== 'realm_category' || category);
    const link = available
      ? {
          resourceKind: row.targetType,
          resourceId: target.id,
          title: account
            ? account.displayName?.trim() || (account.handle ? '@' + account.handle : null)
            : typeof target.label === 'string'
              ? target.label
              : (target.label?.value ?? null),
          ...(category ? { category: category.category, realmId: category.realmId } : {}),
        }
      : null;
    if (current && (current.get(key(row)) !== row.transactionId || !link)) return [];
    return [
      {
        ...(isPublic
          ? {}
          : {
              id: row.id,
              transactionId: row.transactionId,
              audience: row.audience === 'public' ? ('public' as const) : ('private' as const),
            }),
        target: link,
      },
    ];
  });
  return { entries, next: page.next };
}
