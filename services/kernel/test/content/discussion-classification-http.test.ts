import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { bindFields, checkClassificationChange, validateFields } from '../../src/content/discussion-classification.ts';
import type { DiscussionResponse } from '../../src/content/classification-schemas.ts';
import { routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { observeSql } from './support/sql-observer.ts';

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
    actions: ['gate:realm_discussion_classification'],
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
  // A descendant satisfies one branch. Two separate branches must both fit.
  const restricted = (ids: string[]) => ({ ...fields[1]!, options: [{ ...tag, restrictedWith: ids }] });
  const groups = fields[0]!;
  validateFields([restricted([section.id, child.id]), groups]);
  const needsTwo = restricted([section.id, child.id, other.id]);
  validateFields([needsTwo, { ...groups, maximum: 2 }]);
  expect(() => validateFields([needsTwo, groups])).toThrow();
  const fresh = bindFields([], fields);
  const restored = bindFields([], fresh);
  expect(restored[0]!.options[0]!.id).not.toBe(fresh[0]!.options[0]!.id);
  expect(restored[1]!.options[0]!.restrictedWith).toEqual([restored[0]!.options[0]!.id]);
});

test('one optional manager-controlled field can track status independently of its name', () => {
  const fixed = { ...option('Fixed'), managerOnly: true };
  const status = { ...field('Resolution'), status: true as const, options: [fixed] };
  const other = { ...field('Status'), options: [{ ...option('Scheduled'), managerOnly: true }] };
  const saved = bindFields([], [status, other]);
  expect(saved.map((item) => item.status)).toEqual([true, undefined]);
  expect(() => validateFields([status, { ...other, status: true }])).toThrow();
  for (const override of [
    { maximum: 2 },
    { required: true },
    { options: [option('Open')] },
    { options: [{ id: key(), subjectId: Bun.randomUUIDv7(), managerOnly: true }] },
  ]) {
    expect(() => validateFields([{ ...status, ...override }])).toThrow();
  }
});

test('guidance belongs to the existing option and uses the same Unicode boundary in every language', () => {
  const fields = bindFields([], [{ ...field('Topic'), options: [option('Translation')] }]);
  const original = fields[0]!.options[0]!;
  const describe = (description: string) =>
    bindFields(fields, [{ ...fields[0]!, options: [{ ...original, description }] }]);
  const limit = '📖'.repeat(64);
  expect(describe(limit)[0]!.options[0]).toEqual({ ...original, description: limit });
  for (const text of [limit + 'a', 'a\nb', 'a\u2028b', 'cafe\u0301', '  ', '\ud800'])
    expect(() => describe(text)).toThrow();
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
      filingAs: 'manager',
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
    for (const filingAs of ['author', 'delegate', 'manager']) {
      expect(
        (await w.call('PUT', decision, { ...request, filingAs, revision: 2, choices: [specific] }, credentials))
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
    const originalText = 'filters=' + assigned + '&query=which+one';
    expect(await list(originalText)).toEqual([thread.id]);
    // Advance the opening after the decision's disclosure proof but before its own write snapshot.
    w.db.pool.options.max = 2;
    const observer = observeSql(w.db.pool);
    const boundary = observer.hold({ statement: 'BEGIN ISOLATION LEVEL SERIALIZABLE' }, 'before');
    const withdrawing = w.call('PUT', decision, { ...request, revision: 2, choices: [specific] });
    const revise = (revisionId: string, text: string, subjectIds: string[]) =>
      w.checked(
        'POST',
        '/v1/posts/' + thread.firstPost.id + '/revisions',
        { body: fromPlainText(text), licence: 'MIT', subjectIds },
        200,
        { ...credentials, headers: { 'if-match': JSON.stringify(revisionId) } },
      );
    try {
      await Promise.race([
        boundary.entered,
        withdrawing.then(() => {
          throw new Error('Skipped filing transaction');
        }),
      ]);
      await revise(before.openingRevisionId, 'Removed the reference', []);
    } finally {
      boundary.release();
      await observer.close();
    }
    expect((await withdrawing).response.status).toBe(409);
    const after = await read();
    expect(after).toMatchObject({ choices: [specific, assigned], revision: 2, approvable: [] });
    expect(await list(originalText)).toEqual([]);
    expect(await list('filters=' + assigned + '&query=removed+the')).toEqual([thread.id]);
    expect(await list('filters=' + assigned)).toEqual([thread.id]);
    expect(await list('filters=' + assigned + '&subjectId=' + model)).toEqual([]);
    expect(await list('filters=' + approved)).toEqual([]);
    expect((await w.call('PUT', decision, { ...request, revision: 2 })).response.status).toBe(409);
    await revise(after.openingRevisionId, 'The same reference returns', [model]);
    const restored = await read();
    expect(restored).toMatchObject({ choices: [specific, assigned], revision: 2, approvable: [approved] });
    expect(await list('filters=' + approved)).toEqual([]);
    await w.checked(
      'PUT',
      decision,
      { ...request, revision: 2, openingRevisionId: restored.openingRevisionId, choices: [specific] },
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
      filingAs: 'manager',
      choices: [notes, ...protectedIds],
    };
    const assignKey = { ...writer, key: key() };
    await w.checked('PUT', decision, assign, 200, assignKey);

    // An author can still act as an author after losing management. Neither original receipt is transferable.
    await w.checked('POST', '/v1/grants:revoke', delegated, 200);
    expect((await policy(realmId, author.bearer)).canManage).toBe(false);
    await w.checked('PUT', configure, definition, 403, configureKey);
    await w.checked('PUT', decision, assign, 403, assignKey);
    expect((await w.checked('PUT', decision, { ...assign, filingAs: 'author' }, 422, assignKey)).code).toBe(
      'idempotency_conflict',
    );
    const move = { ...assign, revision: 2, filingAs: 'author', choices: [questions, ...protectedIds] };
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
    await w.checked('PUT', decision, { ...repair, filingAs: 'author' }, 403, writer);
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

    // An unrelated manager has the client scope and the product grant. Only a local
    // filing grant lets them change this opening, with the same restrictions as its author.
    const operator = { bearer: elsewhere.bearer };
    const advice = async () =>
      (await w.checked('GET', directory + '?threadId=' + thread.id, undefined, 200, operator)).thread.filingAs;
    const ordinary = { ...repair, policyRevision: 4, revision: 4, choices: [notes], filingAs: 'delegate' };
    expect(await advice()).toBeNull();
    await w.checked('PUT', decision, ordinary, 403, operator);
    const filing = { ...management(realmId, elsewhere.accountId), actions: ['thread:classify'] };
    await w.checked('POST', '/v1/grants', filing);
    expect(await advice()).toBe('delegate');
    expect((await policy(realmId, elsewhere.bearer)).canManage).toBe(false);
    await w.checked('PUT', configure, { ...reduce, policyRevision: 4 }, 403, operator);
    await w.checked('PUT', decision, { ...ordinary, filingAs: 'manager' }, 403, operator);
    await w.checked('PUT', decision, { ...ordinary, filingAs: 'author' }, 403, operator);
    await w.checked('PUT', decision, { ...ordinary, choices: [notes, restored.options[1]!.id] }, 403, operator);
    const filed = { ...operator, key: key() };
    expect(await w.checked('PUT', decision, ordinary, 200, filed)).toEqual({ revision: 5 });
    await w.checked('POST', '/v1/grants:revoke', filing, 200);
    expect(await advice()).toBeNull();
    await w.checked('PUT', decision, ordinary, 403, filed);
    expect(await read()).toMatchObject({ revision: 5, choices: [notes], filingAs: 'manager' });
    const authorRead = await w.checked('GET', directory + '?threadId=' + thread.id, undefined, 200, writer);
    expect(authorRead.thread.filingAs).toBe('author');
  } finally {
    await w.close();
  }
});

test('first publication and draft release keep required filing when the Realm becomes protected', async () => {
  const w = await realmBoardWorld();
  try {
    const writer = await w.person();
    const realmId = w.realm.realmId as string;
    const base = '/v1/realms/' + realmId;
    const form = base + '/discussionForm';
    const threads = '/v1/threads';
    const opening = {
      placeId: realmId,
      title: 'Which translation?',
      body: fromPlainText('Comparing translations'),
      licence: 'MIT',
      visibility: 'published',
    };
    await grantDirectory(w, w.owner.accountId);
    const first = await w.checked('GET', form, undefined, 200, writer);
    expect(first).toMatchObject({ policyRevision: 0, fields: [] });
    const empty = { ...opening, classification: { policyRevision: first.policyRevision, choices: [] } };
    const lost = { key: key() };
    const accepted = await w.checked('POST', threads, empty, 201, lost);
    const retry = { ...writer, key: key() };
    w.db.pool.options.max = 2;
    const observer = observeSql(w.db.pool);
    try {
      const published = await w.checked('POST', threads, opening, 201, retry);
      // Admission prepares this ticket after the parent check and before the Thread transaction.
      const ticket = observer.records.find(({ statement }) =>
        statement.includes('INSERT INTO content.publication_slow_ticket'),
      );
      if (!ticket) throw new Error('Missing publication admission');
      const pause = observer.hold({ statement: ticket.statement }, 'before');
      const pending = w.call('POST', threads, empty, writer);
      try {
        await Promise.race([
          pause.entered,
          pending.then(() => {
            throw new Error('Skipped publication admission');
          }),
        ]);
        await w.checked(
          'PUT',
          base + '/discussionFields',
          {
            policyRevision: 0,
            fields: [{ ...field('Section'), required: true, options: [option('Notes')] }],
          },
          200,
        );
      } finally {
        pause.release();
      }
      expect((await pending).response.status).toBe(409);
      await w.checked('POST', threads, opening, 400, writer);
      expect((await w.checked('POST', threads, empty, 201, lost)).thread.id).toBe(accepted.thread.id);
      expect((await w.checked('POST', threads, opening, 201, retry)).thread.id).toBe(published.thread.id);
    } finally {
      await observer.close();
    }

    const policy = await w.checked('GET', form, undefined, 200);
    const classification = { policyRevision: policy.policyRevision, choices: [policy.fields[0].options[0].id] };
    const filed = await w.checked('POST', threads, { ...opening, classification });
    const { thread: draft } = await w.checked('POST', threads, { ...opening, visibility: 'draft' });
    const revise = '/v1/posts/' + draft.firstPost.id + '/revisions';
    const headers = { 'if-match': JSON.stringify(draft.firstPost.revisionId) };
    const publish = { visibility: 'published', body: opening.body, licence: opening.licence };
    const changeVisibility = (visibility: string, head: string) =>
      w.checked('PATCH', base, { visibility }, 200, { headers: { 'if-match': JSON.stringify(head) } });
    const hidden = await changeVisibility('protected', w.realm.headRevisionId);
    const directory = base + '/discussionClassifications';
    await w.checked('GET', form, undefined, 404, writer);
    expect(await w.checked('GET', form, undefined, 200)).toMatchObject({
      policyRevision: 1,
      fields: policy.fields,
    });
    await w.checked('POST', threads, empty, 409);
    expect((await w.checked('POST', threads, empty, 201, lost)).thread.id).toBe(accepted.thread.id);
    await w.checked('POST', threads, opening, 400);
    await w.checked('POST', revise, publish, 400, { headers });
    await w.checked('POST', revise, { ...publish, classification }, 200, { headers });

    // A writer can use the form before receiving directory access. Losing only the
    // Realm grant later retires the list, single opening, policy, form and replay.
    const membership = {
      resource: { route: routeOf(realmId), id: realmId },
      subject: { kind: 'account', id: writer.accountId },
      actions: ['realm:read', 'realm:participate'],
      valid: '(,)',
    };
    await w.checked('POST', '/v1/grants', membership);
    const member = await w.checked('GET', form, undefined, 200, writer);
    expect(member).toMatchObject({ canManage: false, fields: policy.fields });
    const send = { ...writer, key: key() };
    const classified = { ...opening, classification };
    const { thread } = await w.checked('POST', threads, classified, 201, send);
    await grantDirectory(w, writer.accountId);
    const selection = directory + '?filters=' + classification.choices[0];
    const listed = await w.checked('GET', selection, undefined, 200, writer);
    expect(listed.discussions.map((row: { id: string }) => row.id).sort()).toEqual(
      [filed.thread.id, draft.id, thread.id].sort(),
    );
    const direct = directory + '?threadId=' + thread.id;
    expect((await w.checked('GET', direct, undefined, 200, writer)).thread.choices).toEqual(classification.choices);
    const fields = structuredClone(policy.fields);
    fields[0].options[0].description = 'Notes for our club';
    const edit = { policyRevision: policy.policyRevision, fields };
    const settings = base + '/discussionFields';
    await w.checked('PUT', settings, edit, 403, writer);
    await w.checked('POST', '/v1/grants:revoke', membership, 200);
    for (const path of [form, direct, selection, directory + '?fieldsOnly=yes', base + '/discussionSubjects']) {
      await w.checked('GET', path, undefined, 404, writer);
    }
    await w.checked('POST', threads, classified, 404, send);

    // Even an admitted manager cannot use a public route for a protected Realm.
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    for (const path of [
      base + '/publicDiscussionClassifications',
      base + '/publicDiscussionSubjects',
      base + '/publicDiscussionLabels/' + thread.id + '?openingRevisionId=' + thread.firstPost.revisionId,
    ]) {
      await w.checked('GET', path, undefined, 404);
      expect((await w.kernel.handle(new Request('http://kernel.test' + path))).status).toBe(404);
    }

    const changed = await w.checked('PUT', settings, edit, 200);
    expect((await w.checked('GET', form, undefined, 200)).fields).toEqual(fields);

    await changeVisibility('public', hidden.realm.headRevisionId);
    await w.checked('POST', threads, opening, 400);
    const restored = await w.checked(
      'GET',
      base + '/discussionClassifications?threadId=' + filed.thread.id,
      undefined,
      200,
    );
    expect(restored).toMatchObject({
      policyRevision: changed.revision,
      thread: { choices: classification.choices },
    });
  } finally {
    await w.close();
  }
});
