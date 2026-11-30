import { expect, setDefaultTimeout, test } from 'bun:test';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import {
  readOpeningPublicationTakedown,
  readPublicOpeningPublication,
  type OpeningPublicationTakedown,
  type PublicOpeningPublicationLocator,
} from '../../src/content/public-opening-publication.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeGrantor } from './support/native-system.ts';
import { postPublicationFixture, publicationType } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);

const takedownType = 'com.rezics.content.moderation.takedown.v1';
const restrictionType = 'com.rezics.content.moderation.revision-restricted.v1';

async function publicationEvent(pool: Pool, targetId: string, type = publicationType) {
  const rows = (
    await pool.query<PublicOpeningPublicationLocator & { occurredAt: string }>(
      `SELECT partition_no AS partition, epoch, position::text, id AS "eventId",
              to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
       FROM core.outbox WHERE partition_no=$1 AND type=$3
         AND (subject=$2 OR (type='com.rezics.content.moderation.takedown.v1' AND data->>'targetId'=$2))`,
      [partitionOf(routeOf(targetId)!), targetId, type],
    )
  ).rows;
  expect(rows).toHaveLength(1);
  const { occurredAt, ...locator } = rows[0]!;
  return { occurredAt, locator };
}

test('current public opening evidence retains the authentic first publication and respects native takedown', async () => {
  const f = await postPublicationFixture();
  try {
    const dependencies = {
      pool: f.pool,
      access: realmAwareContentAccess(f.system.access),
      tokens: f.system.tokenKeys,
      clock: () => new Date(),
    };
    const event = (postId: string, type?: string) => publicationEvent(f.pool, postId, type);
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

test('exact whole-post withdrawal evidence remains readable after a native appeal reversal', async () => {
  const f = await postPublicationFixture();
  try {
    const thread = await f.thread();
    const post = thread.firstPost;
    const { locator: publication } = await publicationEvent(f.pool, post.id);
    const read = (takedown: PublicOpeningPublicationLocator, original = publication) =>
      readOpeningPublicationTakedown(
        { pool: f.pool },
        { publication: original, takedown },
        { deadline: Date.now() + 30_000 },
      );
    const current = () => f.call('GET', `/v1/posts/${post.id}`, undefined, { anonymous: true });
    const takeDown = async (kind: 'post' | 'thread', id: string) => {
      await f.command(`/v1/${kind}s/${id}:takeDown`, { reason: 'Review public contribution' }, 200);
      return (await publicationEvent(f.pool, id, takedownType)).locator;
    };

    expect((await current()).status).toBe(200);
    expect(await read(publication)).toBeNull();
    const reply = await f.reply(thread.id);
    const { locator: replyPublication } = await publicationEvent(f.pool, reply.id);
    const replyTakedown = await takeDown('post', reply.id);
    expect(replyTakedown.partition).toBe(publication.partition);
    expect(await read(replyTakedown)).toBeNull();
    expect(await read(replyTakedown, replyPublication)).toBeNull();
    expect((await current()).status).toBe(200);

    const takedown = await takeDown('post', post.id);
    expect((await current()).status).toBe(404);
    const evidence = {
      accountId: f.author.actor.accountId,
      publication,
      correctionEventId: takedown.eventId,
      reason: 'source_withdrawn',
    } satisfies OpeningPublicationTakedown;
    expect(await read(takedown)).toEqual(evidence);
    expect(await read({ ...takedown, position: String(BigInt(takedown.position) - 1n) })).toBeNull();

    const decisions = (
      await f.pool.query<{ decision_id: string }>(
        `SELECT decision_id FROM content.moderation_decision
         WHERE route=$1 AND target_kind='post' AND target_id=$2 AND revision_id IS NULL`,
        [routeOf(post.id), post.id],
      )
    ).rows;
    expect(decisions).toHaveLength(1);
    const appeal = await f.command(`/v1/moderation-decisions/${decisions[0]!.decision_id}:appeal`, {
      statement: 'Please reconsider this post decision.',
    });
    const moderator = f.system.actors.moderator;
    await grantAccountActions(
      f.system.kernel,
      nativeGrantor(f.system),
      { route: routeOf(post.id)!, id: post.id },
      moderator.actor.accountId,
      ['moderation:takedown'],
    );
    const resolved = await f.system.kernel.handle(
      new Request(`https://content.test/v1/moderation-appeals/${appeal.id}:resolve`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${moderator.bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
        body: JSON.stringify({ outcome: 'reverse', statement: 'The contribution can be restored.' }),
      }),
    );
    expect(resolved.status, await resolved.text()).toBe(200);
    expect((await current()).status).toBe(200);
    expect(await read(takedown)).toEqual(evidence);

    await f.command(
      `/v1/posts/${post.id}:restrictRevision`,
      { revisionId: post.revisionId, mode: 'public', reason: 'Restrict this revision only' },
      200,
    );
    const { locator: restriction } = await publicationEvent(f.pool, post.id, restrictionType);
    expect(await read(restriction)).toBeNull();
    const threadTakedown = await takeDown('thread', thread.id);
    expect(await read(threadTakedown)).toBeNull();
  } finally {
    await f.close();
  }
});
