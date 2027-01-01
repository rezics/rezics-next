import { fromPlainText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('Page subscriptions share Library follows, retain priority and clear after disclosure loss', async () => {
  const f = await postPublicationFixture();
  try {
    const owner = '/v1/accounts/' + f.author.actor.accountId + '/pages';
    const reader = f.system.actors.other.actor.accountId;
    const settings = {
      name: 'Studio journal',
      description: '',
      language: 'en',
      visibility: 'public',
      blogEnabled: true,
      commentsEnabled: false,
    };
    const { pageId, versionId } = await f.command(owner, { op: 'createPage', settings }, 200);
    const extra = await f.command(owner, { op: 'createPage', settings: { ...settings, name: 'Calendar' } }, 200);
    const created = await f.command(
      owner,
      {
        op: 'createArticle',
        pageId,
        slug: 'summer',
        kind: 'article',
        language: 'en',
        draft: {
          title: 'Summer',
          summary: '',
          body: fromPlainText('At the studio'),
          commentsEnabled: false,
          licence: 'MIT',
          subjectIds: [],
          filing: { policyRevision: 0, choices: [] },
        },
      },
      200,
    );
    await f.command(
      owner,
      {
        op: 'publish',
        pageId,
        articleId: created.articleId,
        revisionId: created.revisionId,
        expectedVersionId: created.versionId,
        visibility: 'public',
      },
      200,
    );

    const call = async (method: string, path: string, key = crypto.randomUUID()) => {
      const result = await f.call(method, path, undefined, { other: true, key });
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value;
    };
    const path = '/v1/follows/' + pageId;
    const count = async () => {
      const result = await f.call('GET', '/v1/pages?op=analytics&pageId=' + pageId);
      expect(result.status, JSON.stringify(result.value)).toBe(200);
      return result.value;
    };
    const relationship = () => call('GET', '/v1/pages?op=relationship&pageId=' + pageId);
    const inventory = '/v1/pages?op=following';
    const full = '/v1/follows?targetType=page&view=FULL';
    const clear = path + '?targetType=page';

    // A no-effect receipt must never remove a later follow on replay.
    const absentKey = crypto.randomUUID();
    const absent = await call('DELETE', clear, absentKey);
    expect(absent.follow).toMatchObject({ targetId: pageId, targetType: 'page', state: 'unfollowed' });
    await call('PUT', path + '?pageSubscription=no');
    expect(await call('DELETE', clear, absentKey)).toEqual(absent);
    expect(await relationship()).toMatchObject({ following: true, subscribed: false });
    expect(await count()).toMatchObject({ followers: 1, subscribers: 0 });
    expect((await call('GET', full)).follows).toMatchObject([
      {
        ownerId: reader,
        target: { id: pageId, type: 'page', label: settings.name },
        destination: { kind: 'page', pageId },
      },
    ]);

    const key = crypto.randomUUID();
    const subscribed = await call('PUT', path + '?pageSubscription=yes', key);
    await call('PUT', path);
    await call('PUT', '/v1/follows/' + extra.pageId + '?pageSubscription=no');
    expect(await count()).toMatchObject({ followers: 1, subscribers: 1 });
    const first = await call('GET', inventory + '&limit=1');
    expect(first.items).toMatchObject([{ id: pageId, subscribed: true, latest: { title: 'Summer' } }]);
    const next = await call('GET', inventory + '&limit=1&cursor=' + encodeURIComponent(first.next));
    expect(next.items).toMatchObject([{ id: extra.pageId, subscribed: false, latest: null }]);
    await call('DELETE', '/v1/follows/' + extra.pageId);

    await f.command(
      owner,
      {
        op: 'updatePage',
        pageId,
        expectedVersionId: versionId,
        settings: { ...settings, name: 'Private plans', visibility: 'private' },
      },
      200,
    );
    expect((await call('GET', inventory)).items).toEqual([{ id: pageId, unavailable: true }]);
    expect((await call('GET', full)).follows).toMatchObject([
      {
        targetId: pageId,
        target: null,
        destination: { kind: 'unavailable' },
      },
    ]);
    expect(await call('PUT', path + '?pageSubscription=yes', key)).toEqual(subscribed);
    expect((await f.call('PUT', path + '?pageSubscription=yes', undefined, { other: true })).status).toBe(404);

    // The ordinary Library removal and Page retry paths both operate on the same owner point.
    for (const url of [path, clear, '/v1/follows/' + f.author.actor.accountId + '?targetType=page']) {
      const result = await call('DELETE', url);
      expect(result.follow).toMatchObject({ targetType: 'page', ownerId: reader, state: 'unfollowed' });
      expect(result.follow).not.toHaveProperty('target');
    }
    expect((await call('GET', inventory)).items).toEqual([]);
    expect(await count()).toMatchObject({ followers: 0, subscribers: 0 });
  } finally {
    await f.close();
  }
}, 180_000);
