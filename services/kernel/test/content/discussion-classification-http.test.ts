import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { bindFields, checkClassificationChange, validateFields } from '../../src/content/discussion-classification.ts';
import type { DiscussionResponse } from '../../src/content/classification-schemas.ts';
import { routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

const key = () => crypto.randomUUID();
const option = (label: string) => ({ id: key(), label, managerOnly: false });
const field = (name: string) => ({
  id: key(),
  name,
  source: 'assignment' as const,
  required: false,
  maximum: 1,
});

function grantDirectory(w: Awaited<ReturnType<typeof realmBoardWorld>>, id: string) {
  return w.checked('POST', '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'account', id },
    actions: ['gate:realm_thread_tags'],
    valid: '(,)',
  });
}

test('a protected intersection cannot be changed through the other field, a descendant or a simultaneous edit', () => {
  const section = option('Help');
  const child = { ...option('Translations'), parentId: section.id };
  const other = option('General');
  const tag = { ...option('Announcement'), restrictedWith: [section.id] };
  const status = { ...option('Resolved'), managerOnly: true };
  const fields = [
    { ...field('Section'), required: true, options: [section, child, other] },
    { ...field('Status'), options: [tag, status] },
  ];
  const change = (from: string[], to: string[]) => checkClassificationChange(fields, from, to, false, []);
  change([section.id, status.id], [other.id, status.id]);
  for (const [from, to] of [
    [
      [other.id, tag.id],
      [child.id, tag.id],
    ],
    [
      [child.id, tag.id],
      [other.id, tag.id],
    ],
    [[other.id], [section.id, tag.id]],
    [[child.id, tag.id], [other.id]],
    [[section.id, status.id], [section.id]],
    [[section.id], [section.id, status.id]],
  ] as const) {
    expect(() => change([...from], [...to])).toThrow();
  }
  expect(() => change([other.id], [])).toThrow();
  expect(() => validateFields([{ ...fields[0]!, options: [{ ...section, parentId: child.id }, child] }])).toThrow();
  const fresh = bindFields([], fields);
  const restored = bindFields([], fresh);
  expect(restored[0]!.options[0]!.id).not.toBe(fresh[0]!.options[0]!.id);
  expect(restored[1]!.options[0]!.restrictedWith).toEqual([restored[0]!.options[0]!.id]);
});

test('Realm filing is atomic at publication, remains independent of references and expires exact approvals on edit', async () => {
  const w = await realmBoardWorld();
  try {
    const author = await w.person();
    const credentials = { bearer: author.bearer };
    const realmId = w.realm.realmId as string;
    const base = '/v1/realms/' + realmId;
    const directory = base + '/discussionClassifications';
    const model = await w.subject('rezics:AIModel');
    const linked = { id: key(), subjectId: model, managerOnly: true };
    await grantDirectory(w, w.owner.accountId);
    const parent = option('Languages');
    const section = { ...option('Translations'), parentId: parent.id };
    const definition = {
      policyRevision: 0,
      fields: [
        { ...field('Section'), required: true, options: [parent, section, option('Other')] },
        { ...field('Assigned model'), options: [linked] },
        { ...field('Approved reference'), source: 'approval', options: [{ ...linked, id: key() }] },
      ],
    };
    const configure = base + '/discussionFields';
    const retry = { key: key() };
    await w.checked('PUT', configure, definition, 200, retry);
    expect(await w.checked('PUT', configure, definition, 200, retry)).toEqual({ revision: 1 });
    expect((await w.call('PUT', configure, definition)).response.status).toBe(409);
    // An author who cannot browse the gated directory still needs the required choices.
    expect((await w.call('GET', directory, undefined, credentials)).value.code).toBe('platform_closed');
    const form = await w.checked('GET', base + '/discussionForm', undefined, 200, credentials);
    expect(form).toMatchObject({ canManage: false, policyRevision: 1, discussions: [], thread: null });
    const broad = form.fields[0].options[0].id;
    const specific = form.fields[0].options[1].id;
    const assigned = form.fields[1].options[0].id;
    const approved = form.fields[2].options[0].id;
    expect(specific).not.toBe(section.id);
    const opening = {
      placeId: realmId,
      title: 'Name that model',
      visibility: 'published',
      body: fromPlainText('Which one?'),
      licence: 'MIT',
      subjectIds: [model],
    };
    const publish = (choices: string[]) => ({ ...opening, classification: { policyRevision: 1, choices } });
    const shared = { ...credentials, key: key() };
    expect((await w.call('POST', '/v1/threads', opening, shared)).response.status).toBe(400);
    expect((await w.call('POST', '/v1/threads', publish([specific, assigned]), shared)).response.status).toBe(403);
    const { thread } = await w.checked('POST', '/v1/threads', publish([specific]), 201, shared);
    const read = async () => (await w.checked('GET', directory + '?threadId=' + thread.id, undefined, 200)).thread;
    const decision = directory + '/' + thread.id;
    const before = await read();
    expect(before).toMatchObject({ choices: [specific], revision: 1, approvable: [approved] });
    const request = {
      revision: 1,
      policyRevision: 1,
      asManager: true,
      openingRevisionId: before.openingRevisionId,
      choices: [specific, assigned, approved],
    };
    const command = { key: key() };
    expect(await w.checked('PUT', decision, request, 200, command)).toEqual({ revision: 2 });
    expect(await w.checked('PUT', decision, request, 200, command)).toEqual({ revision: 2 });
    await grantDirectory(w, author.accountId);
    expect((await w.call('PUT', configure, { ...definition, policyRevision: 1 }, credentials)).response.status).toBe(
      403,
    );
    for (const asManager of [false, true]) {
      expect(
        (await w.call('PUT', decision, { ...request, asManager, revision: 2, choices: [specific] }, credentials))
          .response.status,
      ).toBe(403);
    }
    // A manager may retire a decision, but cannot reuse its key to assert a different target or source.
    const edited = structuredClone(form.fields);
    edited[1].options[0].subjectId = w.conceptId;
    await w.checked('PUT', configure, { policyRevision: 1, fields: edited }, 400);
    edited[1] = { ...form.fields[1], source: 'approval' };
    await w.checked('PUT', configure, { policyRevision: 1, fields: edited }, 400);
    const list = async (query: string) =>
      (await w.checked('GET', directory + '?' + query, undefined, 200)).discussions.map(
        (item: { id: string }) => item.id,
      );
    expect(await list('filters=' + broad)).toEqual([]);
    expect(await list('filters=' + broad + ',' + assigned + '&descendants=yes&subjectId=' + model)).toEqual([
      thread.id,
    ]);
    expect(await list('filters=' + specific + '&emptyFieldId=' + form.fields[1].id)).toEqual([]);
    await w.checked(
      'POST',
      '/v1/posts/' + thread.firstPost.id + '/revisions',
      { body: fromPlainText('Removed the reference'), licence: 'MIT', subjectIds: [] },
      200,
      { ...credentials, headers: { 'if-match': JSON.stringify(before.openingRevisionId) } },
    );
    const after = await read();
    expect(after).toMatchObject({ choices: [specific, assigned], revision: 2, approvable: [] });
    expect(await list('filters=' + assigned)).toEqual([thread.id]);
    expect(await list('filters=' + assigned + '&subjectId=' + model)).toEqual([]);
    expect(await list('filters=' + approved)).toEqual([]);
    expect((await w.call('PUT', decision, { ...request, revision: 2 })).response.status).toBe(409);
    await w.checked(
      'PUT',
      decision,
      { ...request, revision: 2, openingRevisionId: after.openingRevisionId, choices: [specific] },
      200,
    );
    expect(await list('filters=' + assigned)).toEqual([]);
    expect(await list('filters=' + specific + '&emptyFieldId=' + form.fields[1].id)).toEqual([thread.id]);
  } finally {
    await w.close();
  }
});

test('only current local management can change protected choices, replay receipts or repair a lowered limit', async () => {
  const w = await realmBoardWorld();
  try {
    const author = await w.person();
    const moderator = await w.person();
    const elsewhere = await w.person();
    const { realm } = await w.checked('POST', '/v1/realms', {
      title: 'Translation workshop',
      summary: 'Discussion without a catalogue',
      visibility: 'public',
    });
    const realmId = realm.realmId as string;
    const resource = (id: string) => ({ route: routeOf(id)!, id });
    const management = (id: string, accountId: string) => ({
      resource: resource(id),
      subject: { kind: 'account', id: accountId },
      actions: ['realm:manage'],
      valid: '(,)',
    });
    for (const who of [w.owner, author, moderator, elsewhere]) await grantDirectory(w, who.accountId);
    await w.checked('POST', '/v1/roleGrants', {
      resource: resource(realmId),
      subject: { kind: 'account', id: moderator.accountId },
      role: 'community.realm.moderator',
      valid: '(,)',
    });
    await w.checked('POST', '/v1/grants', management(w.realm.realmId, elsewhere.accountId));
    const delegated = management(realmId, author.accountId);
    await w.checked('POST', '/v1/grants', delegated);

    const base = '/v1/realms/' + realmId;
    const configure = base + '/discussionFields';
    const directory = base + '/discussionClassifications';
    const policy = async (id = realmId, bearer = w.owner.bearer) =>
      (await w.checked('GET', '/v1/realms/' + id + '/discussionClassifications?fieldsOnly=yes', undefined, 200, {
        bearer,
      })) as DiscussionResponse;
    expect((await policy(w.realm.realmId, elsewhere.bearer)).canManage).toBe(true);
    const root = { ...option('Reviewed'), managerOnly: true };
    const review = {
      ...field('Review'),
      maximum: 3,
      options: [root, { ...option('Style'), parentId: root.id }, { ...option('Accuracy'), parentId: root.id }],
    };
    // Neither child supplies a route through a required field for an ordinary author.
    await w.checked('PUT', configure, { policyRevision: 0, fields: [{ ...review, required: true }] }, 400);
    const definition = {
      policyRevision: 0,
      fields: [{ ...field('Section'), required: true, options: [option('Notes'), option('Questions')] }, review],
    };
    const configureKey = { bearer: author.bearer, key: key() };
    await w.checked('PUT', configure, definition, 200, configureKey);
    const { fields } = await policy();
    const section = fields[0]!;
    const reviews = fields[1]!;
    const notes = section.options[0]!.id;
    const questions = section.options[1]!.id;
    const protectedIds = reviews.options.map((item) => item.id);
    const writer = { bearer: author.bearer };
    const { thread } = await w.checked(
      'POST',
      '/v1/threads',
      {
        placeId: realmId,
        title: 'Choosing terms',
        visibility: 'published',
        licence: 'MIT',
        body: fromPlainText('Which terms fit?'),
        classification: { policyRevision: 1, choices: [notes] },
      },
      201,
      writer,
    );
    const decision = directory + '/' + thread.id;
    const read = async () => (await w.checked('GET', directory + '?threadId=' + thread.id, undefined, 200)).thread;
    const { openingRevisionId } = await read();
    const assign = {
      policyRevision: 1,
      revision: 1,
      openingRevisionId,
      asManager: true,
      choices: [notes, ...protectedIds],
    };
    const assignKey = { ...writer, key: key() };
    await w.checked('PUT', decision, assign, 200, assignKey);

    // An author can still act as an author after losing management. Neither original receipt is transferable.
    await w.checked('POST', '/v1/grants:revoke', delegated, 200);
    expect((await policy(realmId, author.bearer)).canManage).toBe(false);
    await w.checked('PUT', configure, definition, 403, configureKey);
    await w.checked('PUT', decision, assign, 403, assignKey);
    expect((await w.checked('PUT', decision, { ...assign, asManager: false }, 422, assignKey)).code).toBe(
      'idempotency_conflict',
    );
    const move = { ...assign, revision: 2, asManager: false, choices: [questions, ...protectedIds] };
    const reduce = { policyRevision: 1, fields: [section, { ...reviews, maximum: 1 }] };
    for (const { bearer } of [moderator, elsewhere]) {
      expect((await policy(realmId, bearer)).canManage).toBe(false);
      await w.checked('PUT', configure, reduce, 403, { bearer });
      await w.checked('PUT', decision, { ...assign, revision: 2, choices: [notes] }, 403, { bearer });
      await w.checked('PUT', decision, move, 403, { bearer });
    }
    // Routing the same Thread through the Realm the caller actually manages cannot change its place.
    await w.checked(
      'PUT',
      '/v1/realms/' + w.realm.realmId + '/discussionClassifications/' + thread.id,
      { ...assign, revision: 2, choices: [] },
      404,
      { bearer: elsewhere.bearer },
    );
    expect(await w.checked('PUT', decision, move, 200, writer)).toEqual({ revision: 3 });

    // Reducing the limit leaves existing decisions and ordinary writing intact.
    await w.checked('PUT', configure, reduce, 200);
    await w.checked(
      'POST',
      '/v1/posts/' + thread.firstPost.id + '/revisions',
      { body: fromPlainText('More context'), licence: 'MIT' },
      200,
      { ...writer, headers: { 'if-match': JSON.stringify(openingRevisionId) } },
    );
    const edited = await read();
    expect(edited).toMatchObject({ revision: 3, choices: move.choices });
    const keep = protectedIds[2]!;
    const repair = {
      ...assign,
      revision: 3,
      policyRevision: 2,
      openingRevisionId: edited.openingRevisionId,
      choices: [questions, keep],
    };
    await w.checked('PUT', decision, { ...repair, asManager: false }, 403, writer);
    await w.checked('PUT', decision, { ...repair, choices: [questions, ...protectedIds.slice(1)] }, 400);
    const repairKey = { key: key() };
    expect(await w.checked('PUT', decision, repair, 200, repairKey)).toEqual({ revision: 4 });
    expect(await read()).toMatchObject({ revision: 4, choices: repair.choices });

    // Reusing a retired child ID under a surviving field cannot restore the assignment, even on retry.
    const remaining = { ...reviews, maximum: 1, options: reviews.options.slice(0, 2) };
    await w.checked('PUT', configure, { policyRevision: 2, fields: [section, remaining] }, 200);
    await w.checked('PUT', configure, { ...reduce, policyRevision: 3 }, 200);
    const restored = (await policy()).fields[1]!;
    expect(restored.id).toBe(reviews.id);
    expect(restored.options[2]!.id).not.toBe(keep);
    await w.checked('PUT', decision, { ...repair, revision: 4 }, 409);
    expect(await w.checked('PUT', decision, repair, 200, repairKey)).toEqual({ revision: 4 });
    expect(await read()).toMatchObject({ revision: 4, choices: [questions] });
  } finally {
    await w.close();
  }
});
