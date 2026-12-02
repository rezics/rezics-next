import { expect, setDefaultTimeout, test } from 'bun:test';
import {
  createSpatialSourceReader,
  type SpatialSource,
  type SpatialSourceOptions,
} from '../../src/geo/spatial-sources.ts';
import { realmAwareContentAccess } from '../../src/http/kernel.ts';
import type { Actor } from '../../src/request/access.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';

setDefaultTimeout(180_000);

test('spatial content uses the adopted source and ordinary readers through revision, protection and deletion', async () => {
  const fixture = await postPublicationFixture();
  try {
    const read = createSpatialSourceReader({
      pool: fixture.pool,
      access: realmAwareContentAccess(fixture.system.access),
      tokens: fixture.system.tokenKeys,
      clock: () => new Date(),
    });
    const actor = fixture.author.actor;
    const other = fixture.system.actors.other.actor;
    const readSource = (source: SpatialSource, options?: SpatialSourceOptions, viewer: Actor = actor) =>
      read(source, { actor: viewer, deadline: Date.now() + 30_000 }, options);

    const thread = await fixture.thread('draft');
    const draft: SpatialSource = {
      kind: 'discussion',
      threadId: thread.id,
      postId: thread.firstPost.id,
      revisionId: thread.firstPost.revisionId,
    };
    expect(await readSource(draft, { write: true })).toBeNull();
    const published = await fixture.revise(thread.firstPost, { visibility: 'published' });
    expect(published.status, JSON.stringify(published.value)).toBe(200);
    const source = { ...draft, revisionId: published.value.post.revisionId as string };

    expect(await readSource(draft, { write: true, requirePublic: true })).toBeNull();
    expect(await readSource(source, { write: true, requirePublic: true }, other)).toBeNull();
    const original = await readSource(source, { write: true, requirePublic: true });
    expect(original).toEqual({
      href: `/posts/${source.postId}/revisions/${source.revisionId}`,
      discussionHref: `/threads/${source.threadId}?post=${source.postId}#post-${source.postId}`,
      label: 'Publication',
    });
    const realmId: string = fixture.realm.realmId;
    expect(await readSource(source, { realmId })).toEqual(original);
    expect(await readSource(source, { realmId: newId(routeOf(realmId)!) })).toBeNull();
    const reply = await fixture.reply(thread.id);
    const newSource = { ...source, postId: reply.id, revisionId: reply.revisionId };
    expect(await readSource(newSource)).toBeNull();
    expect(await readSource({ ...newSource, kind: 'post' })).toMatchObject({
      href: `/posts/${reply.id}/revisions/${reply.revisionId}`,
    });

    const revised = await fixture.revise(published.value.post, {});
    expect(revised.status, JSON.stringify(revised.value)).toBe(200);
    expect(revised.value.post.revisionId).not.toBe(source.revisionId);
    expect(await readSource(source, { write: true })).toBeNull();
    expect(await readSource(source, { requirePublic: true })).toEqual(original);
    const exact = await fixture.call('GET', `/v1${original!.href}`, undefined, { anonymous: true });
    expect(exact.status).toBe(200);
    expect(exact.value.post).toMatchObject({ id: source.postId, revisionId: source.revisionId });
    const discussion = new URL(original!.discussionHref, 'https://content.test');
    expect(discussion.searchParams.get('post')).toBe(source.postId);
    const ordinary = await fixture.call('GET', `/v1${discussion.pathname}`);
    expect(ordinary.status).toBe(200);
    expect(ordinary.value.thread).toMatchObject({ id: source.threadId, firstPost: { id: source.postId } });

    const realmPath = `/v1/realms/${realmId}`;
    const { realm } = await fixture.command(realmPath, undefined, 200, 'GET');
    await fixture.command(realmPath, { visibility: 'protected' }, 200, 'PATCH', realm.headRevisionId);
    expect(await readSource(source, { requirePublic: true })).toBeNull();
    expect(await readSource(source, { realmId }, other)).toBeNull();
    expect(await readSource(source, { realmId })).toEqual(original);

    const removed = await fixture.system.kernel.handle(
      new Request(`https://content.test/v1/posts/${source.postId}`, {
        method: 'DELETE',
        headers: {
          authorization: `Bearer ${fixture.author.bearer}`,
          'idempotency-key': JSON.stringify(crypto.randomUUID()),
        },
      }),
    );
    expect(removed.status).toBe(204);
    expect(await readSource(source, { realmId })).toBeNull();
    expect((await fixture.call('GET', `/v1${original!.href}`)).status).toBe(404);
  } finally {
    await fixture.close();
  }
});
