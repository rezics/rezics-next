import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('private review selection fills past strangers, binds cursors and drops an unfollowed author', async () => {
  const world = await realmBoardWorld();
  try {
    const subjectId = await world.subject('wd:Q95074');
    const reviewer = await world.person();
    const { subject } = await ensureAccountAgent(world.db.pool, {
      account: reviewer.accountId,
      name: 'Harbour critic',
      kind: 'person',
    });
    const follow = '/v1/follows/' + subject.id;
    await world.checked('PUT', follow, undefined, 200);
    const publish = async (author: typeof reviewer, hour: number) => {
      await world.checked('POST', '/v1/grants', {
        resource: { id: GLOBAL_CONTEXT, route: 0 },
        subject: { kind: 'account', id: author.accountId },
        actions: ['thread:create'],
        valid: '(,)',
      });
      const { thread } = await world.checked(
        'POST',
        '/v1/threads',
        {
          title: 'The harbour',
          body: fromPlainText('The tide turns.'),
          subjectId,
          placeId: GLOBAL_CONTEXT,
          kind: 'review',
          licence: 'MIT',
          visibility: 'published',
        },
        201,
        { bearer: author.bearer },
      );
      await world.db.admin.query(
        `INSERT INTO content.subject_thread
         (route,subject_id,thread_route,thread_id,place_id,kind,last_activity_at,source_epoch,source_position,published_at)
         VALUES ($1,$2,$3,$4,$5,'review',$6,1,1,$6)`,
        [
          routeOf(subjectId),
          subjectId,
          routeOf(thread.id),
          thread.id,
          GLOBAL_CONTEXT,
          new Date(Date.UTC(2026, 9, 1, hour)),
        ],
      );
      return thread.id;
    };
    const followed = await publish(reviewer, 1);
    const recent = await publish(world.owner, 2);
    const base =
      '/v1/subjects/' + subjectId + '/threads?place=' + GLOBAL_CONTEXT + '&kind=review&limit=1&reviewTotal=1';
    const all = await world.checked('GET', base, undefined, 200);
    expect(all.threads).toMatchObject([{ id: recent }]);
    const filtered = base + '&following=1';
    const { value, response } = await world.call('GET', filtered);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(value).toMatchObject({ following: true, threads: [{ id: followed }], next: null });
    expect(value).not.toHaveProperty('reviewTotal');
    expect(value).not.toHaveProperty('reviewTags');
    await world.checked('GET', filtered + '&cursor=' + encodeURIComponent(all.next), undefined, 400);
    await world.checked('DELETE', follow, undefined, 200);
    expect((await world.checked('GET', filtered, undefined, 200)).threads).toEqual([]);
  } finally {
    await world.close();
  }
}, 180_000);
