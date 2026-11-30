import { expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { grantResource } from './support/native-board-host.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

test('only the submitting account can read each current exact appeal receipt', async () => {
  const f = await replyNoticeFixture();
  try {
    const { actor: reviewer, recipient: author, principal: decider, grant } = f.accounts;
    for (const [action, status] of [
      ['uphold', 'upheld'],
      ['reverse', 'reversed'],
    ] as const) {
      const { firstPost } = await f.thread(author);
      const target = grantResource(firstPost.id);
      await grant(decider, 'moderation:takedown', target);
      await grant(reviewer, 'moderation:takedown', target);
      const takedown = await f.call(decider, 'POST', `/v1/posts/${target.id}:takeDown`, {
        reason: 'Retained private takedown statement',
      });
      expect(takedown).toMatchObject({ status: 200 });
      const { rows } = await f.db.admin.query<{ decision_id: string }>(
        'SELECT decision_id FROM content.moderation_decision WHERE route=$1 AND target_id=$2',
        [target.route, target.id],
      );
      expect(rows).toHaveLength(1);
      const decisionId = rows[0]!.decision_id;
      const decisionPath = `/v1/moderation-decisions/${decisionId}`;
      const submitted = await f.call(author, 'POST', `${decisionPath}:appeal`, { statement: 'Please reconsider' });
      expect(submitted).toMatchObject({ status: 201, value: { id: expect.any(String) } });
      const appealId = submitted.value.id as string;
      const receiptPath = `/v1/moderation-appeals/${appealId}`;
      expect(await f.call(author, 'GET', decisionPath)).toMatchObject({
        status: 200,
        value: { appeal: { id: appealId } },
      });

      const pending = await f.call(author, 'GET', receiptPath);
      expect(pending.status).toBe(200);
      expect(pending.headers.get('cache-control')).toBe('private, no-store');
      expect(pending.headers.get('rezics-session-token')).toBeTruthy();
      expect(pending.value).toEqual({ id: appealId, decisionId, status: 'pending' });
      const denied = await f.call(reviewer, 'GET', receiptPath);
      const unknown = await f.call(reviewer, 'GET', `/v1/moderation-appeals/${newId(routeOf(appealId)!)}`);
      expect(denied).toMatchObject({ status: 404, value: { code: 'not_found' } });
      expect(unknown.status).toBe(denied.status);
      expect(unknown.value.code).toBe(denied.value.code);
      expect((await f.call(null, 'GET', receiptPath)).status).toBe(401);

      const resolved = await f.call(reviewer, 'POST', `${receiptPath}:resolve`, {
        outcome: action,
        statement: 'Private independent review',
      });
      expect(resolved).toMatchObject({ status: 200, value: { id: appealId } });
      const finished = await f.call(author, 'GET', receiptPath);
      expect(finished.status).toBe(200);
      expect(finished.value).toEqual({ id: appealId, decisionId, status });
      expect((await f.call(reviewer, 'GET', receiptPath)).status).toBe(404);
      if (action === 'reverse')
        expect(await f.readWithScopes(author, receiptPath, ['thread:read'])).toMatchObject({
          status: 404,
          value: { code: 'not_found' },
        });
    }
  } finally {
    await f.close();
  }
}, 120_000);
