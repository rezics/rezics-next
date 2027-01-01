import { expect, test } from 'bun:test';
import type { PageClassification } from '@rezics/blog';
import { fromPlainText } from '@rezics/document';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('a Page protects category changes across publication and never restores a retired choice by ID', async () => {
  const f = await postPublicationFixture();
  try {
    const owner = '/v1/accounts/' + f.author.actor.accountId + '/pages';
    const editorId = f.system.actors.other.actor.accountId;
    const editor = '/v1/accounts/' + editorId + '/pages';
    const { pageId, versionId } = await f.command(
      owner,
      {
        op: 'createPage',
        settings: {
          name: 'Journal',
          description: '',
          language: 'en',
          visibility: 'public',
          blogEnabled: false,
          commentsEnabled: false,
        },
      },
      200,
    );
    await f.command(
      owner,
      {
        op: 'setTeam',
        pageId,
        expectedVersionId: versionId,
        grants: [{ accountId: editorId, role: 'editor' }],
      },
      200,
    );
    const read = async (query: string, status = 200) => {
      const result = await f.call('GET', '/v1/pages?pageId=' + pageId + '&' + query, undefined, { anonymous: true });
      expect(result.status, JSON.stringify(result.value)).toBe(status);
      return result.value;
    };
    const policy = async (): Promise<PageClassification> => (await read('op=page')).page.classification;
    const parentId = crypto.randomUUID();
    const childId = crypto.randomUUID();
    const category = {
      id: crypto.randomUUID(),
      name: 'Category',
      required: true,
      maximum: 1,
      options: [
        { id: childId, label: 'Bulletin', parentId, managerOnly: false },
        { id: parentId, label: 'Staff', managerOnly: true },
        { id: crypto.randomUUID(), label: 'Letters', managerOnly: false },
      ],
    };
    const configure = { op: 'setFields', pageId, policy: { revision: 0, fields: [category] } };
    expect((await f.call('POST', editor, configure, { other: true })).status).toBe(403);
    await f.command(owner, configure, 200);
    await f.command(owner, configure, 412);
    const assigned = await policy();
    const field = assigned.fields[0]!;
    const bulletin = field.options[0]!;
    const ordinary = field.options[2]!;
    expect(bulletin.id).not.toBe(childId);
    expect(bulletin.parentId).toBe(field.options[1]!.id);
    const draft = (choice: string) => ({
      title: 'April',
      summary: '',
      body: fromPlainText('Spring has come.'),
      subjectIds: [],
      licence: 'MIT',
      commentsEnabled: false,
      filing: { policyRevision: assigned.revision, choices: [choice] },
    });
    const create = { op: 'createArticle', kind: 'article', language: 'en', slug: 'april', pageId };
    const asEditor = (body: unknown) => f.call('POST', editor, body, { other: true });
    expect((await asEditor({ ...create, draft: draft(bulletin.id) })).status).toBe(403);
    const initial = await asEditor({ ...create, draft: draft(ordinary.id) });
    expect(initial.status, JSON.stringify(initial.value)).toBe(200);
    const article = { pageId, articleId: initial.value.articleId };
    const saved = await f.command(
      owner,
      {
        op: 'saveArticle',
        ...article,
        expectedVersionId: initial.value.versionId,
        draft: draft(bulletin.id),
      },
      200,
    );
    const publish = { op: 'publish', ...article, visibility: 'public' };
    const live = await f.command(
      owner,
      {
        ...publish,
        expectedVersionId: saved.versionId,
        revisionId: saved.revisionId,
      },
      200,
    );
    const rollback = { ...publish, expectedVersionId: live.versionId, revisionId: initial.value.revisionId };
    expect((await asEditor(rollback)).status).toBe(403);

    const replace = (revision: number, options: typeof field.options) =>
      f.command(owner, { op: 'setFields', pageId, policy: { revision, fields: [{ ...field, options }] } }, 200);
    const renamed = [{ ...bulletin, label: 'News' }, ...field.options.slice(1)];
    await replace(assigned.revision, renamed);
    const current = await read('op=entry&slug=april');
    expect(current.page.classification.fields[0].options[0]).toEqual(renamed[0]);
    expect(current.article.filing.choices).toEqual([bulletin.id]);

    await replace(assigned.revision + 1, renamed.slice(1));
    await replace(assigned.revision + 2, renamed);
    const reintroduced = await read('op=entry&slug=april');
    const fresh = reintroduced.page.classification.fields[0].options[0];
    expect(fresh.id).not.toBe(bulletin.id);
    expect(reintroduced.article.revisionId).toBe(saved.revisionId);
    expect(reintroduced.article.filing.choices).toEqual([]);
    await read('op=entries&filters=' + bulletin.id, 400);
    expect((await read('op=entries&filters=' + fresh.id)).items).toEqual([]);
  } finally {
    await f.close();
  }
});
