import { expect, test } from 'bun:test';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { createKernelCreditSearchSource } from '../../src/composition/runtime-defaults.ts';
import { composeSearchSemanticSource } from '../../src/composition/search-native.ts';
import { routeOf } from '../../src/route/route.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { createSubjectIndexer } from '../../src/search/indexer.ts';
import { createSubjectIndex, subjectIndexName } from '../../src/search/indices.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { subjectConsumer } from '../../src/search/runner.ts';
import { subjectPartition } from '../../src/search/source.ts';
import { createSearchWriterGuard } from '../../src/search/writer-guard.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createCoverageFixture } from './coverage-fixture.ts';

test('ordinary native Subject relay indexes a full home window with empty credits', async () => {
  const f = await createCoverageFixture(
    undefined,
    createWriteRateLimiter({
      secret: 'subject-credit-window-fixture-write-rate',
      overrides: JSON.stringify(
        Object.fromEntries(
          ['new-account', 'member', 'trusted', 'service'].map((kind) => [
            kind,
            { write: { maximum: 100, seconds: 60 } },
          ]),
        ),
      ),
    }),
  );
  try {
    const partition = 1701;
    const ids: string[] = [];
    for (let n = 0; n < 1_000_000 && ids.length < 64; n++) {
      const key = `fd40ebc9-9527-4080-928e-${n.toString(16).padStart(12, '0')}` as ReturnType<typeof crypto.randomUUID>;
      const expected = subjectTarget(f.routeKey, f.accountId, key).id;
      if (subjectPartition(expected) !== partition) continue;
      const { subject } = await f.post('/v1/subjects', { type: 'schema:Book', labels: { en: 'Credit window' } }, key);
      expect(subjectPartition(subject.id)).toBe(partition);
      ids.push(subject.id);
    }
    expect(new Set(ids).size).toBe(64);
    async function measure(mode: 'serial' | 'batch' | 'interleaved') {
      const prefix = f.fresh();
      const index = subjectIndexName(prefix, 1);
      const consumer = subjectConsumer(prefix, 1);
      await createSubjectIndex(f.search, prefix, 1);
      async function checkpoint() {
        const { rows } = await f.admin.query<{ position: string }>(
          'SELECT position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
          [partition, consumer],
        );
        return rows[0]?.position ?? '0';
      }
      const native = createKernelCreditSearchSource(f.pool, f.routeKey);
      const { source } = createRatedSubjectSource(f.pool, f.routeKey, native, composeSearchSemanticSource());
      let empty = 0;
      const { projectEmptyForIndex, ...reader } = native;
      const instrumented = {
        ...reader,
        ...(mode !== 'serial' && {
          async projectEmptyForIndex(home: number, keys: readonly string[]) {
            const projections = await projectEmptyForIndex!(home, keys);
            for (const projection of projections.values()) if (projection.state === 'complete') empty++;
            return projections;
          },
        }),
        async projectForIndex(id: string) {
          const projection = await native.projectForIndex!(id);
          if (projection.state === 'complete' && projection.names.length === 0) empty++;
          return projection;
        },
      };
      const bulks: { lines: readonly unknown[]; query: unknown; result: unknown }[] = [];
      const search: OpenSearch = {
        ...f.search,
        async bulk<T>(lines: readonly unknown[], options?: Parameters<OpenSearch['bulk']>[1]): Promise<T> {
          const result = await f.search.bulk<T>(lines, options);
          bulks.push({ lines, query: options?.query, result });
          return result;
        },
      };
      const options = {
        ...f.options(prefix, search),
        index,
        consumer,
        source: { ...source, creditSearch: instrumented },
      };
      let obligation = '0';
      const relay = createSubjectIndexer({
        ...options,
        writer: createSearchWriterGuard({ ...options, recoverRelayEnrollment: true }),
        async aroundApply(_partition, envelopes, apply) {
          expect(envelopes).toHaveLength(64);
          obligation = String(envelopes.at(-1)!.position);
          await apply();
        },
      });
      expect(await checkpoint()).toBe('0');
      let injectOnRelease = false;
      let injected = false;
      const running = withQueryAccounting(
        {
          query(sql, _operands, dispatch) {
            if (mode === 'interleaved' && !injected && sql.includes('selected.property = ANY(request.properties)'))
              injectOnRelease = true;
            return dispatch();
          },
          async connection(dispatch) {
            const result = await dispatch();
            if (injectOnRelease && !injected) {
              injected = true;
              // Commit only a raw selected key so that header movement cannot mask a missing recheck.
              const id = ids[0]!;
              const { rowCount } = await f.admin.query(
                `INSERT INTO semantic.search_selected
                (route, subject_id, slot_id, candidate_id, property, rank, ordinal, body, release,
                 revision, source, relation, compact, active, log_seq)
               SELECT route, subject_id, $3, $4, 'schema:author', 'normal', 0, '{}', current_release,
                      1, NULL, true, true, true, 0
               FROM semantic.subject WHERE route=$1 AND subject_id=$2`,
                [routeOf(id), id, crypto.randomUUID(), crypto.randomUUID()],
              );
              expect(rowCount).toBe(1);
            }
            return result;
          },
        },
        () => relay.run(partition),
      );
      if (mode === 'interleaved') {
        await expect(running).rejects.toThrow('Credit index observation changed');
        expect(injected).toBe(true);
        expect(bulks).toHaveLength(0);
        expect(await checkpoint()).toBe('0');
        return [];
      }
      const result = await running;
      expect(result).toMatchObject({ status: 'read', envelopes: 64 });
      expect(await checkpoint()).toBe(obligation);
      expect(empty).toBe(64);
      expect(bulks).toHaveLength(1);
      const { lines, query, result: bulk } = bulks[0]!;
      expect(query).toMatchObject({ refresh: 'wait_for', require_alias: true, wait_for_active_shards: 'all' });
      expect(lines).toHaveLength(128);
      const version = (lines[0] as { index: { version: number } }).index.version;
      const docs = lines.filter((_line, n) => n % 2 === 1);
      const actions = ids.map((_id, n) => (lines[n * 2] as { index: { _id: string } }).index._id);
      expect([...actions].sort()).toEqual([...ids].sort());
      const items = (bulk as { items: unknown[] }).items;
      expect(items).toHaveLength(64);
      for (const [n, id] of actions.entries()) {
        expect(lines[n * 2]).toMatchObject({ index: { _id: id, version, version_type: 'external' } });
        expect(docs[n]).toMatchObject({ id, partition, credit_search_complete: true, credited_names: [] });
        expect(items[n]).toMatchObject({ index: { _id: id, _index: index, _version: version, status: 201 } });
      }
      expect(BigInt(version)).toBeGreaterThanOrEqual(BigInt(obligation));
      const { body } = await f.search.request<{
        hits: { hits: { _id: string; _version: number; _source: unknown }[] };
      }>('POST', `/${index}/_search`, { size: 64, version: true, query: { ids: { values: ids } } });
      const indexed = new Map(body.hits.hits.map((hit) => [hit._id, hit]));
      expect(indexed.size).toBe(64);
      for (const [n, id] of actions.entries())
        expect(indexed.get(id)).toEqual({ ...indexed.get(id)!, _version: version, _source: docs[n] });
      return docs;
    }
    const serial = await measure('serial');
    expect(await measure('batch')).toEqual(serial);
    await measure('interleaved');
  } finally {
    await f.close();
  }
}, 180_000);
