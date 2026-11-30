import { expect, setDefaultTimeout, test } from 'bun:test';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import {
  readPublicOpeningPublication,
  type PublicOpeningPublicationLocator,
} from '../../src/content/public-opening-publication.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { postPublicationFixture, publicationType } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);

test('current public opening evidence retains the authentic first publication and respects native takedown', async () => {
  const f = await postPublicationFixture();
  try {
    const dependencies = {
      pool: f.pool,
      access: realmAwareContentAccess(f.system.access),
      tokens: f.system.tokenKeys,
      clock: () => new Date(),
    };
    async function event(postId: string, type = publicationType) {
      const rows = (
        await f.pool.query<PublicOpeningPublicationLocator & { occurredAt: string }>(
          `SELECT partition_no AS partition, epoch, position::text, id AS "eventId",
                  to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
           FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type=$3`,
          [partitionOf(routeOf(postId)!), postId, type],
        )
      ).rows;
      expect(rows).toHaveLength(1);
      const { occurredAt, ...locator } = rows[0]!;
      return { occurredAt, locator };
    }
    const read = (locator: PublicOpeningPublicationLocator, deadline = Date.now() + 30_000) =>
      readPublicOpeningPublication(dependencies, locator, { deadline });

    const draft = await f.thread('draft');
    const published = await f.revise(draft.firstPost, { visibility: 'published' });
    expect(published.status).toBe(200);
    const { locator, occurredAt } = await event(draft.firstPost.id);
    const expected = {
      accountId: f.author.actor.accountId,
      sourceEventId: locator.eventId,
      postId: draft.firstPost.id,
      occurredAt,
    };
    expect(await read(locator)).toEqual(expected);
    expect(await read({ ...locator, epoch: locator.epoch + 1 })).toBeNull();
    expect(await read({ ...locator, position: String(BigInt(locator.position) + 1n) })).toBeNull();
    const revision = await event(draft.firstPost.id, 'com.rezics.content.revision.created.v1');
    expect(await read(revision.locator)).toBeNull();
    const reply = await f.reply(draft.id);
    expect(await read((await event(reply.id)).locator)).toBeNull();
    await expect(read(locator, Date.now() - 1)).rejects.toBeInstanceOf(AccessUnavailableError);

    const updated = await f.revise(published.value.post, {});
    expect(updated.status).toBe(200);
    expect(updated.value.post.revisionId).not.toBe(published.value.post.revisionId);
    expect(await read(locator)).toEqual(expected);

    const realmPath = `/v1/realms/${f.realm.realmId}`;
    const { realm: currentRealm } = await f.command(realmPath, undefined, 200, 'GET');
    const { realm: protectedRealm } = await f.command(
      realmPath,
      { visibility: 'protected' },
      200,
      'PATCH',
      currentRealm.headRevisionId,
    );
    expect(protectedRealm.visibility).toBe('protected');
    expect(await f.state(draft.firstPost.id)).toMatchObject({
      visibility: 'published',
      thread_visibility: 'published',
    });
    expect(
      (
        await f.pool.query('SELECT visibility FROM content.board WHERE route=$1 AND board_id=$2', [
          routeOf(f.board.id),
          f.board.id,
        ])
      ).rows,
    ).toEqual([{ visibility: 'published' }]);
    expect((await f.call('GET', `/v1/posts/${draft.firstPost.id}`)).status).toBe(200);
    expect(await read(locator)).toBeNull();
    await f.command(realmPath, { visibility: 'public' }, 200, 'PATCH', protectedRealm.headRevisionId);
    expect(await read(locator)).toEqual(expected);

    expect(f.author.actor.scopes).toContain('moderation:takedown');
    await f.command(`/v1/threads/${draft.id}:takeDown`, { reason: 'Withdraw public contribution' }, 200);
    expect(await event(draft.firstPost.id)).toEqual({ locator, occurredAt });
    expect(await read(locator)).toBeNull();
  } finally {
    await f.close();
  }
});
