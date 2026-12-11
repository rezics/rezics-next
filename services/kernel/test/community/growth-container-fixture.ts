import { expect } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createKernel } from '../../src/http/kernel.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createNativeContentSystemWithWriteRateOverrides } from '../content/support/native-system.ts';
import { HIGH_RATE_OVERRIDES, seedGovernanceAuthority } from '../content/support/disclosure-fixtures.ts';
import type { ContentCredential } from '../content/support/system.ts';
import { configureTestReceiptKeys, testReceiptKeys } from '../support/receipt-keys.ts';
import { checkGrowth, openGrowthDatabase, seed, type Population } from '../support/growth.ts';

export const scales = [256, 1024, 4096] as const;
export const axes = ['population', 'history'] as const;
export type Axis = (typeof axes)[number];
export type Community = {
  realm: { realmId: string; headRevisionId: string; contextId: string };
};

/** A separate native fixture, leaving the Home driver's population and composition intact. */
export async function containerGrowthFixture() {
  const system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl: process.env.DATABASE_URL! },
    HIGH_RATE_OVERRIDES,
  );
  const db = await openGrowthDatabase(system.database.pool.options.connectionString!);
  configureTestReceiptKeys(db.pool);
  const owner = system.actors.other;
  const outsider = system.actors.author;
  await bootstrapRelease(db.pool, bundledRelease);
  await seedGovernanceAuthority(db.admin, 0, GLOBAL_CONTEXT, owner.actor.accountId, ['context:create']);
  // Every request and its Access/source reads use the shared observer's pool.
  const kernel = createKernel({
    pool: db.pool,
    access: system.access,
    routeKey: system.routeKey,
    tokens: system.tokenKeys,
    receiptKeys: testReceiptKeys(),
    writeRate: createWriteRateLimiter({
      secret: crypto.randomUUID() + crypto.randomUUID(),
      overrides: HIGH_RATE_OVERRIDES,
    }),
    ratePeer: () => '127.0.0.1',
  });
  async function call<T>(
    method: string,
    path: string,
    status: number,
    actor: ContentCredential | null = owner,
    body?: unknown,
    head?: string,
  ): Promise<T> {
    const response = await kernel.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          ...(actor ? { authorization: `Bearer ${actor.bearer}` } : {}),
          ...(method === 'GET' ? {} : { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          ...(head === undefined ? {} : { 'if-match': JSON.stringify(head) }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
    const value: unknown = await response.json();
    expect({ status: response.status, value }).toMatchObject({ status });
    return value as T;
  }
  async function community(visibility: 'public' | 'protected' = 'public'): Promise<Community> {
    const { context } = await call<{ context: { id: string } }>('POST', '/v1/contexts', 201, owner, {
      labels: { en: 'Independent growth Context' },
    });
    const { realm } = await call<{ realm: Community['realm'] }>('POST', '/v1/realms', 201, owner, {
      contextId: context.id,
      visibility,
      title: 'Fixed growth Realm',
    });
    return { realm };
  }
  async function measure(
    name: string,
    selected: Community,
    axis: Axis,
    operation: () => Promise<unknown>,
    additionalGrowth?: (scale: number, previous: number) => Promise<void>,
    options: { prepare?: () => Promise<void>; warmup?: () => Promise<void>; requireCommunity?: boolean } = {},
  ) {
    const route = routeOf(selected.realm.realmId)!;
    const actor = owner.actor.accountId;
    const at = '2020-01-01T00:00:00.000Z';
    const seriesId = crypto.randomUUID();
    let positionBase = Number(
      (await db.admin.query('SELECT position FROM core.partition WHERE partition_no=$1', [partitionOf(route)])).rows[0]
        .position,
    );
    const population: Population = {
      name: `${name}-${axis}-${selected.realm.realmId}`,
      hotPartition: partitionOf(route),
      hotShare: 1,
      rows: ({ route: neighbourRoute, ordinal }) => {
        const rowRoute = axis === 'history' ? route : neighbourRoute;
        const realmId = axis === 'history' ? selected.realm.realmId : newId(rowRoute);
        const realmRevisions = Array.from({ length: 8 }, () => newId(rowRoute));
        const transactionId = crypto.randomUUID();
        const position = positionBase + ordinal * 100 + 1;
        const response = { realmId, revisionId: realmRevisions.at(-1) };
        return {
          ...(axis === 'population'
            ? {
                'access.resource_role_grant': [
                  {
                    route: rowRoute,
                    resource_id: realmId,
                    subject_kind: 'identity',
                    subject_id: actor,
                    grant_role: 'community.realm.owner',
                    valid: '(,)',
                    transaction_id: transactionId,
                  },
                ],
                'community.realm': [
                  {
                    route: rowRoute,
                    realm_id: realmId,
                    state: 'active',
                    visibility: 'protected',
                    context_id: GLOBAL_CONTEXT,
                    head_revision_id: realmRevisions.at(-1),
                    created_at: at,
                    creator: actor,
                  },
                ],
              }
            : {}),
          'core.receipt': [
            {
              partition_no: partitionOf(route),
              principal_kind: 'account',
              principal_id: actor,
              command_kind: 'community.realm.update',
              idempotency_key: `${seriesId}-${ordinal}`,
              request_digest: Buffer.alloc(32),
              epoch: 1,
              position,
              transaction_id: transactionId,
              response,
            },
          ],
          'core.outbox': [
            {
              partition_no: partitionOf(route),
              position,
              event_seq: 0,
              event_count: 1,
              epoch: 1,
              id: crypto.randomUUID(),
              type: 'com.rezics.community.realm.updated.v1',
              subject: realmId,
              data: response,
            },
          ],
          'editorial.write_basis': [
            {
              partition_no: partitionOf(route),
              transaction_id: transactionId,
              epoch: 1,
              position,
              principal_kind: 'account',
              principal_id: actor,
              client_id: owner.actor.clientId,
              requested_by: null,
              recorded_at: at,
            },
          ],
          'community.realm_revision': realmRevisions.map((revision_id, index) => ({
            route: rowRoute,
            realm_id: realmId,
            revision_id,
            predecessor: index ? realmRevisions[index - 1] : null,
            title: 'Retained Realm revision',
            summary: '',
            visibility: 'protected',
            context_id: GLOBAL_CONTEXT,
            created_at: at,
            author: actor,
          })),
        };
      },
      async finish(admin) {
        await admin.query(
          'UPDATE core.partition SET position=(SELECT max(position) FROM core.outbox WHERE partition_no=$1) WHERE partition_no=$1',
          [partitionOf(route)],
        );
      },
    };
    const report = await checkGrowth(db, {
      name: `${name} ${axis}`,
      scales,
      bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
      async grow(_database, scale, previous) {
        // Additional native history writes may advance this home between scales.
        positionBase =
          Number(
            (await db.admin.query('SELECT position FROM core.partition WHERE partition_no=$1', [partitionOf(route)]))
              .rows[0].position,
          ) -
          previous * 100;
        await seed(db, population, { from: previous, to: scale });
        await additionalGrowth?.(scale, previous);
        // Count persisted data and fence the selected heads independently of the seed loop.
        const count = await db.admin.query<{ count: number }>(
          axis === 'history'
            ? 'SELECT count(*)::integer AS count FROM community.realm_revision WHERE route=$1 AND realm_id=$2'
            : 'SELECT count(*)::integer AS count FROM community.realm WHERE route BETWEEN $1 AND $1+15 AND realm_id<>$2',
          [axis === 'history' ? route : partitionOf(route) * 16, selected.realm.realmId],
        );
        expect(count.rows[0]!.count).toBeGreaterThanOrEqual(axis === 'history' ? scale * 8 : scale);
        const current = await db.admin.query(
          'SELECT head_revision_id FROM community.realm WHERE route=$1 AND realm_id=$2',
          [route, selected.realm.realmId],
        );
        expect(current.rows).toEqual([{ head_revision_id: selected.realm.headRevisionId }]);
      },
      ...(options.prepare === undefined ? {} : { prepare: async () => options.prepare!() }),
      ...(options.warmup === undefined ? {} : { warmup: async () => options.warmup!() }),
      operation,
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
    expect(new Set(report.samples.map(({ cost }) => cost.statements)).size).toBe(1);
    for (const { cost } of report.samples) {
      const community = Object.entries(cost.relations ?? {}).filter(([name]) => name.startsWith('community.'));
      if (options.requireCommunity !== false) expect(community.length).toBeGreaterThan(0);
      for (const [, relation] of community) expect(relation.sequentialScans).toBe(0);
    }
    return report;
  }
  return {
    system,
    db,
    owner,
    outsider,
    call,
    community,
    measure,
    async close() {
      await db.close();
      await system.close();
    },
  };
}
export type ContainerGrowthFixture = Awaited<ReturnType<typeof containerGrowthFixture>>;
