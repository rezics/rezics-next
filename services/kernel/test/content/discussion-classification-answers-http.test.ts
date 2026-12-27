import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { capture } from '../support/growth.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('managed filters combine the Thread question flag with public acceptance of the exact selected revision', async () => {
  const w = await realmBoardWorld({ acceptedAnswers: true });
  try {
    const grant = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: w.owner.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    };
    await w.checked('POST', '/v1/grants', grant);
    const realmId = w.realm.realmId as string;
    const base = (id: string) => '/v1/realms/' + id;
    const list = (id: string, query = '', status = 200, bearer = w.owner.bearer) =>
      w.checked('GET', base(id) + '/discussionClassifications?' + query, undefined, status, { bearer });
    const configure = async (id: string) => {
      const labels = ['Bugs', 'General', ...Array.from({ length: 30 }, (_, n) => 'Section ' + n)];
      const section = {
        id: crypto.randomUUID(),
        name: 'Section',
        source: 'assignment',
        required: true,
        maximum: 1,
        options: labels.map((label) => ({ id: crypto.randomUUID(), label, managerOnly: false })),
      };
      await w.checked('PUT', base(id) + '/discussionFields', { policyRevision: 0, fields: [section] }, 200);
      return list(id);
    };
    const other = await w.checked('POST', '/v1/realms', {
      title: 'Other discussions',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const otherId = other.realm.realmId as string;
    expect((await configure(otherId)).supportsAnswerStatus).toBe(false);
    await list(otherId, 'questionsOnly=yes');
    await list(otherId, 'answerStatus=no-accepted-answer', 400);

    const directory = await configure(realmId);
    expect(directory).toMatchObject({ supportsAnswerStatus: true, discussions: [] });
    const bugs = directory.fields[0].options[0].id as string;
    const general = directory.fields[0].options[1].id as string;
    const subjectId = await w.subject('rezics:AIModel');
    const phrase = '甲'.repeat(256);
    const publish = async (choice: string, question: boolean) =>
      (
        await w.checked('POST', '/v1/threads', {
          placeId: realmId,
          title: question ? 'How do I recover this model?' : 'Recovery instructions',
          visibility: 'published',
          licence: 'MIT',
          body: fromPlainText('Recovery on this model. ' + phrase),
          subjectId,
          ...(question ? { question: true } : {}),
          classification: { policyRevision: 1, choices: [choice] },
        })
      ).thread;
    const question = await publish(bugs, true);
    const ordinary = await publish(general, false);
    const ids = async (query: string, bearer?: string) =>
      (await list(realmId, query, 200, bearer)).discussions.map((item: { id: string }) => item.id);
    const both = 'filters=' + bugs + ',' + general + '&match=any&subjectId=' + subjectId;
    const open = 'answerStatus=no-accepted-answer';
    const accepted = 'answerStatus=accepted';
    expect((await list(realmId, both + '&questionsOnly=yes&' + open)).discussions).toEqual([
      expect.objectContaining({ id: question.id, question: true }),
    ]);
    await list(realmId, 'fieldsOnly=yes&' + open, 400);
    await list(realmId, 'threadId=' + ordinary.id + '&questionsOnly=yes', 400);
    await list(realmId, 'answerStatus=unaccepted', 400);

    const { post } = await w.checked('POST', '/v1/threads/' + ordinary.id + '/posts', {
      body: fromPlainText('Try restoring the saved model.'),
      licence: 'MIT',
      visibility: 'published',
    });
    const measured = await capture(w.db, () => ids(both + '&' + open));
    expect(measured.value.sort()).toEqual([ordinary.id, question.id].sort());
    // A discussion with a reply and one without any reply need the same selection check.
    expect(
      measured.capture.statements.some((sql) => /FROM content\.post\b[^;]*ORDER BY created_at, post_id/i.test(sql)),
    ).toBe(false);
    await w.checked(
      'PUT',
      '/v1/threads/' + ordinary.id + '/accepted-answer',
      {
        expectedSelectionId: null,
        answer: { postId: post.id, revisionId: post.revisionId },
      },
      204,
    );
    await w.checked(
      'POST',
      '/v1/posts/' + post.id + '/revisions',
      {
        body: fromPlainText('These are newer instructions.'),
        licence: 'MIT',
      },
      200,
      { headers: { 'if-match': JSON.stringify(post.revisionId) } },
    );
    const answered = expect.objectContaining({ id: ordinary.id, question: false, hasAcceptedAnswer: true });
    expect((await list(realmId, both + '&' + accepted)).discussions).toEqual([answered]);
    expect((await list(realmId, both)).discussions).toContainEqual(answered);
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    const shared = (bearer: string) =>
      w.checked('GET', base(realmId) + '/publicDiscussionClassifications?filters=' + general, undefined, 200, {
        bearer,
      });
    expect((await shared(w.owner.bearer)).discussions).toEqual([answered]);
    expect(await ids(both + '&questionsOnly=yes&' + accepted)).toEqual([]);
    expect(await ids('filters=' + bugs + '&' + accepted)).toEqual([]);
    expect(await ids(both + '&' + open)).toEqual([question.id]);

    // A protected club can still distinguish a selected historical answer from no selection.
    const changeVisibility = (visibility: string, head: string) =>
      w.checked('PATCH', base(realmId), { visibility }, 200, { headers: { 'if-match': JSON.stringify(head) } });
    const hidden = await changeVisibility('protected', w.realm.headRevisionId);
    expect((await list(realmId, both + '&' + accepted)).discussions).toEqual([answered]);
    expect(await ids(both + '&' + open)).toEqual([question.id]);
    await changeVisibility('public', hidden.realm.headRevisionId);

    // The selected revision remains public but this reader loses access to the reply alone.
    const reader = await w.person();
    await w.checked('POST', '/v1/grants', { ...grant, subject: { kind: 'account', id: reader.accountId } });
    expect(await ids(accepted, reader.bearer)).toEqual([ordinary.id]);
    await w.db.admin.query(
      `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
       VALUES ($1,$2,$3,'post:read','resource','(,)',$4)`,
      [routeOf(post.id), post.id, reader.accountId, newId(routeOf(post.id)!)],
    );
    expect(await ids(accepted, reader.bearer)).toEqual([]);
    const denied = await shared(reader.bearer);
    expect(denied.discussions).toEqual([expect.objectContaining({ id: ordinary.id })]);
    expect(denied.discussions[0]).not.toHaveProperty('hasAcceptedAnswer');
    expect((await list(realmId, 'filters=' + general, 200, reader.bearer)).discussions[0]).not.toHaveProperty(
      'hasAcceptedAnswer',
    );
    expect(await ids('filters=' + general + '&' + open, reader.bearer)).toEqual([ordinary.id]);
    expect(await ids(accepted)).toEqual([ordinary.id]);

    // In the other direction, an explicit grant cannot make a publicly restricted revision count.
    await w.checked('POST', '/v1/grants', {
      ...grant,
      resource: { route: routeOf(post.id), id: post.id },
      actions: ['moderation:takedown', 'post:read'],
    });
    await w.checked(
      'POST',
      '/v1/posts/' + post.id + ':restrictRevision',
      {
        revisionId: post.revisionId,
        mode: 'public',
        reason: 'Withdraw only the selected revision',
      },
      200,
    );
    await w.checked('GET', '/v1/posts/' + post.id + '/revisions/' + post.revisionId, undefined, 200);
    expect(await ids(accepted)).toEqual([]);
    expect((await shared(w.owner.bearer)).discussions[0]).not.toHaveProperty('hasAcceptedAnswer');
    expect(await ids('filters=' + general + '&' + open)).toEqual([ordinary.id]);

    // Together with the ordinary Thread, these publish a full rejected window on
    // both indexes. A shorter linked-Subject path would otherwise skip the prefix.
    for (let index = 0; index < 11; index++) await publish(general, false);
    const query = 'questionsOnly=yes&' + open;
    const sparse = await list(realmId, query);
    expect(sparse.discussions).toEqual([]);
    expect(sparse.nextCursor).toBeString();
    const after = '&cursor=' + encodeURIComponent(sparse.nextCursor);
    expect(await ids(query + after)).toEqual([question.id]);
    expect((await list(realmId, open + after, 400)).code).toBe('invalid_cursor');
    expect((await list(realmId, 'questionsOnly=yes&' + accepted + after, 400)).code).toBe('invalid_cursor');
    // A raw UTF-8 phrase in this binding would overflow the cursor's 2 KiB query limit.
    const filters = directory.fields[0].options.map(({ id }: { id: string }) => id).join(',');
    const all = query + '&filters=' + filters + '&match=any&subjectId=' + subjectId;
    const searched = await list(realmId, all + '&query=' + encodeURIComponent(phrase));
    expect(searched.discussions).toEqual([]);
    expect(searched.nextCursor).toBeString();
    const next = '&cursor=' + encodeURIComponent(searched.nextCursor);
    expect(await ids(all + '&query=' + encodeURIComponent(phrase) + next)).toEqual([question.id]);
    expect((await list(realmId, all + next, 400)).code).toBe('invalid_cursor');
    expect((await list(realmId, all + '&query=model' + next, 400)).code).toBe('invalid_cursor');
  } finally {
    await w.close();
  }
}, 120_000);
