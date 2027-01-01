import type { ArticleDraft, PageClassification, PageCommand, PublishedSummary } from '@rezics/blog';
import { documentText, fromPlainText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { grantAccountActions } from './support/native-board-host.ts';
import { nativeGrantor } from './support/native-system.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

async function publicPage(f: Awaited<ReturnType<typeof postPublicationFixture>>) {
  const change = (input: PageCommand) => f.command('/v1/accounts/' + f.author.actor.accountId + '/pages', input, 200);
  const settings = {
    name: 'Field notes',
    description: '',
    language: 'en',
    visibility: 'public' as const,
    blogEnabled: true,
    commentsEnabled: true,
  };
  const { pageId } = await change({ op: 'createPage', settings });
  async function read(fields: Record<string, string>, status = 200) {
    const path = '/v1/pages?' + new URLSearchParams({ pageId, ...fields });
    const result = await f.call('GET', path, undefined, { anonymous: true });
    expect(result.status, JSON.stringify(result.value)).toBe(status);
    return result.value;
  }
  async function publish(slug: string, draft: ArticleDraft, publishAt?: string) {
    const created = await change({ op: 'createArticle', pageId, slug, draft, kind: 'article', language: 'en' });
    return change({
      op: 'publish',
      pageId,
      articleId: created.articleId,
      revisionId: created.revisionId,
      expectedVersionId: created.versionId,
      visibility: 'public',
      ...(publishAt ? { publishAt } : {}),
    });
  }
  return { pageId, settings, read, change, publish };
}

function draft(title: string, text: string): ArticleDraft {
  return {
    title,
    summary: '',
    body: fromPlainText(text),
    commentsEnabled: true,
    licence: 'MIT',
    subjectIds: [],
    filing: { policyRevision: 0, choices: [] },
  };
}

test('a sparse guest archive continues past a full window and resolves tied body and title matches', async () => {
  const f = await postPublicationFixture();
  try {
    const { pageId, read, change, publish } = await publicPage(f);
    const root = crypto.randomUUID();
    await change({
      op: 'setFields',
      pageId,
      policy: {
        revision: 0,
        fields: [
          {
            id: crypto.randomUUID(),
            name: 'Place',
            required: false,
            maximum: 1,
            options: [
              { id: root, label: 'Coast', managerOnly: false },
              { id: crypto.randomUUID(), label: 'Harbour', parentId: root, managerOnly: false },
            ],
          },
        ],
      },
    });
    const policy: PageClassification = (await read({ op: 'page' })).page.classification;
    const [coast, harbour] = policy.fields[0]!.options;
    const start = Date.now();
    await f.system.clock.setCommandTime(new Date(start).toISOString());
    const older = new Date((Math.floor(start / 60_000) + 2) * 60_000);
    const newer = new Date(older.getTime() + 1).toISOString();
    const filing = { policyRevision: policy.revision, choices: [harbour!.id] };
    const body = await publish('quay', { ...draft('Quay', 'The LANTERN returns'), filing }, older.toISOString());
    const title = await publish('light', { ...draft('Lantern', 'Back on shore'), filing }, older.toISOString());
    for (let n = 0; n < 64; n++) {
      const candidate = n % 2 ? draft('Elsewhere', 'Lantern') : draft('Tides', 'Full moon');
      if (n === 0) {
        // A visible heading cannot turn concealed text into a public search match.
        candidate.body.doc.content![0]!.content!.push({ type: 'text', text: 'Lantern', marks: [{ type: 'spoiler' }] });
      }
      candidate.filing = { policyRevision: policy.revision, choices: n % 2 ? [] : [harbour!.id] };
      await publish('tide-' + n, candidate, newer);
    }
    await f.system.clock.setCommandTime(newer);
    const filter = {
      op: 'entries',
      kind: 'article',
      language: 'en',
      month: older.toISOString().slice(0, 7),
      query: 'lantern',
      filters: coast!.id,
      descendants: 'yes',
      limit: '1',
    };
    const first = await read(filter);
    expect(first.items).toEqual([]);
    expect(typeof first.next).toBe('string');
    expect((await read({ ...filter, query: 'shore', cursor: first.next }, 400)).code).toBe('invalid_cursor');
    const second = await read({ ...filter, cursor: first.next });
    expect(typeof second.next).toBe('string');
    const third = await read({ ...filter, cursor: second.next });
    const ids = [...second.items, ...third.items].map((item: PublishedSummary) => item.articleId);
    expect(ids).toEqual([body.articleId, title.articleId].sort().reverse());
    expect(third.next).toBeNull();
    expect((await read({ ...filter, month: '2000-01' })).items).toEqual([]);
  } finally {
    await f.close();
  }
}, 180_000);

test('an imported article keeps its archive month across a scheduled correction without disclosing it early', async () => {
  const f = await postPublicationFixture();
  try {
    const { pageId, read, change, publish } = await publicPage(f);
    const originalDate = '2013-06-30T23:59:59.999Z';
    const first = await publish('tides', { ...draft('Tides', 'First edition'), originalDate });
    const { articleId } = first;
    const archive = { op: 'entries', month: '2013-06' };
    const edited = await change({
      op: 'saveArticle',
      pageId,
      articleId,
      expectedVersionId: first.versionId,
      draft: draft('Tides', 'Corrected edition'),
    });
    const due = new Date(Date.now() + 60_000).toISOString();
    await change({
      op: 'publish',
      pageId,
      articleId,
      revisionId: edited.revisionId,
      expectedVersionId: edited.versionId,
      visibility: 'public',
      publishAt: due,
    });
    expect((await read(archive)).items).toMatchObject([
      { articleId, publishedAt: originalDate, revisionId: first.revisionId },
    ]);
    expect((await read({ ...archive, query: 'Corrected' })).items).toEqual([]);
    await f.system.clock.setCommandTime(due);
    expect((await read(archive)).items).toMatchObject([
      { articleId, publishedAt: originalDate, updatedAt: due, revisionId: edited.revisionId },
    ]);
    expect((await read({ ...archive, month: due.slice(0, 7) })).items).toEqual([]);
    expect((await read({ op: 'entry', slug: 'tides' })).article).toMatchObject({
      publishedAt: originalDate,
      updatedAt: due,
    });
  } finally {
    await f.close();
  }
}, 180_000);

test('a scheduled unlisting ends public export at its boundary while a later private edit stays private', async () => {
  const f = await postPublicationFixture();
  try {
    const { pageId, settings, read, change, publish } = await publicPage(f);
    const subject = async () =>
      (
        await f.command('/v1/subjects', {
          type: 'rezics:Benchmark',
          labels: { en: crypto.randomUUID() },
        })
      ).subject.id as string;
    const visible = await subject();
    const hidden = await subject();
    const direct = { op: 'entry', slug: 'forecast' };
    const exported = { ...direct, export: 'yes' };
    const current = await publish(direct.slug, {
      ...draft('Morning', 'Calm seas'),
      subjectIds: [visible, hidden],
    });
    const original = await read(exported);
    expect(original.article.subjectIds).toEqual([visible, hidden]);
    const articleId = current.articleId;
    const corrected = await change({
      op: 'saveArticle',
      pageId,
      articleId,
      expectedVersionId: current.versionId,
      draft: draft('Evening', 'Rising seas'),
    });
    const due = Date.now() + 60_000;
    const scheduled = await change({
      op: 'publish',
      pageId,
      articleId,
      revisionId: corrected.revisionId,
      expectedVersionId: corrected.versionId,
      visibility: 'unlisted',
      publishAt: new Date(due).toISOString(),
    });
    const staged = await read(exported);
    expect(staged.stamp).not.toBe(original.stamp);
    await change({
      op: 'saveArticle',
      pageId,
      articleId,
      expectedVersionId: scheduled.versionId,
      draft: draft('Unreleased forecast', 'Draft content'),
    });
    expect((await read(exported)).stamp).toBe(staged.stamp);
    await grantAccountActions(
      f.system.kernel,
      nativeGrantor(f.system),
      { route: 0, id: GLOBAL_CONTEXT },
      f.author.actor.accountId,
      ['moderation:hide'],
    );
    await f.command('/v1/subjects/' + hidden + ':hide', { reason: 'Withhold this reference' }, 200);

    await f.system.clock.setCommandTime(new Date(due - 1).toISOString());
    const before = await read(exported);
    expect(before.article).toEqual({ ...original.article, subjectIds: [visible] });
    const publicList = { op: 'entries', export: 'yes' };
    expect((await read(publicList)).items).toMatchObject([{ articleId, revisionId: original.article.revisionId }]);

    await f.system.clock.setCommandTime(new Date(due).toISOString());
    const after = await read(publicList);
    expect(after.stamp).not.toBe(before.stamp);
    expect(after.items).toEqual([]);
    expect((await read(exported, 404)).code).toBe('not_found');
    const linked = await read(direct);
    expect(linked.article.revisionId).toBe(corrected.revisionId);
    expect(documentText(linked.article.body)).toBe('Rising seas');
    expect(linked.stamp).toBe(after.stamp);

    const disabled = await change({
      op: 'updatePage',
      pageId,
      expectedVersionId: linked.page.versionId,
      settings: { ...settings, blogEnabled: false },
    });
    expect((await read(direct)).page.blogEnabled).toBe(false);
    await read(publicList, 404);
    await change({
      op: 'updatePage',
      pageId,
      expectedVersionId: disabled.versionId,
      settings: { ...settings, visibility: 'private' },
    });
    await read(direct, 404);
  } finally {
    await f.close();
  }
}, 180_000);

test('a guest can resume a reply after signing in without recovering a withheld parent', async () => {
  const f = await postPublicationFixture();
  try {
    const { pageId, read, change, publish, settings } = await publicPage(f);
    const { articleId } = await publish('observations', draft('Observations', 'Notes from the field'));
    const article = { pageId, articleId };
    const thread = { op: 'comments', articleId };
    const actor = f.system.actors.other.actor.accountId;
    const path = '/v1/accounts/' + actor + '/pages';
    const parent = { op: 'comment', ...article, body: 'Are the samples dated?' };
    const initial = await read(thread);
    expect(initial).toMatchObject({ canComment: false, items: [] });
    expect((await f.call('POST', path, parent, { anonymous: true })).status).toBe(401);

    const request = { other: true, key: crypto.randomUUID() };
    const created = await f.call('POST', path, parent, request);
    expect(created.status).toBe(200);
    const parentId = created.value.commentId;
    expect((await f.call('POST', path, parent, request)).value).toEqual(created.value);
    const reply = await change({ op: 'comment', ...article, body: 'Yes, see table 2.', parentId });
    const first = await read({ ...thread, limit: '1' });
    expect(first.items).toMatchObject([{ id: reply.commentId, parentPreview: { body: parent.body } }]);
    const resume = { ...thread, pageId, startAt: parentId };
    const returned = await f.call('GET', '/v1/pages?' + new URLSearchParams(resume), undefined, { other: true });
    expect(returned.value).toMatchObject({
      canComment: true,
      items: [{ id: parentId, canRemove: true, canModerate: false }],
    });

    const hide = { op: 'moderate', action: 'hide', ...article, commentId: parentId } as const;
    expect((await f.call('POST', path, hide, { other: true })).status).toBe(403);
    await change(hide);
    await read(resume, 404);
    const hidden = await read(thread);
    expect(hidden.items).toMatchObject([{ id: reply.commentId, parentId: null }]);
    expect(hidden.items[0]).not.toHaveProperty('parentPreview');
    expect((await f.call('POST', path, { ...parent, parentId }, { other: true })).status).toBe(404);

    await change({ ...hide, action: 'restore' });
    const { page } = await read({ op: 'page' });
    await change({
      op: 'updatePage',
      pageId,
      expectedVersionId: page.versionId,
      settings: { ...settings, commentsEnabled: false },
    });
    expect((await f.call('POST', path, parent, { other: true })).status).toBe(403);
    expect((await read(thread)).items).toHaveLength(2);
    expect((await f.call('POST', path, { ...hide, action: 'remove' }, { other: true })).status).toBe(200);
    expect((await read(thread)).items).toMatchObject([{ id: reply.commentId, parentId: null }]);
  } finally {
    await f.close();
  }
}, 180_000);
