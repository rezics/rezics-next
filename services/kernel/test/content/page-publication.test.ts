import { expect, test } from 'bun:test';
import type { ArticleDraft, PageCommand } from '@rezics/blog';
import { fromPlainText } from '@rezics/document';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

function draft(title: string): ArticleDraft {
  return {
    title,
    summary: '',
    body: fromPlainText(title, 'blocks'),
    licence: 'LicenseRef-All-Rights-Reserved',
    subjectIds: [],
    filing: { policyRevision: 0, choices: [] },
    commentsEnabled: true,
  };
}

test('an author can revise their own draft while a publisher selects and withdraws an exact earlier version', async () => {
  const f = await postPublicationFixture();
  try {
    const contributor = f.system.actors.other.actor.accountId;
    const owner = '/v1/accounts/' + f.author.actor.accountId + '/pages';
    const write = (input: PageCommand, status = 200) => f.command(owner, input, status);
    const asAuthor = async (input: PageCommand, status = 200) => {
      const result = await f.call('POST', '/v1/accounts/' + contributor + '/pages', input, { other: true });
      expect(result.status, JSON.stringify(result.value)).toBe(status);
      return result.value;
    };
    const { pageId, versionId } = await write({
      op: 'createPage',
      settings: {
        name: 'Observatory',
        description: '',
        language: 'en',
        visibility: 'public',
        commentsEnabled: true,
        blogEnabled: true,
      },
    });
    await write({
      op: 'setTeam',
      pageId,
      expectedVersionId: versionId,
      grants: [{ accountId: contributor, role: 'author' }],
    });
    async function read(fields: Record<string, string>, status = 200) {
      const path = '/v1/pages?' + new URLSearchParams({ pageId, ...fields });
      const result = await f.call(
        'GET',
        path,
        undefined,
        fields.op === 'entry' ? { anonymous: true } : { other: true },
      );
      expect(result.status, JSON.stringify(result.value)).toBe(status);
      return result.value;
    }
    const create = { op: 'createArticle', pageId, kind: 'page', language: 'en' } as const;
    const privatePage = await write({ ...create, slug: 'notes', draft: draft('Staff notes') });
    const slug = 'visiting';
    const original = draft('Visiting hours');
    const initial = await asAuthor({ ...create, slug, draft: original });
    const articleId = initial.articleId;
    const target = { pageId, articleId };
    const preview = { op: 'draft', articleId };
    const entry = { op: 'entry', slug };
    expect((await read({ op: 'articles' })).items).toMatchObject([{ articleId }]);
    await read({ op: 'draft', articleId: privatePage.articleId }, 404);
    await read({ ...preview, revisionId: privatePage.revisionId }, 404);
    await read(entry, 404);

    const edit = {
      op: 'saveArticle',
      ...target,
      expectedVersionId: initial.versionId,
      draft: draft('Proposed winter hours'),
    } as const;
    const head = await asAuthor(edit);
    await asAuthor(edit, 412);
    const selected = await read({ ...preview, revisionId: initial.revisionId });
    expect(selected).toMatchObject({ draft: original, article: { headRevisionId: head.revisionId } });
    const history = { op: 'revisions', articleId, limit: '1' };
    const first = await read(history);
    const second = await read({ ...history, cursor: first.next });
    expect([first.items[0].revisionId, second.items[0].revisionId].sort()).toEqual(
      [head.revisionId, initial.revisionId].sort(),
    );
    expect(second.next).toBeNull();

    const publish = { op: 'publish', ...target, visibility: 'public' } as const;
    const select = { ...publish, expectedVersionId: head.versionId, revisionId: initial.revisionId };
    await asAuthor(select, 403);
    await write({ ...select, revisionId: privatePage.revisionId }, 404);
    const live = await write(select);
    expect((await read(entry)).article.title).toBe(original.title);
    await asAuthor({ op: 'trashArticle', ...target, expectedVersionId: live.versionId }, 403);

    const stage = {
      ...publish,
      revisionId: head.revisionId,
      publishAt: new Date(Date.now() + 3_600_000).toISOString(),
    };
    const pending = await write({ ...stage, expectedVersionId: live.versionId });
    const cancelled = await write({ op: 'cancelSchedule', ...target, expectedVersionId: pending.versionId });
    expect((await read(preview)).article).toMatchObject({
      scheduled: null,
      current: { revisionId: initial.revisionId },
    });
    const queued = await write({ ...stage, expectedVersionId: cancelled.versionId });
    const withdrawn = await write({ op: 'withdraw', ...target, expectedVersionId: queued.versionId });
    await read(entry, 404);
    const trashed = await asAuthor({ op: 'trashArticle', ...target, expectedVersionId: withdrawn.versionId });
    await read(preview, 404);
    expect((await read({ op: 'articles', deleted: 'yes' })).items).toMatchObject([{ articleId }]);
    await asAuthor({ op: 'restoreArticle', ...target, expectedVersionId: trashed.versionId });
    expect((await read(preview)).article).toMatchObject({
      current: null,
      scheduled: null,
      headRevisionId: head.revisionId,
    });
    await read(entry, 404);
  } finally {
    await f.close();
  }
}, 180_000);
