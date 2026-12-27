import { expect, test } from 'bun:test';
import { fromMarkdown } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';

test('public browsing requires an opening, keeps actual denials and reveals only currently readable paths', async () => {
  const w = await realmBoardWorld();
  try {
    const reader = await w.person();
    const viewer = { bearer: reader.bearer };
    const realmId = w.realm.realmId as string;
    const realm = '/v1/realms/' + realmId;
    const directory = realm + '/publicDiscussionClassifications';
    const privateDirectory = realm + '/discussionClassifications';
    const gate = '/v1/platform/exposure/realm_discussion_directory';
    const guest = async (path: string, status = 200) => {
      const response = await w.kernel.handle(new Request('http://kernel.test' + path));
      expect(response.status).toBe(status);
      if (status === 200) expect(response.headers.get('cache-control')).toBe('private, no-store');
      return (await response.json()) as Record<string, unknown>;
    };
    await w.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: w.owner.accountId },
      actions: ['gate:realm_discussion_classification', 'gate:realm_discussion_directory'],
      valid: '(,)',
    });
    // Even holding the new gate personally cannot simulate a public opening.
    expect((await w.call('GET', directory)).value.code).toBe('platform_closed');
    expect((await guest(directory, 403)).code).toBe('platform_closed');
    const key = () => crypto.randomUUID();
    const parent = key();
    const confirmation = key();
    await w.checked(
      'PUT',
      realm + '/discussionFields',
      {
        policyRevision: 0,
        fields: [
          {
            id: key(),
            name: 'Section',
            source: 'assignment',
            required: false,
            maximum: 2,
            options: [
              { id: key(), label: 'Questions', managerOnly: false },
              { id: parent, subjectId: w.conceptId, description: 'Compare the two printings.', managerOnly: true },
              {
                id: key(),
                label: 'Translation',
                parentId: parent,
                description: 'Name the translator.',
                managerOnly: true,
                restrictedWith: [confirmation],
              },
            ],
          },
          {
            id: key(),
            name: 'Confirmed',
            source: 'approval',
            required: false,
            maximum: 1,
            options: [{ id: confirmation, subjectId: w.conceptId, managerOnly: true }],
          },
        ],
      },
      200,
    );
    const { fields } = await w.checked('GET', privateDirectory + '?fieldsOnly=yes', undefined, 200);
    const [general, model, child] = fields[0].options;
    const approved = fields[1].options[0].id;
    const { thread } = await w.checked('POST', '/v1/threads', {
      placeId: realmId,
      title: 'Translation question',
      licence: 'MIT',
      visibility: 'published',
      body: fromMarkdown('A question about Model-甲   42%_fix and >!nightfall!<.'),
      subjectIds: [w.conceptId],
      classification: { policyRevision: 1, choices: [general.id, child.id] },
    });
    const { thread: original } = await w.checked('GET', privateDirectory + '?threadId=' + thread.id, undefined, 200);
    expect(original).not.toHaveProperty('authorId');
    expect(original).not.toHaveProperty('publishedAt');
    const choices = [general.id, child.id, approved];
    await w.checked(
      'PUT',
      privateDirectory + '/' + thread.id,
      {
        revision: original.revision,
        policyRevision: 1,
        asManager: true,
        openingRevisionId: original.openingRevisionId,
        choices,
      },
      200,
    );
    const exact = realm + '/publicDiscussionLabels/' + thread.id + '?openingRevisionId=';
    const labels = exact + original.openingRevisionId;
    await guest(labels, 403);
    await w.checked('POST', gate + ':open', undefined, 200);
    // A grant and a private operation scope do not replace the client scope for this Realm.
    const reduced = await w.person(['realm:read']);
    await w.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: reduced.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    });
    for (const endpoint of [privateDirectory + '?fieldsOnly=yes', realm + '/discussionSubjects']) {
      await w.checked('GET', endpoint, undefined, 403, { bearer: reduced.bearer });
    }
    const filtered = directory + '?filters=' + model.id + '&descendants=yes';
    const page = await guest(filtered);
    expect(Object.keys(page).sort()).toEqual([
      'coverage',
      'discussions',
      'fields',
      'nextCursor',
      'realmId',
      'subjects',
      'supportsAnswerStatus',
    ]);
    const listing = {
      id: thread.id,
      title: 'Translation question',
      choices,
      question: false,
      activity: { replyStatus: 'no-replies' },
      authorId: w.owner.accountId,
      publishedAt: thread.publishedAt,
    };
    expect(page.discussions).toEqual([listing]);
    expect((await w.checked('GET', privateDirectory, undefined, 200)).discussions).toEqual([
      { ...listing, boardId: original.boardId },
    ]);
    const phrase = '&query=' + encodeURIComponent(' model-甲  42%_fix ');
    expect((await guest(filtered + phrase)).discussions).toEqual(page.discussions);
    expect((await guest(filtered + '&query=TRANSLATION')).discussions).toEqual(page.discussions);
    for (const term of ['nightfall', '42%fix', '42%_fi_', 'question a question', 'model fix', 'Questions']) {
      expect((await guest(filtered + '&query=' + encodeURIComponent(term))).discussions).toEqual([]);
    }
    const board = '/v1/publication-places/' + realmId + '/threads?kind=discussion&query=';
    expect((await w.checked('GET', board + 'nightfall', undefined, 200)).threads).toEqual([]);
    expect((await w.checked('GET', board + 'about', undefined, 200)).threads).toMatchObject([{ id: thread.id }]);
    await guest(filtered + phrase + '&query=other', 400);
    for (const term of ['  ', 'a\u0000b', '😀'.repeat(129)]) {
      await guest(filtered + '&query=' + encodeURIComponent(term), 400);
    }
    await w.checked('GET', privateDirectory + '?fieldsOnly=yes&query=about', undefined, 400);
    await w.checked('GET', privateDirectory + '?threadId=' + thread.id + phrase, undefined, 400);
    expect(JSON.stringify(page)).not.toMatch(
      /managerOnly|restrictedWith|boardId|canManage|canClassify|approvable|policyRevision/,
    );
    expect(page).toHaveProperty('fields.0.options.1.description', 'Compare the two printings.');
    expect(page).toHaveProperty('fields.0.options.2.description', 'Name the translator.');
    const chips = await guest(labels);
    expect(chips).toEqual({
      realmId,
      threadId: thread.id,
      openingRevisionId: original.openingRevisionId,
      labels: [
        { choiceId: general.id, fieldName: 'Section', source: 'assignment', name: 'Questions' },
        { choiceId: child.id, fieldName: 'Section', source: 'assignment', name: 'Translation' },
        { choiceId: approved, fieldName: 'Confirmed', source: 'approval', name: 'Fixed native board reference' },
      ],
    });
    await guest(exact + thread.id, 404);
    const index = await guest(directory + '?fieldsOnly=yes');
    expect(index).toEqual({
      ...page,
      discussions: [],
      nextCursor: null,
      supportsAnswerStatus: false,
    });
    await guest(filtered + '&fieldsOnly=yes', 400);
    await guest(directory + '?threadId=' + thread.id, 400);
    await guest(labels + '&fieldsOnly=yes', 400);
    expect((await w.checked('GET', filtered, undefined, 200, viewer)).discussions).toEqual(page.discussions);
    expect((await w.checked('GET', filtered + phrase, undefined, 200, viewer)).discussions).toEqual(page.discussions);
    await w.checked('GET', privateDirectory, undefined, 403, viewer);
    await w.checked(
      'PUT',
      '/v1/publication-places/' + realmId + '/watch?kind=discussion',
      {
        watching: true,
        expectedRevision: 0,
        selection: { choiceIds: [general.id], policyRevision: 1 },
      },
      403,
      viewer,
    );

    // A signed-in reader cannot acquire the guest view by losing an individual grant.
    await seedResourceDenial(w.db.admin, routeOf(original.boardId)!, original.boardId, reader.accountId, [
      'board:read',
    ]);
    await w.checked('GET', filtered, undefined, 404, viewer);
    await w.checked('GET', filtered + phrase, undefined, 404, viewer);
    await w.checked('GET', labels, undefined, 404, viewer);
    expect((await guest(filtered)).discussions).toEqual(page.discussions);

    // A concealed parent removes its local child, the separate approval and all unreferenced summaries.
    await w.db.admin.query(
      "UPDATE semantic.subject SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2",
      [routeOf(w.conceptId), w.conceptId],
    );
    const redacted = await guest(directory);
    expect(redacted.fields).toEqual([
      {
        id: fields[0].id,
        name: 'Section',
        source: 'assignment',
        canFilterEmpty: false,
        options: [{ id: general.id, label: 'Questions' }],
      },
    ]);
    expect(redacted.subjects).toEqual([]);
    const visibleFields = await guest(directory + '?fieldsOnly=yes');
    expect(visibleFields.fields).toEqual(redacted.fields);
    expect(visibleFields.subjects).toEqual([]);
    expect(visibleFields.discussions).toEqual([]);
    const writer = await w.checked('GET', realm + '/discussionForm', undefined, 200);
    expect(JSON.stringify(writer)).not.toMatch(/Compare the two printings|Name the translator/);
    const repair = await w.checked('GET', privateDirectory + '?fieldsOnly=yes', undefined, 200);
    expect(repair.fields[0].options[1]).not.toHaveProperty('description');
    expect(repair.fields[0].options[2].description).toBe('Name the translator.');
    expect(redacted.discussions).toEqual([{ ...listing, choices: [general.id] }]);
    expect((await guest(labels)).labels).toEqual([
      { choiceId: general.id, fieldName: 'Section', source: 'assignment', name: 'Questions' },
    ]);
    // Even a manager cannot turn a partially disclosed list into a withdrawal.
    const current = (await w.checked('GET', privateDirectory + '?threadId=' + thread.id, undefined, 200)).thread;
    expect(current).toMatchObject({ canClassify: false, choices: [general.id] });
    await w.checked(
      'PUT',
      privateDirectory + '/' + thread.id,
      {
        revision: current.revision,
        policyRevision: 1,
        asManager: true,
        openingRevisionId: original.openingRevisionId,
        choices: [general.id],
      },
      404,
    );
    await guest(directory + '?emptyFieldId=' + fields[0].id, 404);
    await guest(directory + '?filters=' + child.id, 400);
    await w.checked('POST', gate + ':close', undefined, 200);
    await guest(filtered, 403);
    await w.checked('GET', directory, undefined, 403);
    expect((await w.checked('GET', privateDirectory + '?fieldsOnly=yes', undefined, 200)).canManage).toBe(true);
  } finally {
    await w.close();
  }
}, 120_000);
