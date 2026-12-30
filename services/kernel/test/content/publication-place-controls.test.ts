import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { expect, test } from 'bun:test';
import { documentText, fromPlainText } from '@rezics/document';
import markAuthorErased from '../../src/content/account-erasure-authored-mark.sql';
import { nativeQueryValues } from '../../src/database/native-source-query.ts';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import { createReportEffect } from '../../src/content/report-effect.ts';
import recipients from '../../src/content/board-watch-recipients.sql';
import { createBoardWatchNoticeEffect, processBoardWatchNoticePage } from '../../src/content/board-watch-notices.ts';
import { VIEW_ENROLLMENT_BUDGET } from '../../src/content/discussion-view-notices.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedGovernanceAuthority, seedResourceDenial } from './support/disclosure-fixtures.ts';
import { pauseDiscussionViewRead } from './support/watch-management-fixture.ts';

async function recordedEvents(world: Awaited<ReturnType<typeof realmBoardWorld>>, subject: string, ...types: string[]) {
  // Repeated types select successive events in commit order.
  const found = new Array<CloudEvent | undefined>(types.length).fill(undefined);
  const partition = partitionOf(routeOf(subject)!);
  const consumer = `place_watch_${crypto.randomUUID().replaceAll('-', '')}`;
  while (found.includes(undefined)) {
    const batch = await readBatch(world.db.pool, {
      consumer,
      partition,
      async apply(envelopes) {
        for (const { events } of envelopes) {
          for (const event of events) {
            if (event?.subject !== subject) continue;
            const index = types.findIndex((type, i) => type === event.type && !found[i]);
            if (index >= 0) found[index] = event;
          }
        }
      },
    });
    if (batch.status !== 'read' || batch.envelopes === 0) break;
  }
  return types.map((type, i) => {
    const event = found[i];
    if (!event) throw new Error(`Missing event: ${type}`);
    return event;
  });
}

test('a Realm owns its publication pins, slow mode and opening watches', async () => {
  const world = await realmBoardWorld();
  try {
    const placeId = world.realm.realmId as string;
    const reader = await world.person();
    const readerOptions = { bearer: reader.bearer };
    const base = `/v1/publication-places/${placeId}`;
    const selection = '?kind=discussion';
    const watch = `${base}/watch${selection}`;
    const slow = `${base}/slow-mode${selection}`;
    const policyId = await readPublicationPolicy(world.db.pool, { placeId, kind: 'discussion' }, Date.now() + 10_000);
    expect(policyId).toBeDefined();

    const answers = '/v1/publication-places/' + GLOBAL_CONTEXT + '/answer-policy';
    const enable = { expectedRevision: 0, mode: 'questions' };
    await world.checked('PUT', answers, enable, 403, readerOptions);
    await seedGovernanceAuthority(world.db.pool, 0, GLOBAL_CONTEXT, reader.accountId, ['moderation:takedown']);
    const globalCommand = { ...readerOptions, key: crypto.randomUUID() };
    await world.checked('PUT', answers, enable, 204, globalCommand);
    await world.checked('PUT', answers, enable, 204, globalCommand);
    expect(await world.checked('GET', answers, undefined, 200, readerOptions)).toEqual({
      placeId: GLOBAL_CONTEXT,
      mode: 'questions',
      revision: 1,
      canManage: true,
    });
    expect(await world.checked('GET', base + '/answer-policy', undefined, 200, readerOptions)).toEqual({
      placeId,
      mode: 'off',
      revision: 0,
      canManage: false,
    });
    await world.checked('PUT', base + '/answer-policy', enable, 403, readerOptions);

    const setWatching = { watching: true, expectedRevision: 0 };
    const initial = await world.call('GET', watch, undefined, readerOptions);
    expect(initial.response.headers.get('cache-control')).toBe('private, no-store');
    expect(initial.value).toMatchObject({ placeId, viewer: { watching: false, revision: 0 } });
    expect(initial.value).not.toHaveProperty('boardId');
    expect(
      await world.checked(
        'GET',
        `/v1/publication-places/${GLOBAL_CONTEXT}/slow-mode?kind=review`,
        undefined,
        200,
        readerOptions,
      ),
    ).toMatchObject({ intervalSeconds: 0, canChange: false, exempt: false });
    await world.checked('GET', `${watch}&audienceId=${policyId}`, undefined, 400, readerOptions);
    await world.checked('GET', `${watch}&kind=review`, undefined, 400, readerOptions);

    const discussionIndex = createBoardEffect(world.db.pool);
    async function opening(text: string) {
      const { thread } = await world.checked('POST', '/v1/threads', {
        placeId,
        kind: 'discussion',
        subjectId: world.conceptId,
        title: text,
        body: fromPlainText(text),
        licence: 'MIT',
        visibility: 'published',
      });
      // The creation and first publication both name the opening Post as their subject.
      const [created, publication] = await recordedEvents(
        world,
        thread.firstPost.id,
        'com.rezics.content.thread.created.v1',
        'com.rezics.content.post.published.v1',
      );
      await discussionIndex.run(created!);
      await processBoardWatchNoticePage(world.db.pool, world.kernel.testAccess, publication!, world.routeKey);
      return thread;
    }

    async function notices(postId: string) {
      const result = await world.db.admin.query(
        "SELECT kind FROM content.notice WHERE recipient_id=$1 AND post_id=$2 AND kind='publication_activity'",
        [reader.accountId, postId],
      );
      return result.rows;
    }

    const firstText = 'A new discussion in the Realm';
    const first = await opening(firstText);
    expect(await notices(first.firstPost.id)).toEqual([]);
    await world.checked('PUT', watch, setWatching, 200, readerOptions);
    const second = await opening('Another discussion in the Realm');
    expect(await notices(second.firstPost.id)).toEqual([{ kind: 'publication_activity' }]);

    const inventory = await world.checked(
      'GET',
      `/v1/accounts/${reader.accountId}/watches?kind=publication`,
      undefined,
      200,
      readerOptions,
    );
    expect(inventory.items).toMatchObject([{ kind: 'publication', place: { placeId } }]);

    const report = await world.checked(
      'POST',
      '/v1/reports',
      {
        target: { kind: 'thread', id: second.id },
        reason: 'spam',
      },
      201,
      readerOptions,
    );
    await seedGovernanceAuthority(world.db.pool, routeOf(placeId)!, placeId, world.owner.accountId, [
      'moderation:read_reports',
    ]);
    await seedGovernanceAuthority(world.db.pool, routeOf(second.id)!, second.id, world.owner.accountId, [
      'moderation:read_reports',
    ]);
    const [reported] = await recordedEvents(world, report.reportId, 'com.rezics.content.report.created.v1');
    await createReportEffect(world.db.pool).run(reported!);
    await world.checked('GET', `${base}/reports${selection}`, undefined, 404, readerOptions);
    const queue = await world.checked('GET', `${base}/reports${selection}`, undefined, 200);
    expect(queue.reports).toMatchObject([{ id: report.reportId, target: { kind: 'thread', id: second.id } }]);

    const pin = `${base}/pins/${first.id}`;
    await world.checked('PUT', `${pin}${selection}`, { pinned: true }, 403, readerOptions);
    expect(await world.checked('PUT', `${pin}${selection}`, { pinned: true }, 200)).toEqual({
      placeId,
      threadId: first.id,
      pinned: true,
      pinPosition: 1,
    });
    const homePath = `/v1/realms/${placeId}/home`;
    const { discussions } = await world.checked('GET', homePath, undefined, 200);
    expect(discussions).toMatchObject({
      state: 'current',
      pinRevision: '1',
      threads: [
        { thread: { id: first.id }, pinned: true },
        { thread: { id: second.id }, pinned: false },
      ],
    });
    const advicePath = `${base}/pin-advice${selection}`;
    const selected = discussions.threads.map(
      ({ thread }: { thread: { id: string; firstPost: { revisionId: string } } }) => ({
        placeId,
        threadId: thread.id,
        sourceRevisionId: thread.firstPost.revisionId,
      }),
    );
    const input = { selected, pinRevision: discussions.pinRevision };
    const advice = await world.checked('POST', advicePath, input, 200);
    expect(advice).toMatchObject({
      state: 'ready',
      placeId,
      viewer: { kind: 'account', id: world.owner.accountId },
      pinRevision: '1',
      management: 'allowed',
      threads: [
        { threadId: first.id, pinned: true, actions: ['unpin'] },
        { threadId: second.id, pinned: false, actions: ['pin'] },
      ],
    });
    expect(advice).not.toHaveProperty('boardId');

    // A grant on one Thread exposes its reports without giving the reader any curation authority.
    await seedGovernanceAuthority(world.db.pool, routeOf(first.id)!, first.id, reader.accountId, [
      'moderation:read_reports',
    ]);
    const inspected = await world.checked('POST', advicePath, input, 200, readerOptions);
    expect(inspected).toMatchObject({
      state: 'ready',
      management: 'denied',
      viewer: { kind: 'account', id: reader.accountId },
    });
    expect(inspected.threads).toEqual([
      { threadId: first.id, pinned: true, actions: [], reportsReadable: true },
      { threadId: second.id, pinned: false, actions: [] },
    ]);
    const readingPath = `/v1/threads/${first.id}/reading-page`;
    const reading = await world.checked('GET', readingPath, undefined, 200);
    expect(reading.thread.id).toBe(first.id);
    expect(reading.thread.firstPost.id).toBe(first.firstPost.id);
    expect(documentText(reading.thread.firstPost.body)).toBe(firstText);
    expect(reading.documentMedia).toMatchObject({ state: 'available' });
    expect(reading).toHaveProperty('mentions');
    expect(reading).toHaveProperty('conversationActivity');
    expect(reading).not.toHaveProperty('reviewContext');

    await world.checked('PUT', `${pin}${selection}`, { pinned: false }, 200);
    const after = await world.checked('GET', homePath, undefined, 200);
    expect(after.discussions).toMatchObject({ pinRevision: '2', threads: [{ pinned: false }, { pinned: false }] });
    expect(await world.checked('POST', advicePath, input, 200)).toEqual({ state: 'stale' });
    const reopened = await world.checked('GET', readingPath, undefined, 200);
    expect(reopened.thread.firstPost.id).toBe(first.firstPost.id);
    expect(documentText(reopened.thread.firstPost.body)).toBe(firstText);

    await world.checked('PUT', slow, { intervalSeconds: 45 }, 403, readerOptions);
    await seedGovernanceAuthority(world.db.pool, routeOf(placeId)!, placeId, reader.accountId, ['moderation:takedown']);
    const slowOptions = { ...readerOptions, key: crypto.randomUUID() };
    const changed = await world.checked('PUT', slow, { intervalSeconds: 45 }, 200, slowOptions);
    expect(changed).toMatchObject({ intervalSeconds: 45, canChange: true, exempt: true });
    await world.db.admin.query(
      "DELETE FROM access.resource_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action='moderation:takedown'",
      [routeOf(placeId)!, placeId, reader.accountId],
    );
    await world.checked('PUT', slow, { intervalSeconds: 45 }, 403, slowOptions);
    expect(await world.checked('GET', slow, undefined, 200, readerOptions)).toMatchObject({
      intervalSeconds: 45,
      canChange: false,
      exempt: false,
    });

    expect(await world.checked('GET', watch, undefined, 200, readerOptions)).toMatchObject({
      viewer: { watching: true, revision: 1 },
    });
  } finally {
    await world.close();
  }
}, 120_000);

test('independent direct watch choices preserve continuous enrollment and deliver one opening', async () => {
  const w = await realmBoardWorld();
  try {
    const reader = await w.person();
    const viewer = { bearer: reader.bearer };
    const placeId = w.realm.realmId;
    const realm = '/v1/realms/' + placeId;
    const directory = realm + '/discussionClassifications';
    const watch = '/v1/publication-places/' + placeId + '/watch?kind=discussion';
    const list = '/v1/accounts/' + reader.accountId + '/watches';
    const grant = (id: string) =>
      w.checked('POST', '/v1/grants', {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id },
        actions: ['gate:realm_discussion_classification'],
        valid: '(,)',
      });
    await grant(w.owner.accountId);
    const option = (label: string) => ({ id: crypto.randomUUID(), label, managerOnly: false });
    const parent = option('Books');
    const field = { source: 'assignment', required: false, maximum: 1 };
    await w.checked(
      'PUT',
      realm + '/discussionFields',
      {
        policyRevision: 0,
        fields: [
          {
            ...field,
            id: crypto.randomUUID(),
            name: 'Topic',
            options: [parent, { ...option('Fiction'), parentId: parent.id }],
          },
          { ...field, id: crypto.randomUUID(), name: 'Status', options: [option('Open')] },
          {
            ...field,
            id: crypto.randomUUID(),
            name: 'Confirmed',
            source: 'approval',
            options: [{ id: crypto.randomUUID(), subjectId: w.conceptId, managerOnly: true }],
          },
        ],
      },
      200,
    );
    const { fields, policyRevision } = await w.checked('GET', directory + '?fieldsOnly=yes', undefined, 200);
    const [books, fiction] = fields[0].options.map((item: { id: string }) => item.id);
    const open = fields[1].options[0].id;
    const start = { watching: true, expectedRevision: 0 };
    const selected = (...choiceIds: string[]) => ({ choiceIds, policyRevision });
    const selection = selected(books);
    await w.checked('PUT', watch, { ...start, selection }, 403, viewer);
    await grant(reader.accountId);
    await w.checked('PUT', watch, { ...start, selection: selected(books, fields[2].options[0].id) }, 404, viewer);
    for (const invalid of [
      selected(),
      selected(books, books),
      selected(...Array.from({ length: 33 }, () => crypto.randomUUID())),
    ])
      await w.checked('PUT', watch, { ...start, selection: invalid }, 400, viewer);
    await w.checked('PUT', watch, { ...start, selection: { ...selection, policyRevision: 0 } }, 409, viewer);
    await w.checked('PUT', watch, start, 200, viewer);

    async function publish(choices: string[]) {
      const { thread } = await w.checked('POST', '/v1/threads', {
        placeId,
        title: 'Book discussion',
        body: fromPlainText('New reading'),
        licence: 'MIT',
        visibility: 'published',
        classification: { policyRevision, choices },
      });
      const [event] = await recordedEvents(w, thread.firstPost.id, 'com.rezics.content.post.published.v1');
      return {
        async change(next: string[]) {
          const { thread: current } = await w.checked('GET', directory + '?threadId=' + thread.id, undefined, 200);
          await w.checked(
            'PUT',
            directory + '/' + thread.id,
            {
              policyRevision,
              revision: current.revision,
              openingRevisionId: current.openingRevisionId,
              choices: next,
              filingAs: 'manager',
            },
            200,
          );
        },
        async deliver() {
          await processBoardWatchNoticePage(w.db.pool, w.kernel.testAccess, event!, w.routeKey);
          const result = await w.db.admin.query(
            "SELECT 1 FROM content.notice WHERE route=$1 AND recipient_id=$2 AND source_id=$3 AND kind='publication_activity'",
            [routeOf(reader.accountId), reader.accountId, thread.firstPost.id],
          );
          return result.rowCount;
        },
      };
    }

    const pending = await publish([books]);
    const before = await w.checked('GET', list + '?kind=publication', undefined, 200, viewer);
    const request = { watching: true, expectedRevision: 1, selection, replace: true };
    const retry = { ...viewer, key: crypto.randomUUID() };
    expect(await w.checked('PUT', watch, request, 200, retry)).toEqual({ watching: true, revision: 2 });
    await w.checked('PUT', watch, request, 200, retry);
    await w.checked('PUT', watch, { ...request, selection: selected(fiction) }, 422, retry);
    await w.checked('PUT', watch, { ...start, expectedRevision: 2 }, 409, viewer);
    expect(await pending.deliver()).toBe(0);
    const inventory = async () => (await w.checked('GET', list + '?kind=publication', undefined, 200, viewer)).items[0];
    const active = await inventory();
    expect(active.id).not.toBe(before.items[0].id);
    const bookChoice = { choiceId: books, fieldName: 'Topic', name: 'Books' };
    const openChoice = { choiceId: open, fieldName: 'Status', name: 'Open' };
    expect(active.scope).toEqual({ choices: [bookChoice], policyRevision, incomplete: false });
    expect(await (await publish([fiction])).deliver()).toBe(0);
    const opened = await publish([]);
    await opened.change([books]);
    expect(await opened.deliver()).toBe(0);
    const moved = await publish([books]);
    await moved.change([fiction]);
    await moved.change([books]);
    expect(await moved.deliver()).toBe(0);
    const retained = await publish([books]);
    await retained.change([books, open]);
    expect(await retained.deliver()).toBe(1);
    expect(await retained.deliver()).toBe(1);

    const keepBooks = await publish([books]);
    const beforeOpen = await publish([open]);
    const extend = { ...request, expectedRevision: 2, selection: selected(open, books) };
    const again = { ...viewer, key: crypto.randomUUID() };
    await w.checked('PUT', watch, { ...extend, replace: undefined }, 409, viewer);
    expect((await w.checked('PUT', watch, extend, 200, again)).revision).toBe(3);
    expect((await w.checked('PUT', watch, { ...extend, selection: selected(books, open) }, 200, again)).revision).toBe(
      3,
    );
    const both = await inventory();
    expect(both.id).toBe(active.id);
    expect(both.scope).toEqual({ choices: [bookChoice, openChoice], policyRevision, incomplete: false });
    // The two subscriptions have different start times. A page boundary between them
    // must advance over the later match instead of writing a second recipient decision.
    const frontier = {
      board_id: active.resourceId,
      choices: [books, open],
      published_at: '2100-01-01T00:00:00Z',
      cursor_time: null,
      cursor_id: null,
      limit: 1,
    };
    const [first] = await recipients.run(w.db.admin, frontier);
    expect(first?.choice_ids).toEqual([books, open].sort());
    expect(first?.duplicate).toBe(false);
    const [late] = await recipients.run(w.db.admin, {
      ...frontier,
      cursor_time: first!.created_at,
      cursor_id: first!.watch_id,
    });
    expect(late).toMatchObject({ watch_id: first!.watch_id, duplicate: true });
    await w.checked('DELETE', list + '/' + active.id + '?kind=publication', { expectedRevision: 2 }, 409, viewer);
    expect(await keepBooks.deliver()).toBe(1);
    expect(await beforeOpen.deliver()).toBe(0);
    const overlap = await publish([books, open]);
    expect(await overlap.deliver()).toBe(1);
    expect(await overlap.deliver()).toBe(1);
    const dropped = await publish([books]);
    const retainedStatus = await publish([books, open]);
    await w.checked('PUT', watch, { ...extend, expectedRevision: 3, selection: selected(open) }, 200, viewer);
    const readRealm = {
      resource: { route: routeOf(placeId), id: placeId },
      subject: { kind: 'account', id: reader.accountId },
      actions: ['realm:read'],
      valid: '(,)',
    };
    await w.checked('POST', '/v1/grants', readRealm);
    await w.checked('PATCH', realm, { visibility: 'protected' }, 200, {
      headers: { 'if-match': JSON.stringify(w.realm.headRevisionId) },
    });
    const restoreBooks = { ...extend, expectedRevision: 4 };
    const scopedRetry = { ...viewer, key: crypto.randomUUID() };
    await w.checked('PUT', watch, restoreBooks, 200, scopedRetry);
    expect((await w.checked('GET', watch, undefined, 200, viewer)).viewer.scope).toEqual(both.scope);
    expect(await dropped.deliver()).toBe(0);
    expect(await retainedStatus.deliver()).toBe(1);

    // The directory grant stays active throughout loss and restoration of Realm access.
    const withheld = await publish([books]);
    await w.checked('POST', '/v1/grants:revoke', readRealm, 200);
    await w.checked('PUT', watch, restoreBooks, 404, scopedRetry);
    const concealed = await inventory();
    expect(concealed).toMatchObject({ id: active.id, state: 'unavailable' });
    expect(concealed).not.toHaveProperty('scope');
    expect(await withheld.deliver()).toBe(0);
    await w.checked('POST', '/v1/grants', readRealm);
    expect(await withheld.deliver()).toBe(0);
    expect(await (await publish([books])).deliver()).toBe(1);

    const revoked = await publish([books]);
    const removed = await w.db.admin.query(
      `DELETE FROM access.resource_grant WHERE route=0 AND resource_id=$1 AND subject_kind='identity'
        AND subject_id=$2 AND subject_role='' AND action='gate:realm_discussion_classification'`,
      [GLOBAL_CONTEXT, reader.accountId],
    );
    expect(removed.rowCount).toBe(1);
    expect(await revoked.deliver()).toBe(0);
    expect(await inventory()).toMatchObject({ id: active.id, state: 'unavailable' });
    await w.checked('PUT', watch, request, 403, retry);
    await grant(reader.accountId);
    expect(await revoked.deliver()).toBe(0);
    expect((await inventory()).scope).toEqual(both.scope);

    const remaining = await publish([books, open]);
    const retired = await publish([books]);
    await w.checked('PUT', realm + '/discussionFields', { policyRevision, fields: [fields[1]] }, 200);
    expect((await inventory()).scope).toEqual({
      choices: [openChoice],
      policyRevision: policyRevision + 1,
      incomplete: true,
    });
    expect(await remaining.deliver()).toBe(1);
    expect(await retired.deliver()).toBe(0);
    await w.checked('PUT', realm + '/discussionFields', { policyRevision: policyRevision + 1, fields: [] }, 200);
    expect(await retired.deliver()).toBe(0);
    expect((await w.checked('GET', watch, undefined, 200, viewer)).viewer).toEqual({
      state: 'current',
      watching: true,
      revision: 5,
      scope: null,
    });
    const unavailable = await inventory();
    expect(unavailable).toMatchObject({ id: active.id, state: 'unavailable' });
    expect(unavailable).not.toHaveProperty('scope');
    await w.checked('DELETE', list + '/' + active.id + '?kind=publication', { expectedRevision: 5 }, 200, viewer);
    const cleared = await w.db.admin.query(
      'SELECT 1 FROM content.publication_watch_choice WHERE route=$1 AND watcher_account_id=$2',
      [routeOf(reader.accountId), reader.accountId],
    );
    expect(cleared.rowCount).toBe(0);
  } finally {
    await w.close();
  }
}, 120_000);

test('a private saved intersection enrolls separately and all overlapping views share one live publication decision', async () => {
  const w = await realmBoardWorld();
  try {
    const reader = await w.person();
    const viewer = { bearer: reader.bearer };
    const realmId = w.realm.realmId as string;
    const path = '/v1/accounts/' + reader.accountId + '/discussion-views';
    const directory = '/v1/realms/' + realmId + '/discussionClassifications';
    const grant = (id: string) => ({
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    });
    await w.checked('POST', '/v1/grants', grant(w.owner.accountId));
    const edition = await w.subject('bf:Instance');
    await w.checked(
      'PUT',
      '/v1/publication-places/' + realmId + '/answer-policy',
      { expectedRevision: 0, mode: 'questions' },
      204,
    );
    const field = { source: 'assignment', required: false, maximum: 1 };
    const option = (label: string) => ({ id: crypto.randomUUID(), label, managerOnly: false });
    const bugs = option('Bugs');
    await w.checked(
      'PUT',
      '/v1/realms/' + realmId + '/discussionFields',
      {
        policyRevision: 0,
        fields: [
          {
            ...field,
            id: crypto.randomUUID(),
            name: 'Section',
            options: [bugs, { ...option('Editor'), parentId: bugs.id }],
          },
          { ...field, id: crypto.randomUUID(), name: 'Topic', options: [option('Translation')] },
          ...['Verified', 'Reviewed'].map((name) => ({
            ...field,
            id: crypto.randomUUID(),
            name,
            source: 'approval',
            options: [{ id: crypto.randomUUID(), subjectId: edition, managerOnly: true }],
          })),
        ],
      },
      200,
    );
    const { policyRevision, fields } = await w.checked('GET', directory + '?fieldsOnly=yes', undefined, 200);
    const [section, topic, verified, reviewed] = fields;
    const choices = [section.options[0].id, topic.options[0].id] as string[];
    const selection = { subjectId: w.conceptId, filters: choices.join(','), sort: 'oldest' };
    const save = {
      action: 'save',
      realmId,
      policyRevision,
      expectedRevision: 0,
      name: 'Translation issues',
      selection,
    };
    const list = async () => (await w.checked('GET', path, undefined, 200, viewer)).views;
    const put = (input: unknown, status = 200, key = crypto.randomUUID()) =>
      w.checked('PUT', path, input, status, { ...viewer, key });
    await put(save, 403);
    await w.checked('POST', '/v1/grants', grant(reader.accountId));
    await put({ ...save, selection: { ...selection, phrase: 'private reply' } }, 400);
    await put({ ...save, selection: { ...selection, cursor: 'old result page' } }, 400);
    const key = crypto.randomUUID();
    const receipt = await put(save, 200, key);
    expect(await put(save, 200, key)).toEqual(receipt);
    const { viewId } = receipt;
    const quiet = { viewId, revision: 1, name: save.name, selection, realmId, subscribed: false };
    expect(await list()).toEqual([quiet]);
    await w.checked('GET', path, undefined, 404);
    await w.checked('PUT', path, { action: 'remove', viewId, expectedRevision: 1 }, 404);
    const effect = createBoardWatchNoticeEffect(w.db.pool, w.kernel.testAccess, w.routeKey);
    async function publish({
      filed = choices,
      subject = w.conceptId,
      title = 'A new report',
      body = 'Translation',
      question = false,
    } = {}) {
      const { thread } = await w.checked('POST', '/v1/threads', {
        placeId: realmId,
        title,
        visibility: 'published',
        body: fromPlainText(body),
        licence: 'MIT',
        ...(question ? { question: true, subjectId: subject } : { subjectIds: [subject] }),
        classification: { policyRevision, choices: filed },
      });
      const post = thread.firstPost;
      const [event] = await recordedEvents(w, post.id, 'com.rezics.content.post.published.v1');
      return {
        post,
        threadId: thread.id as string,
        async deliver() {
          await effect.run(event!);
          return (
            await w.db.admin.query(
              'SELECT kind FROM content.notice WHERE route=$1 AND recipient_id=$2 AND source_id=$3',
              [routeOf(reader.accountId), reader.accountId, post.id],
            )
          ).rows;
        },
      };
    }

    async function subscribe(name: string, selection: Record<string, string>) {
      const { viewId } = await put({ ...save, name, selection });
      await put({ action: 'subscribe', viewId, expectedRevision: 1 });
      return () => put({ action: 'remove', viewId, expectedRevision: 2 });
    }
    const editionQuestions = { subjectId: edition, questionsOnly: 'yes' };
    const ask = () =>
      publish({ filed: [], subject: edition, question: true, title: 'Is this edition missing a page?' });
    type Question = Awaited<ReturnType<typeof ask>>;
    async function reply({ threadId }: Question, bearer = w.owner.bearer, parentId?: string) {
      const { post } = await w.checked(
        'POST',
        '/v1/threads/' + threadId + '/posts',
        { parentId, visibility: 'published', licence: 'MIT', body: fromPlainText('Check the appendix.') },
        201,
        { bearer },
      );
      return { postId: post.id as string, revisionId: post.revisionId as string };
    }
    async function hiddenReply(question: Question) {
      const { postId } = await reply(question);
      await seedResourceDenial(w.db.admin, routeOf(postId)!, postId, reader.accountId, ['post:read']);
    }
    const accept = ({ threadId }: Question, answer: Awaited<ReturnType<typeof reply>>) =>
      w.checked('PUT', '/v1/threads/' + threadId + '/accepted-answer', { expectedSelectionId: null, answer }, 204);
    const approved = verified.options[0].id as string;
    async function approve({ threadId, post }: Question, revision = 0, filing = [approved]) {
      await w.checked(
        'PUT',
        directory + '/' + threadId,
        { policyRevision, revision, openingRevisionId: post.revisionId, filingAs: 'manager', choices: filing },
        200,
      );
    }
    const accepted = 'com.rezics.content.thread.accepted-answer.changed.v1';
    const classified = 'com.rezics.content.thread.classified.v1';
    const published = 'com.rezics.content.post.published.v1';
    async function destinations(question: Question, type: string, subject = question.threadId) {
      const [event] = await recordedEvents(w, subject, type);
      return dispatch(question, event!);
    }
    async function dispatch({ threadId }: Question, event: CloudEvent) {
      expect(effect.types).toContain(event.type);
      await effect.run(event);
      const { items } = await w.checked(
        'GET',
        '/v1/accounts/' + reader.accountId + '/notifications?kind=discussion_view',
        undefined,
        200,
        viewer,
      );
      return items.flatMap((item: { threadId: string; postId: string }) =>
        item.threadId === threadId ? [item.postId] : [],
      );
    }

    // Recheck absence at dispatch for this reader, even when a reply arrived before the opening event ran.
    const stopWaiting = await subscribe('First replies needed', { ...editionQuestions, replyStatus: 'no-replies' });
    // A mismatched replay must not close an existing Board row before the real opening event reaches views.
    const unanswered = await ask();
    const [original] = await recordedEvents(w, unanswered.post.id, published);
    await processBoardWatchNoticePage(w.db.pool, w.kernel.testAccess, original!, w.routeKey);
    const wrongTime = (event: CloudEvent) => ({ ...event, time: new Date(Date.parse(event.time) + 1).toISOString() });
    await effect.run(wrongTime(original!));
    expect(await unanswered.deliver()).toEqual([{ kind: 'discussion_view' }]);
    expect(await (await publish({ question: true, subject: await w.subject('bf:Instance') })).deliver()).toEqual([]);
    expect(await (await publish({ subject: edition })).deliver()).toEqual([]);

    // Both events run after author erasure retained the exact public reply head.
    const stopRetained = await subscribe('Replies awaiting selection', {
      ...editionQuestions,
      replyStatus: 'unaccepted',
    });
    const contributor = await w.person();
    const replied = await ask();
    const retained = await reply(replied, contributor.bearer);
    const marked = await w.db.admin.query(
      markAuthorErased.sql,
      nativeQueryValues(markAuthorErased, {
        route: routeOf(retained.postId)!,
        account_id: contributor.accountId,
        item_kind: 'post',
        item_id: retained.postId,
      }),
    );
    expect(marked.rowCount).toBe(1);
    expect(await replied.deliver()).toEqual([]);
    expect(await destinations(replied, published, retained.postId)).toEqual([replied.post.id]);
    await stopRetained();

    const privateReply = await ask();
    await hiddenReply(privateReply);
    expect(await privateReply.deliver()).toEqual([{ kind: 'discussion_view' }]);

    // Dispatch the event that should fail first so the shared decision cannot hide a false positive.
    const stopNested = await subscribe('Questions with replies', { ...editionQuestions, replyStatus: 'unaccepted' });
    for (const denied of [false, true]) {
      const question = await ask();
      const parent = await reply(question);
      const child = await reply(question, undefined, parent.postId);
      await w.checked('DELETE', '/v1/posts/' + parent.postId, undefined, 204);
      if (denied) {
        await seedResourceDenial(w.db.admin, routeOf(parent.postId)!, parent.postId, reader.accountId, ['post:read']);
      }
      await w.checked('GET', '/v1/posts/' + child.postId, undefined, denied ? 404 : 200, viewer);
      if (denied) {
        expect(await destinations(question, published, child.postId)).toEqual([]);
        expect(await question.deliver()).toEqual([{ kind: 'discussion_view' }]);
      } else {
        expect(await question.deliver()).toEqual([]);
        expect(await destinations(question, published, child.postId)).toEqual([question.post.id]);
      }
    }
    await stopNested();
    await stopWaiting();

    const stopOpen = await subscribe('Still open', { ...editionQuestions, answerStatus: 'no-accepted-answer' });
    expect(await (await ask()).deliver()).toEqual([{ kind: 'discussion_view' }]);
    const open = await ask();
    await reply(open);
    expect(await open.deliver()).toEqual([{ kind: 'discussion_view' }]);
    const resolved = await ask();
    await accept(resolved, await reply(resolved));
    expect(await resolved.deliver()).toEqual([]);
    await stopOpen();

    // Matching after enrollment is insufficient when the opening itself predates enrollment.
    const old = await ask();
    expect(await old.deliver()).toEqual([]);
    const stopApproved = await subscribe('Confirmed editions', { filters: approved });
    const stopAnswered = await subscribe('Resolved questions', { ...editionQuestions, answerStatus: 'accepted' });
    const stopReplied = await subscribe('Awaiting selection', { ...editionQuestions, replyStatus: 'unaccepted' });
    await approve(old);
    expect(await destinations(old, classified)).toEqual([]);

    // Approval, a reply or acceptance can qualify a question later. Each alert opens the same first Post.
    const verifiedQuestion = await ask();
    expect(await verifiedQuestion.deliver()).toEqual([]);
    await approve(verifiedQuestion);
    const [approval] = await recordedEvents(w, verifiedQuestion.threadId, classified);
    await approve(verifiedQuestion, 1, [approved, choices[0]!]);
    await effect.run(approval!);
    expect(await verifiedQuestion.deliver()).toEqual([{ kind: 'discussion_view' }]);

    // Removing and approving again on the same opening cannot revive the first event.
    const changed = await ask();
    await approve(changed);
    const [obsolete] = await recordedEvents(w, changed.threadId, classified);
    await approve(changed, 1, []);
    await approve(changed, 2);
    await effect.run(obsolete!);
    expect(await changed.deliver()).toEqual([]);
    const waiting = await ask();
    expect(await waiting.deliver()).toEqual([]);
    const candidate = await reply(waiting);
    expect(await destinations(waiting, published, candidate.postId)).toEqual([waiting.post.id]);
    await accept(waiting, candidate);
    expect(await destinations(waiting, accepted)).toEqual([waiting.post.id]);
    const answered = await ask();
    expect(await answered.deliver()).toEqual([]);
    const selected = await reply(answered);
    await accept(answered, selected);
    expect(await destinations(answered, published, selected.postId)).toEqual([]);
    expect(await destinations(answered, accepted)).toEqual([answered.post.id]);

    // Neither the opening nor the triggering reply can be restored to retry a refused publication.
    const delayed = await ask();
    const visibility = async (postId: string, state: 'taken_down' | 'published') => {
      const changed = await w.db.admin.query(
        'UPDATE content.post SET visibility=$3, security_revision=security_revision+1 WHERE route=$1 AND post_id=$2',
        [routeOf(postId), postId, state],
      );
      expect(changed.rowCount).toBe(1);
    };
    for (const target of ['opening', 'reply']) {
      const { postId } = await reply(delayed);
      const [event] = await recordedEvents(w, postId, published);
      const withdrawn = target === 'opening' ? delayed.post.id : postId;
      await visibility(withdrawn, 'taken_down');
      await effect.run(event!);
      await visibility(withdrawn, 'published');
      expect(await destinations(delayed, published, postId)).toEqual([]);
    }
    // An older worker still holds a recipient page when a second worker observes the withdrawal.
    const concurrent = await reply(delayed);
    const [overlap] = await recordedEvents(w, concurrent.postId, published);
    const paused = pauseDiscussionViewRead(w.db.pool, delayed.post.id);
    const sending = dispatch(delayed, overlap!);
    try {
      await Promise.race([
        paused.reached,
        sending.then(() => {
          throw new Error('The reply did not reach the enrolled reader');
        }),
      ]);
      await visibility(concurrent.postId, 'taken_down');
      await effect.run(overlap!);
      await visibility(concurrent.postId, 'published');
      paused.release();
      expect(await sending).toEqual([]);
    } finally {
      paused.restore();
      await sending.catch(() => {});
    }
    // A refusal is local to its event. An unverified first attempt cannot preempt a new reply.
    const fresh = await reply(delayed);
    const [freshEvent] = await recordedEvents(w, fresh.postId, published);
    await effect.run(wrongTime(freshEvent!));
    expect(await destinations(delayed, published, fresh.postId)).toEqual([delayed.post.id]);

    // A refusal under the account preference covers the opening even if another view matches later.
    const setAlerts = (expectedVersion: number, enabled: boolean) =>
      w.checked(
        'PATCH',
        '/v1/accounts/' + reader.accountId + '/preferences',
        { expectedVersion, notifications: { discussion_view: enabled } },
        200,
        viewer,
      );
    const suppressed = await ask();
    expect(await suppressed.deliver()).toEqual([]);
    const pendingReply = await reply(suppressed);
    const off = await setAlerts(0, false);
    expect(await destinations(suppressed, published, pendingReply.postId)).toEqual([]);
    await setAlerts(off.version, true);
    await accept(suppressed, pendingReply);
    expect(await destinations(suppressed, accepted)).toEqual([]);
    await stopApproved();
    await stopAnswered();
    await stopReplied();

    // Both approvals survive at dispatch. Only revision 1 completes ANY and only revision 2 completes ALL.
    const approvals = [approved, reviewed.options[0].id as string];
    for (const any of [true, false]) {
      const stop = await subscribe(any ? 'Either review' : 'Both reviews', {
        ...editionQuestions,
        filters: approvals.join(','),
        ...(any ? { match: 'any' } : {}),
      });
      for (const matchFirst of [true, false]) {
        const question = await ask();
        await approve(question);
        await approve(question, 1, approvals);
        const [first, second] = await recordedEvents(w, question.threadId, classified, classified);
        const match = any ? first! : second!;
        const other = any ? second! : first!;
        const expected = [question.post.id];
        expect(await dispatch(question, matchFirst ? match : other)).toEqual(matchFirst ? expected : []);
        expect(await dispatch(question, matchFirst ? other : match)).toEqual(expected);
      }
      await stop();
    }

    // The reply alone cannot satisfy an approval intersection. Eight newer, hidden replies fill the first window.
    const stopCombined = await subscribe('Verified with replies', {
      ...editionQuestions,
      filters: approved,
      replyStatus: 'unaccepted',
    });
    const combined = await ask();
    expect(await combined.deliver()).toEqual([]);
    const visible = await reply(combined);
    expect(await destinations(combined, published, visible.postId)).toEqual([]);
    for (let index = 0; index < 8; index++) await hiddenReply(combined);
    await approve(combined);
    expect(await destinations(combined, classified)).toEqual([combined.post.id]);
    const continued = await w.db.admin.query(
      `SELECT views_done, view_resume_id FROM content.publication_watch_notice_work
       WHERE route=$1 AND post_id=$2 AND view_step > 1`,
      [routeOf(combined.post.id), combined.post.id],
    );
    expect(continued.rows).toEqual([{ views_done: true, view_resume_id: null }]);
    await stopCombined();

    // An Editor report qualifies through its parent only if it is a question without a Topic.
    const search = await put({
      ...save,
      name: 'Unfiled freeze questions',
      selection: {
        filters: section.options[0].id,
        descendants: 'yes',
        subjectId: w.conceptId,
        questionsOnly: 'yes',
        emptyFieldId: topic.id,
        query: 'FrEeZe',
      },
    });
    await put({ action: 'subscribe', viewId: search.viewId, expectedRevision: 1 });
    const editor = { filed: [section.options[1].id], question: true };
    const titleHit = { title: 'Why does the editor FREEZE?' };
    const bodyHit = { body: 'It can freeze while saving.' };
    for (const match of [titleHit, bodyHit]) {
      expect(await (await publish({ ...editor, ...match })).deliver()).toEqual([{ kind: 'discussion_view' }]);
    }
    for (const miss of [
      { title: 'Another editor question' },
      { question: false },
      { subject: w.schemeId },
      { filed: [] },
      { filed: [section.options[1].id, topic.options[0].id] },
    ]) {
      expect(await (await publish({ ...editor, ...titleHit, ...miss })).deliver()).toEqual([]);
    }
    // Dispatch the original event after an edit. Both the first publication and current text must qualify.
    const absent = { title: 'A new report', body: 'Translation' };
    for (const match of [titleHit, bodyHit]) {
      for (const [before, after] of [
        [absent, match],
        [match, absent],
      ] as const) {
        const opening = await publish({ ...editor, ...before });
        const { title, body } = { ...absent, ...after };
        await w.checked(
          'POST',
          '/v1/posts/' + opening.post.id + '/revisions',
          { ...('title' in match ? { title } : {}), body: fromPlainText(body), licence: 'MIT' },
          200,
          { headers: { 'if-match': JSON.stringify(opening.post.revisionId) } },
        );
        expect(await opening.deliver()).toEqual([]);
      }
    }
    // The Subject key above must not be the only route to a descendant match.
    await put({
      ...save,
      viewId: search.viewId,
      expectedRevision: 2,
      name: 'Bugs and subcategories',
      selection: { filters: section.options[0].id, descendants: 'yes' },
    });
    await put({ action: 'subscribe', viewId: search.viewId, expectedRevision: 3 });
    expect(await (await publish(editor)).deliver()).toEqual([{ kind: 'discussion_view' }]);
    await put({ action: 'remove', viewId: search.viewId, expectedRevision: 4 });

    const trash = '/v1/accounts/' + reader.accountId + '/trash';
    const latestView = async () => {
      const page = await w.checked('GET', trash, undefined, 200, viewer);
      expect(page.items[0].kind).toBe('discussion_view');
      return trash + '/' + page.items[0].ticket;
    };
    const removedView = await latestView();
    await w.checked('GET', removedView, undefined, 403);
    expect(await w.checked('GET', removedView, undefined, 200, viewer)).toMatchObject({
      title: 'Bugs and subcategories',
    });
    expect(
      (
        await w.db.admin.query(
          'SELECT 1 FROM content.discussion_view_alert WHERE route=$1 AND account_id=$2 AND view_id=$3',
          [routeOf(reader.accountId), reader.accountId, search.viewId],
        )
      ).rowCount,
    ).toBe(0);
    const replacement = await put({ ...save, name: 'Bugs and subcategories' });
    await w.checked('POST', removedView + '/restore', undefined, 409, viewer);
    await put({ ...save, viewId: replacement.viewId, expectedRevision: 1, name: 'Renamed replacement' });
    await w.checked('POST', removedView + '/restore', undefined, 200, viewer);
    expect(await list()).toContainEqual({
      viewId: search.viewId,
      realmId,
      name: 'Bugs and subcategories',
      revision: 5,
      subscribed: false,
      selection: { filters: section.options[0].id, descendants: 'yes' },
    });
    await put({ action: 'subscribe', viewId: search.viewId, expectedRevision: 4 }, 409);
    await put({ action: 'remove', viewId: replacement.viewId, expectedRevision: 2 });
    await put({ action: 'remove', viewId: search.viewId, expectedRevision: 5 });
    const clearedView = await latestView();
    await w.checked('POST', clearedView + '/clear', undefined, 200, viewer);
    await w.checked('POST', clearedView + '/restore', undefined, 404, viewer);
    expect(
      (
        await w.db.admin.query(
          'SELECT name,trashed,enrolled_at FROM content.discussion_view WHERE route=$1 AND account_id=$2 AND view_id=$3',
          [routeOf(reader.accountId), reader.accountId, search.viewId],
        )
      ).rows,
    ).toEqual([{ name: 'Bugs and subcategories', trashed: true, enrolled_at: null }]);

    const earlier = await publish();
    await put({ action: 'subscribe', viewId, expectedRevision: 1 });
    expect(await earlier.deliver()).toEqual([]);
    expect(await (await publish({ filed: choices.slice(0, 1) })).deliver()).toEqual([]);
    expect(await (await publish({ subject: w.schemeId })).deliver()).toEqual([]);
    const revised = await publish();
    await w.checked(
      'POST',
      '/v1/posts/' + revised.post.id + '/revisions',
      { body: fromPlainText('Removed the reference'), licence: 'MIT', subjectIds: [] },
      200,
      { headers: { 'if-match': JSON.stringify(revised.post.revisionId) } },
    );
    expect(await revised.deliver()).toEqual([]);
    const due = await publish();
    expect(await due.deliver()).toEqual([{ kind: 'discussion_view' }]);
    expect(await due.deliver()).toEqual([{ kind: 'discussion_view' }]);
    const pending = await publish();
    const update = { ...save, viewId, name: 'Current reports', expectedRevision: 2 };
    await put({ ...update, expectedRevision: 1 }, 409);
    await put(update);
    expect(await list()).toEqual([{ ...quiet, name: update.name, revision: 3 }]);
    await put({ action: 'subscribe', viewId, expectedRevision: 3 });
    expect(await pending.deliver()).toEqual([]);

    // The only matching view for this recipient can lie beyond the first raw enrollment page.
    for (let n = 0; n < VIEW_ENROLLMENT_BUDGET; n++) {
      const another = await put({
        ...save,
        name: 'Alternative ' + n,
        selection: {
          ...selection,
          ...(n === VIEW_ENROLLMENT_BUDGET - 1 ? { match: 'any' } : {}),
        },
      });
      await put({ action: 'subscribe', viewId: another.viewId, expectedRevision: 1 });
    }
    const late = await publish({ filed: choices.slice(1) });
    expect(await late.deliver()).toEqual([{ kind: 'discussion_view' }]);
    const overlap = await publish();
    expect(await overlap.deliver()).toEqual([{ kind: 'discussion_view' }]);
    expect(
      (
        await w.db.admin.query(
          'SELECT views_done, view_cursor_id FROM content.publication_watch_notice_work WHERE route=$1 AND post_id=$2',
          [routeOf(overlap.post.id), overlap.post.id],
        )
      ).rows,
    ).toEqual([{ views_done: true, view_cursor_id: expect.any(String) }]);
    const revoked = await publish();
    await w.checked('POST', '/v1/grants:revoke', grant(reader.accountId), 200);
    expect(await revoked.deliver()).toEqual([]);
    await put({ action: 'unsubscribe', viewId, expectedRevision: 4 });
    await put({ action: 'subscribe', viewId, expectedRevision: 5 }, 403);
    await put({ action: 'remove', viewId, expectedRevision: 5 });
    expect(await list()).toHaveLength(VIEW_ENROLLMENT_BUDGET);
    await w.checked('POST', '/v1/grants', grant(reader.accountId));
    expect(await revoked.deliver()).toEqual([]);

    // A place can turn off acceptance without turning off visibility of ordinary replies.
    await w.checked(
      'PUT',
      '/v1/publication-places/' + realmId + '/answer-policy',
      { expectedRevision: 1, mode: 'off' },
      204,
    );
    const stopOrdinary = await subscribe('Edition discussion', { subjectId: edition, replyStatus: 'unaccepted' });
    const ordinary = await publish({ subject: edition });
    expect(await ordinary.deliver()).toEqual([]);
    const ordinaryReply = await reply(ordinary);
    expect(await destinations(ordinary, published, ordinaryReply.postId)).toEqual([ordinary.post.id]);
    await stopOrdinary();
  } finally {
    await w.close();
  }
}, 120_000);
