import { expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { suspendAccount } from '../support/native-suspension-driver.ts';
import { assertGrowthAccessPaths, checkGrowth } from '../support/growth.ts';
import { explainPlanEntries, walkPlanTree } from '../support/growth-plan-walk.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { replyNoticeFixture, type ReplyNoticeFixture } from './support/reply-notice-fixture.ts';
import {
  capturePublicationWatchQueries,
  captureWatchAccess,
  interceptPublicationWatchRead,
  watchPageByteEvidence,
} from './support/watch-management-fixture.ts';

function testWithWatchFixture(name: string, run: (fixture: ReplyNoticeFixture) => Promise<void>) {
  test(
    name,
    async () => {
      const fixture = await replyNoticeFixture();
      try {
        await run(fixture);
      } finally {
        await fixture.close();
      }
    },
    120_000,
  );
}

testWithWatchFixture(
  'private publication watch admits exact revisions and keeps current state separate from original receipts',
  async (f) => {
    const account = f.accounts.principal;
    const watch = `/v1/publication-places/${f.placeId}/watch?kind=discussion`;
    const read = () => f.call(account, 'GET', watch);
    const initial = await read();
    expect(initial.headers.get('cache-control')).toBe('private, no-store');
    expect(Object.keys(initial.value).sort()).toEqual(['accountId', 'actions', 'placeId', 'source', 'viewer']);
    expect(initial).toMatchObject({
      status: 200,
      value: {
        placeId: f.placeId,
        accountId: account,
        viewer: { state: 'current', watching: false, revision: 0 },
        actions: { watch: 'available', unwatch: 'not-applicable' },
      },
    });
    const key = crypto.randomUUID();
    const input = { watching: true, expectedRevision: 0 };
    expect(await f.call(account, 'PUT', watch, input, key)).toMatchObject({
      status: 200,
      value: { watching: true, revision: 1 },
    });
    const firstEpisode = (
      await f.db.admin.query(
        'SELECT watch_id,created_at::text AS created_at FROM content.publication_watch WHERE route=$1 AND watcher_account_id=$2 AND board_id=$3',
        [routeOf(account), account, f.boardId],
      )
    ).rows[0]!;
    expect(await read()).toMatchObject({
      status: 200,
      value: {
        viewer: { state: 'current', watching: true, revision: 1 },
        actions: { watch: 'not-applicable', unwatch: 'available' },
      },
    });
    expect(await f.call(account, 'PUT', watch, { watching: true, expectedRevision: 1 })).toMatchObject({
      status: 200,
      value: { revision: 1 },
    });
    expect((await f.call(account, 'PUT', watch, { watching: false, expectedRevision: 0 })).status).toBe(409);
    expect(await f.call(account, 'PUT', watch, { watching: false, expectedRevision: 1 })).toMatchObject({
      status: 200,
      value: { revision: 2 },
    });
    await f.db.admin.query(
      'UPDATE content.publication_watch SET created_at=$4::timestamptz WHERE route=$1 AND watcher_account_id=$2 AND board_id=$3',
      [routeOf(account), account, f.boardId, '2000-01-01T00:00:00Z'],
    );
    expect(await f.call(account, 'PUT', watch, input, key)).toMatchObject({
      status: 200,
      value: { watching: true, revision: 1 },
    });
    expect(await read()).toMatchObject({ status: 200, value: { viewer: { watching: false, revision: 2 } } });
    expect(await f.call(account, 'PUT', watch, { watching: true, expectedRevision: 2 })).toMatchObject({
      status: 200,
      value: { revision: 3 },
    });
    expect(await read()).toMatchObject({ status: 200, value: { viewer: { watching: true, revision: 3 } } });
    const nextEpisode = (
      await f.db.admin.query(
        'SELECT watch_id,created_at::text AS created_at FROM content.publication_watch WHERE route=$1 AND watcher_account_id=$2 AND board_id=$3',
        [routeOf(account), account, f.boardId],
      )
    ).rows[0]!;
    expect(nextEpisode.watch_id).not.toBe(firstEpisode.watch_id);
    expect(Date.parse(nextEpisode.created_at)).toBeGreaterThan(Date.parse(firstEpisode.created_at));
  },
);

testWithWatchFixture(
  'watch-page advice stays read-only and revoked authority cannot create or replay a receipt',
  async (f) => {
    const account = f.accounts.principal;
    const watch = `/v1/publication-places/${f.placeId}/watch?kind=discussion`;
    const command = { watching: true, expectedRevision: 0 };
    const key = crypto.randomUUID();
    await f.db.admin.query(
      "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='account:update'",
      [routeOf(account), account, account],
    );
    expect(await f.call(account, 'GET', watch)).toMatchObject({
      status: 200,
      value: {
        viewer: { watching: false, revision: 0 },
        actions: { watch: 'denied', unwatch: 'not-applicable' },
      },
    });
    expect(await f.call(account, 'PUT', watch, command, key)).toMatchObject({ status: 403 });
    await f.accounts.grant(account, 'account:update', { route: routeOf(account)!, id: account });
    expect(await f.call(account, 'PUT', watch, command, key)).toMatchObject({ status: 200, value: { revision: 1 } });
    await f.db.admin.query(
      "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='account:update'",
      [routeOf(account), account, account],
    );
    expect(await f.call(account, 'PUT', watch, command, key)).toMatchObject({ status: 403 });
  },
);

testWithWatchFixture(
  'suspended watch owners and failing native policy dependencies never become revision zero',
  async (f) => {
    const account = f.accounts.recipient;
    const path = `/v1/publication-places/${f.placeId}/watch?kind=discussion`;
    await suspendAccount(f.db.pool, account);
    expect(await f.call(account, 'GET', path)).toMatchObject({
      status: 401,
      value: { code: 'invalid_credentials' },
    });

    const gate = interceptPublicationWatchRead(f.db.pool, f.boardId, 1, 'fail');
    try {
      const response = await f.call(f.accounts.principal, 'GET', path);
      expect(response.status).toBe(503);
      expect(response.value).not.toMatchObject({ viewer: { watching: false, revision: 0 } });
    } finally {
      gate.restore();
    }
  },
);

testWithWatchFixture(
  'watch-page revision and policy concealment changes between source observations fail closed',
  async (f) => {
    const account = f.accounts.principal;
    const path = `/v1/publication-places/${f.placeId}/watch?kind=discussion`;

    async function readWhileChangingPolicy(change: () => Promise<unknown>) {
      // The second watch observation is after the initial policy disclosure and before the final disclosure.
      const gate = interceptPublicationWatchRead(f.db.pool, f.boardId, 2, 'pause');
      const pending = f.call(account, 'GET', path);
      try {
        await Promise.race([
          gate.reached,
          pending.then(({ status }) => {
            throw new Error(`Publication watch returned ${status} before reaching its second observation`);
          }),
        ]);
        await change();
        gate.release();
        return await pending;
      } finally {
        gate.restore();
        await pending.catch(() => {});
      }
    }

    expect(
      await readWhileChangingPolicy(() =>
        f.db.admin.query(
          "UPDATE content.publication_policy SET title='Changed during watch read',security_revision=security_revision+1 WHERE route=$1 AND board_id=$2",
          [routeOf(f.boardId), f.boardId],
        ),
      ),
    ).toMatchObject({ status: 409, value: { code: 'conflict' } });

    expect(
      await readWhileChangingPolicy(() =>
        seedResourceDenial(f.db.admin, routeOf(f.boardId)!, f.boardId, account, ['board:read']),
      ),
    ).toMatchObject({ status: 404, value: { code: 'not_found' } });
  },
);

// Private publication watch Cost, for the member and policy used here. Count native account
// lookups plus Access grant candidate and final formula descents, independently of buffer hits.
const accountLookups = 15;
const grantLookups = 36 + 100;

const populations = [
  'unrelated watches',
  'publication subscribers',
  'tombstone and rewatch history',
  'publications',
  'Access and Accounts',
] as const;

test.each(populations)(
  'watch-page indexed work, authority and retained bytes stay fixed with %s',
  async (population) => {
    const f = await replyNoticeFixture();
    const access = captureWatchAccess(f.accounts.access);
    const queries = capturePublicationWatchQueries(f.db.pool, f.placeId, f.boardId);
    try {
      const owner = f.accounts.actor;
      const ownerRoute = routeOf(owner)!;
      const boardRoute = routeOf(f.boardId)!;
      const path = `/v1/publication-places/${f.placeId}/watch?kind=discussion`;
      expect(await f.call(owner, 'PUT', path, { watching: true, expectedRevision: 0 })).toMatchObject({
        status: 200,
        value: { watching: true, revision: 1 },
      });
      const report = await checkGrowth(f.db, {
        name: `mounted publication watch: ${population}`,
        scales: [256, 1024, 4096],
        ...(population === 'Access and Accounts' ? { indexProbes: accountLookups + grantLookups } : {}),
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        repetitions: 1,
        warmups: 1,
        counted: {
          read: (value) =>
            value as {
              placePolicyReads: number;
              placePolicyRows: number;
              policyPointReads: number;
              policyPointRows: number;
              selectedWatchReads: number;
              selectedWatchRows: number;
              accessPreparations: number;
              accessEvaluations: number;
              materializedDtoBytes: number;
              retainedItemBytes: number;
              copiedDtoBytes: number;
              serializedUtf8Bytes: number;
            },
          limits: {
            placePolicyReads: 2,
            placePolicyRows: 2,
            policyPointReads: 10,
            policyPointRows: 10,
            selectedWatchReads: 2,
            selectedWatchRows: 2,
            accessPreparations: 1024,
            accessEvaluations: 1024,
            materializedDtoBytes: 16_384,
            retainedItemBytes: 16_384,
            copiedDtoBytes: 16_384,
            serializedUtf8Bytes: 16_384,
          },
          bounds: {
            placePolicyReads: 'constant',
            placePolicyRows: 'constant',
            policyPointReads: 'constant',
            policyPointRows: 'constant',
            selectedWatchReads: 'constant',
            selectedWatchRows: 'constant',
            accessPreparations: 'constant',
            accessEvaluations: 'constant',
            materializedDtoBytes: 'constant',
            retainedItemBytes: 'constant',
            copiedDtoBytes: 'constant',
            serializedUtf8Bytes: 'constant',
          },
        },
        async grow(db, scale, previous) {
          const count = scale - previous;
          if (population === 'unrelated watches' || population === 'tombstone and rewatch history') {
            const boards = Array.from({ length: count }, () => newId(ownerRoute));
            const watches = Array.from({ length: count }, () => newId(ownerRoute));
            const watching = Array.from({ length: count }, (_, index) =>
              population === 'unrelated watches' ? true : index % 2 === 1,
            );
            await db.admin.query(
              `INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at)
               SELECT $1,$2,board,watch,watching,CASE WHEN watching THEN 3 ELSE 2 END,
                      clock_timestamp()+ordinal*interval '1 microsecond'
               FROM unnest($3::uuid[],$4::uuid[],$5::boolean[]) WITH ORDINALITY n(board,watch,watching,ordinal)`,
              [ownerRoute, owner, boards, watches, watching],
            );
          } else if (population === 'publication subscribers') {
            const subscribers = Array.from({ length: count }, () => newId(boardRoute));
            const watches = Array.from({ length: count }, () => newId(boardRoute));
            await db.admin.query(
              `INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at)
               SELECT $1,subscriber,$2,watch,true,1,clock_timestamp()+ordinal*interval '1 microsecond'
               FROM unnest($3::uuid[],$4::uuid[]) WITH ORDINALITY n(subscriber,watch,ordinal)`,
              [boardRoute, f.boardId, subscribers, watches],
            );
          } else if (population === 'publications') {
            const posts = Array.from({ length: count }, () => newId(boardRoute));
            const threads = Array.from({ length: count }, () => newId(boardRoute));
            const sources = Array.from({ length: count }, () => newId(boardRoute));
            await db.admin.query(
              `INSERT INTO content.publication_watch_notice_work
                 (route,post_id,board_id,thread_id,source_epoch,source_position,source_id,published_at)
               SELECT $1,post,$2,thread,1,ordinal,source,clock_timestamp()
               FROM unnest($3::uuid[],$4::uuid[],$5::uuid[]) WITH ORDINALITY n(post,thread,source,ordinal)`,
              [boardRoute, f.boardId, posts, threads, sources],
            );
          } else {
            const accounts = Array.from({ length: count }, () => newId(ownerRoute));
            const transactions = Array.from({ length: count }, () => newId(ownerRoute));
            await db.admin.query(
              `INSERT INTO access.account(route,account_id,kind,state,transaction_id)
               SELECT $1,account,'actor','active',transaction_id
               FROM unnest($2::uuid[],$3::uuid[]) n(account,transaction_id)`,
              [ownerRoute, accounts, transactions],
            );
            const grantTransactions = Array.from({ length: count }, () => newId(boardRoute));
            await db.admin.query(
              `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
               SELECT $1,$2,$3,'board:read',
                      tstzrange('2000-01-01T00:00:00Z'::timestamptz-($5::integer+ordinal)*interval '2 hours',
                                '2000-01-01T01:00:00Z'::timestamptz-($5::integer+ordinal)*interval '2 hours','[)'),transaction_id
               FROM unnest($4::uuid[]) WITH ORDINALITY n(transaction_id,ordinal)`,
              [boardRoute, f.boardId, owner, grantTransactions, previous],
            );
          }
        },
        async verify(_db, _scale, _repetition, _value, capture) {
          if (population !== 'Access and Accounts') return;
          if (!('plans' in capture)) throw new Error('Publication watch requires native index evidence');
          const probes = { account: 0, resource_grant: 0 };
          for (const document of capture.plans)
            for (const { plan } of explainPlanEntries(document))
              for (const { node } of walkPlanTree(plan)) {
                const relation = node['Relation Name'];
                if (node.Schema !== 'access' || (relation !== 'account' && relation !== 'resource_grant')) continue;
                const loops = Number(node['Actual Loops']);
                if (!loops) continue;
                expect(['Index Scan', 'Index Only Scan']).toContain(String(node['Node Type']));
                probes[relation] += loops;
              }
          expect(probes).toEqual({ account: accountLookups, resource_grant: grantLookups });
        },
        async operation() {
          access.reset();
          queries.reset();
          const response = await f.call(owner, 'GET', path);
          expect(response.status).toBe(200);
          expect(response.value).toMatchObject({
            placeId: f.placeId,
            accountId: owner,
            viewer: { state: 'current', watching: true, revision: 1 },
            actions: { watch: 'not-applicable', unwatch: 'available' },
          });
          const accessWork = access.snapshot();
          const queryWork = queries.snapshot();
          expect(queryWork).toMatchObject({
            placePolicyReads: 2,
            placePolicyRows: 2,
            selectedWatchReads: 2,
            selectedWatchRows: 2,
          });
          expect(queryWork.policyPointReads).toBeGreaterThanOrEqual(6);
          expect(queryWork.policyPointRows).toBe(queryWork.policyPointReads);
          expect(accessWork.preparations).toBeGreaterThan(0);
          expect(accessWork.evaluations).toBeGreaterThan(0);
          const byteWork = watchPageByteEvidence(response.value, response.responseBytes);
          return {
            ...queryWork,
            ...byteWork,
            accessPreparations: accessWork.preparations,
            accessEvaluations: accessWork.evaluations,
          };
        },
      });
      expect(report.samples.map((sample) => sample.scale)).toEqual([256, 1024, 4096]);
      const growingRelations =
        population === 'publications'
          ? ['content.publication_watch_notice_work']
          : population === 'Access and Accounts'
            ? ['access.account', 'access.resource_grant']
            : ['content.publication_watch'];
      assertGrowthAccessPaths(report.name, report.samples, growingRelations);
      expect(
        report.samples.every(
          ({ cost }) =>
            cost.controlStatements > 0 &&
            cost.statements > 0 &&
            cost.rows > 0 &&
            typeof cost.requestBytes === 'number' &&
            typeof cost.responseBytes === 'number' &&
            (cost.backgroundStatements ?? 0) === 0,
        ),
      ).toBe(true);
    } finally {
      queries.restore();
      access.restore();
      await f.close();
    }
  },
  180_000,
);
