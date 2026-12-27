import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { expect, test } from 'bun:test';
import { documentText, fromPlainText } from '@rezics/document';
import { createBoardEffect } from '../../src/content/board-projection.ts';
import { createReportEffect } from '../../src/content/report-effect.ts';
import recipients from '../../src/content/board-watch-recipients.sql';
import { processBoardWatchNoticePage } from '../../src/content/board-watch-notices.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/contract/global-context.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedGovernanceAuthority } from './support/disclosure-fixtures.ts';

async function recordedEvents(world: Awaited<ReturnType<typeof realmBoardWorld>>, subject: string, ...types: string[]) {
  const found = new Map<string, CloudEvent>();
  const partition = partitionOf(routeOf(subject)!);
  const consumer = `place_watch_${crypto.randomUUID().replaceAll('-', '')}`;
  while (found.size < types.length) {
    const batch = await readBatch(world.db.pool, {
      consumer,
      partition,
      async apply(envelopes) {
        for (const { events } of envelopes) {
          for (const event of events) {
            if (event?.subject === subject && types.includes(event.type)) found.set(event.type, event);
          }
        }
      },
    });
    if (batch.status !== 'read' || batch.envelopes === 0) break;
  }
  return types.map((type) => {
    const event = found.get(type);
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
