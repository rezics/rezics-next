import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { subjectListingSource } from '../../src/library/listing-counts.ts';
import { newId } from '../../src/route/route.ts';
import { advanceDiscovery } from '../../src/search/generations.ts';
import { SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const accountRoute = 51;

test('ordinary Discovery admits only an untouched marked primary at the exact settled birth cut', async () => {
  const db = await openIsolatedDatabase();
  const pool = new Pool({ connectionString: db.url, max: 4 });
  const writer = await pool.connect();
  const account = newId(accountRoute);
  const late = (locator: string) =>
    pool.query("INSERT INTO access.erasure_late_item(route,account_id,participant,locator) VALUES($1,$2,'search',$3)", [
      accountRoute,
      account,
      locator,
    ]);
  try {
    await pool.query(
      "INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','deleted',$2)",
      [accountRoute, account],
    );
    await pool.query(
      "INSERT INTO access.erasure(route,account_id,version,at,completed_at) VALUES($1,$2,1,now()-interval '3 days',now())",
      [accountRoute, account],
    );
    const run = async (
      name: string,
      arm: {
        lostPut?: boolean;
        sequence?: number;
        wrongBirth?: boolean;
        duringStats?: (allocation: { prefix: string; indexUuid: string }) => Promise<unknown>;
      } = {},
    ) => {
      const prefix = name + '-';
      const index = prefix + 'discovery-g1';
      const incarnation = randomUUID();
      const indexUuid = randomUUID();
      let meta: Record<string, unknown> | undefined;
      let statsCalls = 0;
      const search: OpenSearch = {
        async request<T>(method: string, path: string, body?: unknown) {
          if (method === 'PUT') {
            expect(path).toBe('/' + index);
            meta = (body as { mappings: { _meta: Record<string, unknown> } }).mappings._meta;
            const {
              rows: [intent],
            } = await pool.query<{ attempt: string }>(
              'SELECT attempt FROM search.discovery_rank_birth WHERE prefix=$1 AND generation=1',
              [prefix],
            );
            expect(meta.book_rank_birth).toBe(intent?.attempt);
            if (arm.lostPut) throw new SearchUnavailableError('Lost create response');
            return { status: 200, body: { acknowledged: true } as T };
          }
          if (path === '/' + index) {
            if (!meta) return { status: 404, body: {} as T };
            return {
              status: 200,
              body: {
                [index]: {
                  settings: { index: { uuid: indexUuid, number_of_shards: '1', number_of_replicas: '0' } },
                  mappings: { _meta: { ...meta, ...(arm.wrongBirth && { book_rank_birth: randomUUID() }) } },
                },
              } as T,
            };
          }
          expect(path).toBe('/' + index + '/_stats/docs');
          statsCalls++;
          await arm.duringStats?.({ prefix, indexUuid });
          const sequence = arm.sequence ?? -1;
          return {
            status: 200,
            body: {
              _shards: { total: 1, successful: 1, failed: 0 },
              indices: {
                [index]: {
                  uuid: indexUuid,
                  shards: {
                    0: [
                      {
                        routing: { primary: true, node: 'native-node', state: 'STARTED', relocating_node: null },
                        commit: { user_data: { history_uuid: 'native-history' } },
                        retention_leases: { primary_term: 1 },
                        docs: { count: 0, deleted: 0 },
                        seq_no: { max_seq_no: sequence, local_checkpoint: sequence, global_checkpoint: sequence },
                      },
                    ],
                  },
                },
              },
            } as T,
          };
        },
        async bulk() {
          throw new Error('Population should start on a subsequent turn');
        },
      };
      await pool.query(
        "INSERT INTO search.discovery_generation(prefix,generation,incarnation,kinds,state) VALUES ($1,1,$2,'{}','allocated')",
        [prefix, incarnation],
      );
      await advanceDiscovery({
        pool,
        search,
        prefix,
        registry: {
          entries: [],
          get() {
            throw new Error('The allocated generation has no registered kinds');
          },
          key() {
            throw new Error('The allocated generation has no admitted keys');
          },
        },
        listing: subjectListingSource(pool),
        provisionBookRank: true,
        deadline: Date.now() + 5_000,
      });
      const {
        rows: [bound],
      } = await pool.query(
        `SELECT g.state,g.index_uuid, b.attempt, b.primary_witness, b.index_uuid AS birth_uuid
         FROM search.discovery_generation g LEFT JOIN search.discovery_rank_birth b USING(prefix,generation)
         WHERE (g.partition_no,g.prefix,g.generation)=(0,$1,1)`,
        [prefix],
      );
      expect(bound?.state).toBe('populating');
      expect(bound?.index_uuid).toBe(indexUuid);
      return { bound, statsCalls, meta };
    };

    // A late writer in flight may have observed the old dormant admission. It still excludes the first tracking cut.
    await writer.query('BEGIN');
    await writer.query(
      "INSERT INTO access.erasure_late_item(route,account_id,participant,locator) VALUES($1,$2,'search','raced-first')",
      [accountRoute, account],
    );
    const raced = await run('rank-raced-first');
    expect(raced.bound?.attempt).toBeNull();
    expect(raced.statsCalls).toBe(0);
    await writer.query('COMMIT');
    expect((await run('rank-unresolved')).bound?.attempt).toBeNull();
    await pool.query('UPDATE access.erasure_late_item SET resolved_at=now() WHERE route=$1 AND account_id=$2', [
      accountRoute,
      account,
    ]);
    const expiresAt = new Date(Date.now() - 86_400_000).toISOString();
    await pool.query(
      "INSERT INTO access.erasure_acknowledgement(route,account_id,participant,outcome,retained) VALUES($1,$2,'auth','erased',$3)",
      [
        accountRoute,
        account,
        JSON.stringify([{ store: 'audit', purpose: 'Audit retention', fields: ['name'], expiresAt }]),
      ],
    );
    expect((await run('rank-unresolved-retention')).bound?.attempt).toBeNull();
    await pool.query(
      "UPDATE access.erasure_acknowledgement SET resolutions=jsonb_build_object('audit',now()) WHERE (route,account_id,participant)=($1,$2,'auth')",
      [accountRoute, account],
    );

    const absent = await run('rank-lost-put', { lostPut: true });
    expect(absent.statsCalls).toBe(1);
    expect(absent.bound?.birth_uuid).toBe(absent.bound?.index_uuid);
    expect(absent.bound?.primary_witness).toMatchObject({
      history: 'native-history',
      node: 'native-node',
      term: 1,
      digest: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    const wrong = await run('rank-wrong-tag', { wrongBirth: true });
    expect(wrong.statsCalls).toBe(0);
    expect(wrong.bound?.birth_uuid).toBeNull();
    expect((await run('rank-deleted-history', { sequence: 2 })).bound?.primary_witness).toBeNull();
    expect(
      (
        await run('rank-old-cut', {
          async duringStats() {
            await late('after-put');
            await pool.query(
              "UPDATE access.erasure_late_item SET resolved_at=now() WHERE (route,account_id,participant,locator)=($1,$2,'search','after-put')",
              [accountRoute, account],
            );
          },
        })
      ).bound?.primary_witness,
    ).toBeNull();

    await pool.query(
      'UPDATE access.erasure_late_item SET resolved_at=now() WHERE route=$1 AND account_id=$2 AND resolved_at IS NULL',
      [accountRoute, account],
    );
    const lost = await run('rank-losing-allocator', {
      async duringStats({ prefix, indexUuid }) {
        await pool.query(
          "UPDATE search.discovery_generation SET index_uuid=$2,state='populating' WHERE partition_no=0 AND prefix=$1 AND generation=1",
          [prefix, indexUuid],
        );
      },
    });
    expect(lost.bound?.attempt).toBeDefined();
    expect(lost.bound?.birth_uuid).toBeNull();
  } finally {
    await writer.query('ROLLBACK').catch(() => {});
    writer.release();
    await pool.end();
    await db.close();
  }
}, 30_000);
