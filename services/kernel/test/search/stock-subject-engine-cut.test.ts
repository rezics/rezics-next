import { expect, test } from 'bun:test';
import { Client } from 'pg';
import { newId } from '../../src/route/route.ts';
import { discoveryAlias, subjectAlias } from '../../src/search/indices.ts';
import { createOpenSearch, INDEX_UUID_QUERY } from '../../src/search/opensearch.ts';
import { createReleasedDiscoveryFixture } from '../support/released-discovery.ts';

const gate = [5395803, 1112493932] as const;

async function observe<T>(label: string, deadline: number, read: () => Promise<T | undefined>): Promise<T> {
  do {
    const value = await read();
    if (value !== undefined) return value;
    await Bun.sleep(100);
  } while (performance.now() < deadline);
  throw new Error(label);
}

test.each([false, true])(
  'stock Subject publication reuses the exhausted physical cut only while current (%s)',
  async (change) => {
    const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
    const publisher = fixture.search!;
    const prefix = publisher.indexPrefix;
    const endpoint = process.env.OPENSEARCH_URL;
    const databaseUrl = process.env.DATABASE_URL;
    let hold: Client | undefined;
    try {
      if (!endpoint || !databaseUrl) throw new Error('Requires the isolated Kernel database and Search node');
      const search = createOpenSearch(endpoint);
      await publisher.backgroundWork('paused');
      const ids: string[] = [];
      for (let n = 0; n < 10; n++) ids.push((await fixture.createSubject('schema:Book', `Stock proof Book ${n}`)).id);
      await fixture.setup.openFeatures(['search', 'search_advanced']);
      if (change) {
        const { rows } = await fixture.inspect<{ database: string }>('SELECT current_database() AS database');
        const url = new URL(databaseUrl);
        url.pathname = '/' + rows[0]!.database;
        hold = new Client({ connectionString: url.href });
        await hold.connect();
        await hold.query(`
        CREATE FUNCTION search.hold_test_stock_subject_intent() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.phase='intent' AND OLD.phase<>'intent' AND NEW.family='subjects'
             AND NEW.subscription_protocol=0 AND NEW.fenced_pass AND NEW.subject_fenced_cut IS NOT NULL
          THEN
            PERFORM pg_advisory_xact_lock(${gate[0]},${gate[1]});
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER hold_test_stock_subject_intent BEFORE UPDATE ON search.generation_publication
          FOR EACH ROW EXECUTE FUNCTION search.hold_test_stock_subject_intent()
      `);
        await hold.query('SELECT pg_advisory_lock($1,$2)', [...gate]);
      }
      await publisher.backgroundWork('running');
      const deadline = performance.now() + 450_000;
      const job = async () => {
        const { rows } = await fixture.inspect<{
          id: string;
          target: string;
          uuid: string;
          phase: string;
          pass: string;
          stock: boolean;
          drained: boolean;
          exactCut: boolean;
          blocked: boolean;
        }>(
          `SELECT j.job::text AS id,j.physical_target AS target,j.native_incarnation AS uuid,j.phase,j.pass::text,
           j.subscription_protocol=0 AS stock,j.fenced_pass AS drained,
           j.subject_fenced_cut IS NOT NULL AS "exactCut",
           EXISTS (SELECT FROM pg_locks WHERE locktype='advisory' AND objsubid=2
             AND classid=$2::integer::oid AND objid=$3::integer::oid AND NOT granted) AS blocked
         FROM search.generation_publication j
         WHERE j.partition_no=0 AND j.prefix=$1 AND j.family='subjects' AND j.generation=1`,
          [prefix, ...gate],
        );
        return rows[0];
      };
      const original = await observe('Stock publication did not allocate its original job', deadline, job);
      expect(original.stock).toBe(true);
      let refusedPass: string | undefined;
      if (hold) {
        const closing = await observe('The original cut never reached its native fenced intent', deadline, async () => {
          const state = await job();
          return state?.blocked && state.drained && state.exactCut && state.phase === 'reconciled' ? state : undefined;
        });
        expect(closing.id).toBe(original.id);
        refusedPass = closing.pass;
        const rogue = newId(20);
        const saved = await search.request<{ _source: { id: string; partition: number } }>(
          'GET',
          `/${closing.target}/_doc/${ids[0]}`,
        );
        // Advance the physical checkpoint without changing the final document set or the Source.
        await search.request('PUT', `/${closing.target}/_doc/${rogue}`, {
          ...saved.body._source,
          id: rogue,
          partition: 1,
        });
        await search.request('DELETE', `/${closing.target}/_doc/${rogue}`);
        await hold.query('SELECT pg_advisory_unlock($1,$2)', [...gate]);
      }
      const active = await observe('Stock Subject publication did not activate', deadline, async () => {
        const state = await job();
        return state?.phase === 'active' ? state : undefined;
      });
      expect(active).toMatchObject({ id: original.id, target: original.target, uuid: original.uuid, drained: true });
      expect(active.exactCut).toBe(!change);
      if (refusedPass) expect(BigInt(active.pass)).toBeGreaterThan(BigInt(refusedPass));
      const { rows: fused } = await fixture.inspect<{ verified: boolean; allowance: number }>(
        `SELECT s.verified_root IS NOT NULL AS verified,s.input_limit AS allowance
         FROM semantic.public_filter_repair_step s
         WHERE s.partition_no=0 AND s.execution=$1
           AND semantic.public_filter_native_json(s.state::jsonb)#>>'{output,advancedVersion}' IS NOT NULL`,
        [original.id],
      );
      expect(fused.length).toBeGreaterThan(0);
      for (const page of fused) expect(page).toEqual({ verified: true, allowance: 64 });
      const alias = subjectAlias(prefix);
      const identity = await search.request<Record<string, { settings: { index: { uuid: string } } }>>(
        'GET',
        `/${alias}/_settings`,
        undefined,
        { query: INDEX_UUID_QUERY },
      );
      expect(Object.keys(identity.body)).toEqual([original.target]);
      expect(identity.body[original.target]?.settings.index.uuid).toBe(original.uuid);
      for (const published of [alias, discoveryAlias(prefix)]) {
        await observe(`Both owners must publish the original Book IDs (${published})`, deadline, async () => {
          const count = await search
            .request<{ count: number; _shards: { failed: number } }>('POST', `/${published}/_count`, {
              query: { terms: { id: ids } },
            })
            .catch(() => undefined);
          if (count?.body.count === ids.length && count.body._shards.failed === 0) return true;
        });
      }
    } finally {
      try {
        await hold?.end();
      } finally {
        await fixture.close();
      }
    }
  },
  540_000,
);
