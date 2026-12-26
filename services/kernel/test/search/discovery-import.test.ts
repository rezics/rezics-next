import { bundledRelease } from '@rezics/definitions/bundled';
import { expect, test } from 'bun:test';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { createPool } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { readCreditIndexSnapshot } from '../../src/search/credit-index.ts';
import { documentActions } from '../../src/search/document.ts';
import { createRatedSubjectSource } from '../../src/search/rated-source.ts';
import { createCreditSearchSource } from '../../src/semantic/credit-search.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { inspectSubjectCensus } from '../../src/semantic/search-census.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

test('imported Books keep one document across a whole home, a reconciliation page and its tail', async () => {
  const database = await openIsolatedDatabase();
  const pool = createPool(database.url);
  try {
    const release = await bootstrapRelease(pool, bundledRelease);
    const routeKey = new Uint8Array(32).fill(71);
    const home = 101;
    const route = home * 16;
    const ids = Array.from({ length: 123 }, () => newId(route));
    // Raw inventory spans a second 256-key audit page. Only the original Books
    // are public, and the import has not gone through the normal visibility command.
    const hidden = Array.from({ length: 134 }, () => newId(route));
    await pool.query(
      `WITH imported AS (
         INSERT INTO semantic.subject(route,subject_id,type,visibility,recorded_transaction_id,current_release)
         SELECT $1,id,'schema:Book',CASE WHEN ordinal<=123 THEN 'visible' ELSE 'hidden' END,id,$2
         FROM unnest($3::uuid[]) WITH ORDINALITY AS raw(id,ordinal)
         RETURNING route,subject_id,current_release,recorded_transaction_id
       ) INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
         SELECT route,subject_id,1,'create',current_release,recorded_transaction_id FROM imported`,
      [route, release, [...ids, ...hidden]],
    );
    const credit = createCreditSearchSource(pool, routeKey);
    const windows: number[] = [];
    const { source } = createRatedSubjectSource(
      pool,
      routeKey,
      {
        ...credit,
        async projectEmptyForIndex(partition, keys) {
          windows.push(keys.length);
          return credit.projectEmptyForIndex!(partition, keys);
        },
      },
      composeSearchNativePorts(),
    );
    const initial = await source.count(home);
    expect(initial.count).toBe(0);
    expect(await inspectSubjectCensus(pool)).toMatchObject({ status: 'drift', mismatches: 1, recovered: 0 });
    expect(await source.count(home)).toEqual(initial);
    expect(await inspectSubjectCensus(pool, true)).toMatchObject({ status: 'recovered', mismatches: 1, recovered: 1 });
    expect(await source.count(home)).toEqual({ ...initial, count: ids.length });
    expect(await inspectSubjectCensus(pool)).toMatchObject({ status: 'current', mismatches: 0, recovered: 0 });

    const page = async (keys: string[]) => {
      const snapshot = await readCreditIndexSnapshot(source, home, keys);
      expect(snapshot.subjects).toHaveLength(keys.length);
      expect(snapshot.subjects.every((subject) => subject.completeBookKeywords === true)).toBe(true);
      return documentActions(snapshot, keys);
    };
    const population = await page(ids);
    expect(windows).toEqual([100, 23]);
    expect([...(await page(ids.slice(0, 100))), ...(await page(ids.slice(100)))]).toEqual(population);
  } finally {
    await pool.end();
    await database.close();
  }
}, 90_000);
