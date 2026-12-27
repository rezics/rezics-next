import { expect, test } from 'bun:test';
import { fromMarkdown } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import type { SelectionSearchPage } from '../../src/content/selection-search-schema.ts';
import { routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { replayDiscussionEvents } from './support/discussion-place-seed.ts';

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
        filingAs: 'manager',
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
      /managerOnly|restrictedWith|boardId|canManage|filingAs|approvable|policyRevision/,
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
    expect(current).toMatchObject({ filingAs: null, choices: [general.id] });
    await w.checked(
      'PUT',
      privateDirectory + '/' + thread.id,
      {
        revision: current.revision,
        policyRevision: 1,
        filingAs: 'manager',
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

test('a reader finds a late nested reply in the fifth discussion selected by section and model', async () => {
  let cursorOffset = 0;
  const w = await realmBoardWorld({ cursorNow: () => Date.now() + cursorOffset });
  try {
    const reader = await w.person();
    const viewer = { bearer: reader.bearer };
    const realmId = w.realm.realmId as string;
    const realm = '/v1/realms/' + realmId;
    const search = realm + '/publicDiscussionSearch';
    await w.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: w.owner.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    });
    const section = {
      id: crypto.randomUUID(),
      name: 'Section',
      source: 'assignment',
      required: true,
      maximum: 1,
      options: ['Bugs', 'Help'].map((label) => ({ id: crypto.randomUUID(), label, managerOnly: false })),
    };
    await w.checked('PUT', realm + '/discussionFields', { policyRevision: 0, fields: [section] }, 200);
    const { fields } = await w.checked('GET', realm + '/discussionClassifications?fieldsOnly=yes', undefined, 200);
    const [bugs, help] = fields[0].options;
    const model = await w.subject('rezics:AIModel');
    const other = await w.subject('rezics:AIModel');
    const selection = { filters: bugs.id, subjectId: model, sort: 'oldest' };
    const request = { selection, phrase: '42%_fix   甲' };
    const publish = async (title: string, choice = bugs.id, subjectId = model) =>
      (
        await w.checked('POST', '/v1/threads', {
          placeId: realmId,
          title,
          visibility: 'published',
          licence: 'MIT',
          body: fromMarkdown('Reproducible on a clean install.'),
          subjectIds: [subjectId],
          classification: { policyRevision: 1, choices: [choice] },
        })
      ).thread;
    const reply = async (id: string, text: string, extra: { subjectIds?: string[]; parentId?: string } = {}) =>
      (
        await w.checked('POST', '/v1/threads/' + id + '/posts', {
          body: fromMarkdown(text),
          licence: 'MIT',
          ...extra,
        })
      ).post;

    // A model reference in the reply cannot qualify its opening. A matching model alone cannot qualify Help.
    await reply((await publish('Other model', bugs.id, other)).id, request.phrase, { subjectIds: [model] });
    await reply((await publish('Setup', help.id)).id, request.phrase);
    // A 512-unit title preview cuts through the emoji before the searchable suffix.
    const first = await publish('x'.repeat(511) + '🦊 Cache recovery');
    await reply(first.id, 'Try 42AXfix 甲 instead. >!42%_fix 甲!< Or 42%_fix >!never join!< 甲.');
    for (let index = 2; index <= 4; index++) await publish('Failure ' + index);
    const fifth = await publish('Resume after a crash');
    const parent = await reply(fifth.id, 'Which attempt recovered a partial run?');
    const attempts: string[] = [parent.id];
    for (let index = 1; index <= 23; index++) attempts.push((await reply(fifth.id, 'Attempt ' + index)).id);
    const child = await reply(fifth.id, 'Still investigating.', { parentId: parent.id });
    attempts.push(child.id);
    const { post } = await w.checked(
      'POST',
      '/v1/posts/' + child.id + '/revisions',
      { body: fromMarkdown('Apply 42%_Fix 甲 before the next attempt. >!concealed detail!<') },
      200,
      { headers: { 'if-match': JSON.stringify(child.revisionId) } },
    );

    await w.checked('POST', search, request, 403, viewer);
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    await w.checked('POST', realm + '/discussionSearch', request, 403, viewer);
    const guest = async (cursor?: string) => {
      const response = await w.kernel.handle(
        new Request('http://kernel.test' + search, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...request, cursor }),
        }),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      return (await response.json()) as SelectionSearchPage;
    };
    const page = await guest();
    expect(page.matches).toEqual([]);
    expect(page.nextCursor).toBeString();
    const next = { ...request, cursor: page.nextCursor };
    expect((await w.checked('POST', search, next, 400, viewer)).code).toBe('invalid_cursor');
    // A short deadline can stop a page before the maximum number of posts. Even a
    // sparse step must advance across the 31 raw posts in these five discussions.
    async function collect(cursor: string, read: (position: string) => Promise<SelectionSearchPage>, rawPosts = 31) {
      const matches: SelectionSearchPage['matches'] = [];
      for (let step = 0; step < rawPosts; step++) {
        const result = await read(cursor);
        expect(result.coverage).toBe('current');
        matches.push(...result.matches);
        if (!result.nextCursor) return { ...result, matches };
        cursor = result.nextCursor;
      }
      throw new Error('Search did not finish within the selected Post count');
    }
    const found = await collect(page.nextCursor!, guest);
    expect(found).toEqual({
      coverage: 'current',
      nextCursor: null,
      matches: [
        {
          kind: 'reply',
          threadId: fifth.id,
          title: fifth.title,
          postId: child.id,
          revisionId: post.revisionId,
          excerpt: expect.stringContaining('42%_Fix 甲'),
        },
      ],
    });
    const match = found.matches[0]!;
    if (match.kind !== 'reply') throw new Error('Expected a reply with a Post location');
    expect(match.excerpt).not.toContain('concealed detail');
    const thread = '/v1/threads/' + match.threadId;
    const location = await w.checked('GET', thread + '/posts/' + match.postId + '/location', undefined, 200, viewer);
    const exact = await w.checked(
      'GET',
      thread + '/reading-page?cursor=' + encodeURIComponent(location.cursor),
      undefined,
      200,
      viewer,
    );
    expect(exact.replies.items[0]).toMatchObject({ id: child.id, parentId: parent.id, revisionId: post.revisionId });

    // An old position is tied to the phrase and opening selection, and grants no access to a newly withheld reply.
    const signed = await w.checked('POST', search, request, 200, viewer);
    expect(signed.nextCursor).toBeString();
    const resume = { ...request, cursor: signed.nextCursor };
    for (const change of [
      { phrase: 'another phrase' },
      { selection: { ...selection, subjectId: other } },
      { selection: { ...selection, sort: 'newest' } },
    ])
      expect((await w.checked('POST', search, { ...resume, ...change }, 400, viewer)).code).toBe('invalid_cursor');
    const read = async (cursor: string) =>
      (await w.checked('POST', search, { ...request, cursor }, 200, viewer)) as SelectionSearchPage;
    expect(await collect(signed.nextCursor, read)).toEqual(found);
    await seedResourceDenial(w.db.admin, routeOf(child.id)!, child.id, reader.accountId, ['post:read']);
    expect(await collect(signed.nextCursor, read)).toEqual({
      coverage: 'current',
      matches: [],
      nextCursor: null,
    });
    const suggestions = await w.checked(
      'POST',
      realm + '/discussionSearch',
      { selection, phrase: 'cache recovery', includeOpenings: true },
      200,
    );
    expect(suggestions.matches).toEqual([
      {
        kind: 'title',
        threadId: first.id,
        title: 'x'.repeat(511) + '🦊',
        excerpt: expect.stringContaining('Cache recovery'),
      },
    ]);
    const byTitle = await w.checked('GET', realm + '/discussionClassifications?query=cache%20recovery', undefined, 200);
    expect(byTitle.discussions.map((row: { id: string }) => row.id)).toEqual([first.id]);

    // Twelve newer openings contain the phrase but have no replies. The selected
    // discussion lies behind a signed publication boundary even in an active visit.
    for (let index = 1; index <= 12; index++) await publish('Follow-up attempt ' + index);
    const route = routeOf(fifth.id)!;
    await replayDiscussionEvents(w.db.pool, route);
    const managed = realm + '/discussionSearch';
    const query = {
      selection: { ...selection, sort: 'active', replyStatus: 'unaccepted' },
      phrase: 'attempt',
      includeOpenings: true,
    };
    const prefix = await w.checked('POST', managed, query, 200);
    expect(prefix.matches).toEqual([]);
    expect(prefix.nextCursor).toBeString();
    // Newest and active share a traversal but never a search position.
    const changed = { ...query, selection: { ...query.selection, sort: 'newest' }, cursor: prefix.nextCursor };
    expect((await w.checked('POST', managed, changed, 400)).code).toBe('invalid_cursor');
    await w.checked('POST', '/v1/threads/' + fifth.id + '/posts', {
      body: fromMarkdown('Private attempt.'),
      licence: 'MIT',
      visibility: 'draft',
    });
    await replayDiscussionEvents(w.db.pool, route);
    const pause = 9 * 60_000;
    let expired: string | undefined;
    const continued = await collect(
      prefix.nextCursor,
      async (cursor) => {
        const result = (await w.checked('POST', managed, { ...query, cursor }, 200)) as SelectionSearchPage;
        // Stop twice inside the same Thread. Each new step is timely but the original
        // directory token is older than fifteen minutes when the last replies are read.
        if (result.matches.length && cursorOffset < 2 * pause) {
          expect(result.nextCursor).toBeString();
          expired ??= result.nextCursor!;
          cursorOffset += pause;
        }
        return result;
      },
      31 + 12 + 1,
    );
    expect(continued.matches.map((match) => (match.kind === 'reply' ? match.postId : null))).toEqual(attempts);
    expect((await w.checked('POST', managed, { ...query, cursor: expired }, 400)).code).toBe('invalid_cursor');
  } finally {
    await w.close();
  }
}, 120_000);
