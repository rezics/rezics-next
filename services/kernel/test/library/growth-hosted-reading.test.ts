import { expect, test } from 'bun:test';
import { createLibraryAccessPorts } from '../../src/access/adapters/library.ts';
import { createNativeHostedReadingPort } from '../../src/content/adapters/hosted-reading.ts';
import { bindLibraryAccess } from '../../src/library/domain-binding.ts';
import { ownedQueries } from '../../src/library/erasure-owned-queries.ts';
import {
  createHostedReadingReads,
  readHostedReadingExportPage,
  withHostedReadingOwnerHome,
} from '../../src/library/hosted-reading.ts';
import { newId } from '../../src/route/route.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { checkGrowth, openGrowthDatabase } from '../support/growth.ts';
import { testAccess, testTokens } from '../support/test-kernel.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import checkpointPage from '../../src/library/hosted-reading-page.sql';
import authority from '../../src/access/account-authority-share.sql';

bindLibraryAccess(createLibraryAccessPorts());

test('private resume holds one narrow account observation per visit as neighbouring accounts and checkpoints grow', async () => {
  const db = await openGrowthDatabase();
  try {
    const route = 0x54b0;
    const accountId = newId(route);
    const tiedAccount = newId(route);
    const maxSequence = '9223372036854775807';
    const actor: AccountActor = {
      kind: 'account',
      accountId,
      authnEpoch: 1,
      clientId: 'private-reading',
      requestedBy: null,
      scopes: ['progress_session:list'],
    };
    const subjectId = newId(route);
    const { pool } = db;
    const tokens = testTokens();
    const access = testAccess({ pool, actions: new Map([['progress_session:list', { anonymous: false }]]) });
    const content = createNativeHostedReadingPort({ pool, access, tokens, clock: () => new Date() });
    const reads = createHostedReadingReads({ pool, access, tokens, content });
    const operation = async () => {
      expect(await reads.get(actor, subjectId, Date.now() + 10_000)).toEqual({
        state: 'none',
        subjectId,
        revision: '0',
      });
    };
    await db.admin.query(
      `INSERT INTO access.account
      (route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch)
      VALUES ($1,$2,'actor','active',$2,false,1), ($1,$3,'actor','active',$3,false,1)`,
      [route, accountId, tiedAccount],
    );
    // An independent transaction cannot move the authentication floor until the selection commits.
    await withHostedReadingOwnerHome({ pool }, actor, Date.now() + 10_000, async () => {
      await expect(
        db.admin.query('SELECT account_id FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE NOWAIT', [
          route,
          accountId,
        ]),
      ).rejects.toMatchObject({ code: '55P03' });
    });
    const trace = observeSql(pool);
    try {
      await operation();
      const accountReads = trace.records.filter(({ statement }) => statement.includes('FROM access.account'));
      expect(accountReads.map(({ statement }) => statement)).toEqual([
        authority['~standard'].query.text,
        authority['~standard'].query.text,
      ]);
    } finally {
      await trace.close();
    }
    const neighbour = (i: number) => '10000000-0000-7000-8000-54b0' + i.toString(16).padStart(8, '0');
    const page = async (sequence: number | string | null, after: number | null, owner = accountId) => {
      const result = await checkpointPage.run(pool, {
        route,
        account_id: owner,
        after_sequence: sequence === null ? null : String(sequence),
        after_subject_id: after === null ? null : neighbour(after),
        limit: 21,
      });
      return result.map((item) => item.subject_id);
    };
    // Grow each axis independently in the same home. The requested Subject stays absent.
    for (const axis of ['accounts', 'checkpoints', 'tied checkpoints'] as const) {
      const report = await checkGrowth(db, {
        name: 'Private hosted reading empty resume with unrelated ' + axis,
        scales: [256, 1024, 4096],
        bounds: { rows: 'constant', statements: 'constant', blocks: 'logarithmic' },
        indexProbes: axis === 'accounts' ? 2 : 9,
        // Even an empty home is probed during resume. Collect its estimate before the first sample.
        seededRelations: ['access.account', 'library.hosted_reading', 'library.hosted_reading_fence'],
        async grow({ admin }, scale, previous) {
          const keys = `SELECT $1::integer AS route,
            ('10000000-0000-7000-8000-' || lpad(to_hex($1::integer),4,'0') || lpad(to_hex(n),8,'0'))::uuid AS id
            FROM generate_series($2::integer+1,$3::integer) AS n`;
          if (axis === 'accounts') {
            await admin.query(
              `INSERT INTO access.account
              (route,account_id,kind,state,transaction_id,authn_fenced,minimum_authn_epoch)
              SELECT route,id,'actor','active',id,false,1 FROM (${keys}) AS neighbours`,
              [route, previous, scale],
            );
          } else {
            await admin.query(
              `WITH fences AS (
              INSERT INTO library.hosted_reading_fence(route,account_id,subject_id,revision)
              SELECT route,$4::uuid,id,1 FROM (${keys}) AS neighbours RETURNING route,account_id,subject_id
            )
            INSERT INTO library.hosted_reading(route,account_id,subject_id,catalogue_id,publication_revision_id,
              occurrence_id,target_post_id,target_revision_id,target_sha256,revision,body_language,activity_sequence)
            SELECT route,account_id,subject_id,$5,$6,$7,$8,$9,decode(repeat('ab',32),'hex'),1,'en',
              coalesce($10::bigint, greatest(10,('x'||right(subject_id::text,8))::bit(32)::integer))
            FROM fences`,
              [
                route,
                previous,
                scale,
                axis === 'checkpoints' ? accountId : tiedAccount,
                newId(route),
                newId(route),
                newId(route),
                newId(route),
                newId(route),
                axis === 'checkpoints' ? null : maxSequence,
              ],
            );
          }
        },
        async operation(_db, scale) {
          await operation();
          if (axis === 'checkpoints') {
            // Include the same deep continuation as newer checkpoints accumulate.
            expect(await page(null, null)).toEqual(Array.from({ length: 21 }, (_, i) => neighbour(scale - i)));
            expect(await page(100, 100)).toEqual(Array.from({ length: 21 }, (_, i) => neighbour(99 - i)));
            expect(await page(10, 7)).toEqual([neighbour(8), neighbour(9), neighbour(10)]);
            expect(await page(10, 10)).toEqual([]);
          } else if (axis === 'tied checkpoints') {
            const next = (after: number) => Array.from({ length: 21 }, (_, i) => neighbour(after + i + 1));
            expect(await page(null, null, tiedAccount)).toEqual(next(0));
            expect(await page(maxSequence, scale - 21, tiedAccount)).toEqual(next(scale - 21));
            expect(await page(maxSequence, scale, tiedAccount)).toEqual([]);
            expect(await page(1, 1, tiedAccount)).toEqual([]);
          }
        },
      });
      console.info(
        'private-resume',
        axis,
        JSON.stringify(
          report.samples.map(({ scale, cost: { rows, statements, blocks } }) => ({ scale, rows, statements, blocks })),
        ),
      );
    }
    const seen = new Set<string>();
    let cursor: string | undefined;
    for (const n of [4096, 4076]) {
      const page = await reads.list(actor, { limit: 20, ...(cursor ? { cursor } : {}) }, Date.now() + 10_000);
      expect(page.items.map((item) => item.subjectId)).toEqual(Array.from({ length: 20 }, (_, i) => neighbour(n - i)));
      for (const item of page.items) seen.add(item.subjectId);
      expect(page.nextCursor).toBeString();
      cursor = page.nextCursor!;
    }
    expect(seen.size).toBe(40);
    await db.admin.query('UPDATE access.account SET authn_fenced=true WHERE route=$1 AND account_id=$2', [
      route,
      accountId,
    ]);
    await expect(reads.get(actor, subjectId, Date.now() + 10_000)).rejects.toMatchObject({ code: 'forbidden' });

    // Reuse the two populated owners outside measurement. Their Subject keys coincide.
    const exported = async (owner: string, after = 0) =>
      (await readHostedReadingExportPage(pool, route, owner, neighbour(after), 2)).map((row) => row.subject_id);
    expect(await exported(accountId, 99)).toEqual([neighbour(100), neighbour(101)]);
    const removed = await ownedQueries().hosted_reading.run(pool, { route, account_id: accountId });
    expect(removed).toHaveLength(100);
    expect(await exported(accountId)).toEqual([neighbour(101), neighbour(102)]);
    expect(await exported(tiedAccount)).toEqual([neighbour(1), neighbour(2)]);
  } finally {
    await db.close();
  }
}, 120_000);
