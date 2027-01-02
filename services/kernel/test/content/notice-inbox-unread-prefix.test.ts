import { testRouteKey } from '../support/test-kernel.ts';
import { expect, test } from 'bun:test';
import { withQueryAccounting } from '../../src/database/pool.ts';
import { markNoticesSeen } from '../../src/content/notice-inbox.ts';
import { createContentWorkAccess } from '../../src/content/register.ts';
import { contentNoticeEffects } from '../../src/content/relays.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { checkGrowth } from '../support/growth.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

test('Unread and its summary seek past acknowledged and bulk-seen history before current disclosure', async () => {
  const native = await replyNoticeFixture();
  try {
    const recipient = native.accounts.recipient;
    const route = routeOf(recipient)!;
    const thread = await native.thread();
    const post = await native.post(thread.id);
    const envelope = await native.envelope(post.id);
    const effect = contentNoticeEffects(
      native.db.pool,
      createContentWorkAccess(() => new Date(), native.db.pool),
      testRouteKey(),
    ).find((candidate) => candidate.name === 'content_reply_notice');
    expect(effect).toBeDefined();
    await effect!.run(envelope.events.find(Boolean)!);
    const reply = await native.db.admin.query<{ notice_id: string }>(
      `UPDATE content.notice SET created_at='2026-10-01T00:10:00.000629Z'::timestamptz
       WHERE route=$1 AND recipient_id=$2 AND kind='reply' AND source_id=$3 RETURNING notice_id`,
      [route, recipient, post.id],
    );
    expect(reply.rows).toHaveLength(1);

    const path = `/v1/accounts/${recipient}/notifications`;
    const noticeId = reply.rows[0]!.notice_id;
    const read = (suffix: string) => native.call(recipient, 'GET', path + suffix);
    const unread = '?selection=unread&limit=20';
    // One real survivor. Grow a tied newer prefix without a marker, then keep
    // all those receipts and grow the lower range behind a precise bulk mark.
    const growHistory = async (prefix: 'acknowledged' | 'seen') => {
      const report = await checkGrowth(native.db, {
        name: `Unread list and count behind ${prefix} replies`,
        scales: [256, 1024, 4096],
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        repetitions: 1,
        warmups: 1,
        grow: async (target, scale, previous) => {
          const ids = Array.from({ length: scale - previous }, () => newId(route));
          await target.admin.query(
            `INSERT INTO content.notice(route,recipient_id,notice_id,kind,source_id,created_at,acknowledged_at)
             SELECT $1,$2,id,'reply',id,$4::timestamptz,$5::timestamptz FROM unnest($3::uuid[]) AS n(id)`,
            [
              route,
              recipient,
              ids,
              prefix === 'seen' ? '2026-10-01T00:10:00.000627Z' : '2026-10-01T00:10:00.000630Z',
              prefix === 'seen' ? null : '2026-10-02T00:00:00Z',
            ],
          );
        },
        operation: async () => {
          for (const query of [unread, unread + '&kind=reply']) {
            const page = await read(query);
            expect(page.status).toBe(200);
            expect(page.value).toMatchObject({ items: [{ id: noticeId, unread: true }], next: null });
          }
          const summary = await read('/count');
          expect(summary.status).toBe(200);
          expect(summary.value).toMatchObject({ count: 1, capped: false, basis: 'current-visible-unread' });
          return summary.value.count;
        },
      });
      expect(report.samples.map((sample) => sample.scale)).toEqual([256, 1024, 4096]);
    };

    await growHistory('acknowledged');
    // Returning after withdrawal must disclose nothing and must not mark the survivor.
    await native.db.admin.query(
      `INSERT INTO access.resource_denial (route,resource_id,subject_id,action,reason,valid,transaction_id)
       VALUES ($1,$2,$3,'thread:read','resource','(,)',$3)`,
      [routeOf(thread.id), thread.id, recipient],
    );
    expect((await read(unread)).value).toMatchObject({ items: [], next: null });
    expect((await read('/count')).value).toMatchObject({ count: 0, capped: false, basis: 'current-visible-unread' });
    expect((await read('/' + noticeId)).status).toBe(404);
    await native.db.admin.query(
      "DELETE FROM access.resource_denial WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='thread:read'",
      [routeOf(thread.id), thread.id, recipient],
    );
    expect((await read(unread)).value.items).toMatchObject([{ id: noticeId, unread: true }]);

    const marker = newId(route);
    await native.db.admin.query(
      `INSERT INTO content.notice(route,recipient_id,notice_id,kind,source_id,created_at)
           VALUES ($1,$2,$3,'reply',$3,'2026-10-01T00:10:00.000628Z')`,
      [route, recipient, marker],
    );
    await markNoticesSeen(native.db.pool, recipient, marker, {
      idempotencyKey: crypto.randomUUID(),
      deadline: Date.now() + 3_000,
      at: new Date(),
    });
    await growHistory('seen');

    // No instant permits an empty count: the unread reply exists until the same
    // writer transaction fences the viewer and acknowledges it. The starting
    // snapshot still sees the reply, and the post-hydration viewer check refuses it.
    let crossed = false;
    let retained = 0;
    const revoked = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        async query(sql, _operands, dispatch) {
          if (crossed || !sql.includes('WITH frontier AS MATERIALIZED')) return dispatch();
          crossed = true;
          await native.db.admin.query(
            `WITH fenced AS (
             UPDATE access.account SET authn_fenced=true WHERE (route,account_id)=($1,$2)
             RETURNING route,account_id
           )
           UPDATE content.notice AS n SET acknowledged_at=now() FROM fenced
           WHERE (n.route,n.recipient_id,n.notice_id)=(fenced.route,fenced.account_id,$3)`,
            [route, recipient, noticeId],
          );
          const result = await dispatch();
          retained = (result as { rows: unknown[] }).rows.length;
          return result;
        },
      },
      () => read('/count'),
    );
    expect(crossed).toBe(true);
    expect(retained).toBe(1);
    expect(revoked.status).toBe(404);
    await native.db.admin.query('UPDATE access.account SET authn_fenced=false WHERE (route,account_id)=($1,$2)', [
      route,
      recipient,
    ]);

    const seen = await read('/count');
    expect(seen.status).toBe(200);
    expect(seen.value).toMatchObject({ count: 0, capped: false, basis: 'current-visible-unread' });
  } finally {
    await native.close();
  }
}, 300_000);
