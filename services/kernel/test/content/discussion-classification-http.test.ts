import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { bindFields, checkClassificationChange, validateFields } from '../../src/content/discussion-classification.ts';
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
    const grant = async (id: string) =>
      w.checked('POST', '/v1/grants', {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id },
        actions: ['gate:realm_thread_tags'],
        valid: '(,)',
      });
    await grant(w.owner.accountId);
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
    await grant(author.accountId);
    expect((await w.call('PUT', configure, { ...definition, policyRevision: 1 }, credentials)).response.status).toBe(
      403,
    );
    for (const asManager of [false, true]) {
      expect(
        (await w.call('PUT', decision, { ...request, asManager, revision: 2, choices: [specific] }, credentials))
          .response.status,
      ).toBe(403);
    }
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
