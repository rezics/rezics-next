import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import counts from '../../src/content/reaction-count-page.sql';
import posts from '../../src/content/read-post-batch.sql';
import revisions from '../../src/content/read-revision-batch.sql';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

test('a reply page rechecks its off-page ancestors and exact buyer evidence before exposing bodies', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { pool } = world.system.database;
  const path = `/v1/threads/${world.mainTarget.threadId}/posts`;
  const member = { bearer: world.other.bearer };
  const create = async (text: string, parentId?: string) => {
    const body = fromPlainText(text);
    const { post } = await world.command<{ post: { id: string; parentId: string | null } }>('POST', path, {
      body,
      licence: 'CC0-1.0',
      subjectIds: [],
      ...(parentId ? { parentId } : {}),
    });
    return { id: post.id, parentId: parentId ?? null, body };
  };
  try {
    const top = await create('Root reply');
    const parent = await create('Intermediate parent', top.id);
    const firstChild = await create('First nested reply', parent.id);
    const secondChild = await create('Second nested reply', parent.id);
    const free = await create('Still visible');
    const first = await world.call('GET', path + '?limit=3', member);
    expect(first.response.status, first.text).toBe(200);
    expect(first.value?.posts.map((row: { id: string }) => row.id)).toEqual([
      world.mainTarget.postId,
      top.id,
      parent.id,
    ]);
    expect(first.value?.next).toBeString();
    const next = path + '?limit=3&cursor=' + encodeURIComponent(first.value!.next);
    const read = () => world.call('GET', next, member);
    const trace = observeSql(pool);
    try {
      const before = await read();
      expect(before.response.status, before.text).toBe(200);
      expect(before.value?.posts).toMatchObject([firstChild, secondChild, free]);
      expect(before.value?.next).toBeNull();
      const buyers = trace.records.filter(({ statement }) => statement.includes("content_post->'benefit'"));
      // Only selected posts receive a buyer probe. Both off-page parents need ordinary, independent access.
      expect(buyers).toHaveLength(6);
      for (const { id } of [firstChild, secondChild, free])
        expect(buyers.filter(({ parameters }) => parameters.includes(id))).toHaveLength(2);
      const pathBatches = trace.records.filter(({ statement }) => statement === posts.sql);
      expect(pathBatches).toHaveLength(9);
      for (const offset of [0, 3, 6]) {
        expect(
          pathBatches
            .slice(offset, offset + 3)
            .map(({ parameters }) => JSON.parse(String(parameters[0])).map((key: { id: string }) => key.id)),
        ).toEqual([[firstChild.id, secondChild.id, free.id], [parent.id], [top.id]]);
      }
      const bodyBatches = trace.records.filter(
        ({ statement, parameters }) =>
          statement === revisions.sql && parameters[revisions.params.indexOf('include_body')] === true,
      );
      expect(bodyBatches).toHaveLength(2);
      trace.armFault({
        match: { statement: buyers[0]!.statement },
        boundary: 'before',
        error: new AccessUnavailableError('overloaded'),
      });
      const refused = await read();
      expect(refused.response.status, refused.text).toBe(503);
      expect(refused.value).not.toHaveProperty('posts');
      expect((await read()).value?.posts).toMatchObject([firstChild, secondChild, free]);

      // Withdraw the ancestor after initial authorization but before the final retained read.
      const hold = trace.hold({ statement: counts.sql }, 'after');
      const pending = read();
      try {
        await Promise.race([
          hold.entered,
          pending.then(() => {
            throw new Error('Post page never reached reaction hydration');
          }),
        ]);
        const key = crypto.randomUUID();
        const withdraw = () =>
          world.command(
            'POST',
            `/v1/posts/${parent.id}:takeDown`,
            { reason: 'Withdraw this ancestor' },
            {
              key,
              bearer: world.governance.bearer,
              expectedStatus: 200,
            },
          );
        const removed = await withdraw();
        expect(await withdraw()).toEqual(removed);
        const audit = await pool.query(
          `SELECT reach.actor_account_id, reach.action, decision.security_revision::text AS revision
             FROM access.governance_reach reach
             LEFT JOIN content.moderation_decision decision
               ON decision.route=reach.route AND decision.target_id=reach.resource_id
              AND decision.recorded_transaction_id=reach.transaction_id
            WHERE reach.route=$1 AND reach.resource_id=$2`,
          [routeOf(parent.id), parent.id],
        );
        expect(audit.rows).toEqual([
          {
            actor_account_id: world.governance.accountId,
            action: 'moderation:takedown',
            revision: removed.securityRevision,
          },
        ]);
        const discovery = await pool.query(
          'SELECT 1 FROM content.realm_discovery_operation WHERE route=$1 AND target_id=$2',
          [routeOf(parent.id), parent.id],
        );
        expect(discovery.rows).toEqual([]);
      } finally {
        hold.release();
      }
      const after = await pending;
      expect(after.response.status, after.text).toBe(200);
      expect(after.value?.posts).toMatchObject([free]);
      expect(after.text).not.toContain(firstChild.id);
      expect(after.text).not.toContain(secondChild.id);
    } finally {
      await trace.close();
    }
    const guest = await world.call('GET', path + '?limit=3');
    expect(guest.response.status, guest.text).toBe(200);
    expect(guest.value?.posts[2]).toMatchObject({ id: parent.id, availability: 'withheld', body: null, sha256: null });
    expect(guest.text).not.toContain('Intermediate parent');
    expect(guest.text).not.toContain('viewerReaction');
  } finally {
    await world.system.close();
  }
}, 180_000);
