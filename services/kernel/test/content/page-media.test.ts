import { expect, test } from 'bun:test';
import { blogImagePath, type ArticleDraft, type PageCommand } from '@rezics/blog';
import { fromPlainText, normalizeDocument } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

const draft: ArticleDraft = {
  title: 'The coast',
  body: fromPlainText('The coast', 'blocks'),
  summary: '',
  licence: 'MIT',
  commentsEnabled: true,
  subjectIds: [],
  filing: { policyRevision: 0, choices: [] },
};

test('Blog image access follows the selected release and the current team, including contributor uploads', async () => {
  const f = await postPublicationFixture();
  try {
    const owner = f.author.actor.accountId;
    const author = f.system.actors.other.actor.accountId;
    const write = (input: PageCommand, status = 200) => f.command('/v1/accounts/' + owner + '/pages', input, status);
    async function contribute(input: PageCommand) {
      const response = await f.call('POST', '/v1/accounts/' + author + '/pages', input, { other: true });
      expect(response.status, JSON.stringify(response.value)).toBe(200);
      return response.value;
    }
    const created = await write({
      op: 'createPage',
      settings: {
        name: 'Atlas',
        description: '',
        language: 'en',
        visibility: 'public',
        commentsEnabled: true,
        blogEnabled: true,
      },
    });
    const pageId = created.pageId;
    const team = await write({
      op: 'setTeam',
      pageId,
      expectedVersionId: created.versionId,
      grants: [{ accountId: author, role: 'author' }],
    });
    const start = { op: 'createArticle', kind: 'article', language: 'en', pageId, draft } as const;
    const privateArticle = await write({ ...start, slug: 'enclave' });
    const article = await contribute({ ...start, slug: 'islands' });
    const articleId = article.articleId;
    const reserve = (containerId: string) =>
      f.call(
        'POST',
        '/v1/media',
        {
          containerId,
          purpose: 'blog-image',
          mediaType: 'image/png',
          byteCount: 256,
        },
        { other: true },
      );
    expect((await reserve(privateArticle.articleId)).status).toBe(403);
    const image = await reserve(articleId);
    expect(image.status, JSON.stringify(image.value)).toBe(201);
    const id = image.value.media.id;
    // Stand in for native image processing. Reservation, claim and disclosure use the public endpoints.
    await f.pool.query(
      `UPDATE content.media SET state='available', actual_byte_count=byte_count,
        sha256=repeat('a',64),width=32,height=24 WHERE route=$1 AND media_id=$2`,
      [routeOf(id), id],
    );
    await f.pool.query(
      `INSERT INTO content.media_variant (route,media_id,format,width,height,media_type,byte_count,sha256,key,transaction_id)
       VALUES ($1,$2,'webp',32,24,'image/webp',32,repeat('b',64),$3,$2)`,
      [routeOf(id), id, 'm/' + id + '/webp-32'],
    );
    const get = (viewer: 'owner' | 'author' | 'guest', variant = 'blog') =>
      f.call('GET', '/v1/media/' + id + ':authorizeDownload?variant=' + variant, undefined, {
        anonymous: viewer === 'guest',
        other: viewer === 'author',
      });
    expect((await get('author')).value).toMatchObject({
      key: 'm/' + id + '/webp-32',
      cacheControl: 'private, no-store',
    });
    expect((await get('owner')).status).toBe(404);
    expect((await get('guest')).status).toBe(404);
    const coverUrl = blogImagePath(id);
    const illustrated = {
      ...draft,
      coverUrl,
      body: normalizeDocument({
        version: 'rezics-document-v1',
        profile: 'blocks',
        doc: {
          type: 'doc',
          content: [{ type: 'image', attrs: { id: 'photo', src: coverUrl, alt: 'A cove at low tide' } }],
        },
      }),
    };
    const save = {
      op: 'saveArticle',
      pageId,
      articleId,
      expectedVersionId: article.versionId,
      draft: illustrated,
    } as const;
    // Even a Page owner cannot claim another person's unsaved upload.
    expect((await write(save, 409)).code).toBe('media_unavailable');
    const saved = await contribute(save);
    expect((await get('owner')).status).toBe(200);
    expect((await get('guest')).status).toBe(404);
    await write({ ...save, articleId: privateArticle.articleId, expectedVersionId: privateArticle.versionId }, 409);
    const release = { op: 'publish', pageId, articleId, visibility: 'public', revisionId: saved.revisionId } as const;
    const scheduled = await write({
      ...release,
      expectedVersionId: saved.versionId,
      publishAt: new Date(Date.now() + 86_400_000).toISOString(),
    });
    expect((await get('guest')).status).toBe(404);
    const live = await write({ ...release, expectedVersionId: scheduled.versionId });
    expect((await get('guest')).status).toBe(200);
    expect((await get('guest', 'webp-32')).status).toBe(404);
    expect((await get('guest', 'original')).status).toBe(404);
    const correction = await write({ ...release, revisionId: article.revisionId, expectedVersionId: live.versionId });
    expect((await get('guest')).status).toBe(404);
    const restored = await write({ ...release, expectedVersionId: correction.versionId });
    await write({ op: 'withdraw', pageId, articleId, expectedVersionId: restored.versionId });
    expect((await get('guest')).status).toBe(404);
    const revoked = await write({ op: 'setTeam', pageId, expectedVersionId: team.versionId, grants: [] });
    expect((await get('author')).status).toBe(404);
    expect((await reserve(articleId)).status).toBe(403);
    expect((await get('owner')).status).toBe(200);
    await write({ op: 'trashPage', pageId, expectedVersionId: revoked.versionId });
    expect((await get('owner')).status).toBe(404);
  } finally {
    await f.close();
  }
}, 180_000);
