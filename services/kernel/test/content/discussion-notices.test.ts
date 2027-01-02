import { expect, spyOn, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import * as classifications from '../../src/content/classification-evidence.ts';
import { createContentWorkAccess } from '../../src/content/register.ts';
import { contentNoticeEffects } from '../../src/content/relays.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('one report, one author and one watcher follow only actual, readable decisions', async () => {
  const w = await realmBoardWorld();
  try {
    const author = await w.person();
    const watcher = await w.person();
    for (const person of [w.owner, watcher]) {
      await w.checked('POST', '/v1/grants', {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: person.accountId },
        actions: ['gate:realm_discussion_classification'],
        valid: '(,)',
      });
    }
    const realmId = w.realm.realmId as string;
    await w.checked(
      'PUT',
      '/v1/publication-places/' + realmId + '/answer-policy',
      { expectedRevision: 0, mode: 'questions' },
      204,
    );
    const base = '/v1/realms/' + realmId;
    const directory = base + '/discussionClassifications';
    const field = (name: string, label: string) => ({
      name,
      id: crypto.randomUUID(),
      source: 'assignment',
      required: false,
      maximum: 1,
      options: [{ id: crypto.randomUUID(), label, managerOnly: true }],
    });
    await w.checked(
      'PUT',
      base + '/discussionFields',
      {
        policyRevision: 0,
        fields: [{ ...field('Resolution', 'Fixed'), status: true }, field('Area', 'Library')],
      },
      200,
    );
    const definition = await w.checked('GET', directory + '?fieldsOnly=yes', undefined, 200);
    const fields = definition.fields;
    let policyRevision = definition.policyRevision;
    const fixed = fields[0].options[0].id;
    const area = fields[1].options[0].id;
    const publish = { visibility: 'published', licence: 'MIT' };
    const { thread } = await w.checked('POST', '/v1/threads', {
      ...publish,
      placeId: realmId,
      title: 'Missing page numbers',
      question: true,
      body: fromPlainText('How do I restore page numbers?'),
      classification: { policyRevision, choices: [] },
    });
    const path = '/v1/threads/' + thread.id;
    const { post } = await w.checked(
      'POST',
      path + '/posts',
      {
        ...publish,
        body: fromPlainText('Open the reading menu and choose Page numbers.'),
      },
      201,
      { bearer: author.bearer },
    );
    const watch = ({ bearer }: typeof watcher) => w.checked('PUT', path + '/watch', undefined, 204, { bearer });
    const optIn = ({ accountId, bearer }: typeof watcher) =>
      w.checked(
        'PATCH',
        '/v1/accounts/' + accountId + '/preferences',
        {
          expectedVersion: 0,
          notifications: { answer_change: true, status_change: true, thread_watch: false },
        },
        200,
        { bearer },
      );
    const notices = async ({ accountId, bearer }: typeof watcher, kind: string) =>
      (await w.checked('GET', '/v1/accounts/' + accountId + '/notifications?kind=' + kind, undefined, 200, { bearer }))
        .items;
    await watch(watcher);
    await optIn(watcher);
    await optIn(author);

    const access = createContentWorkAccess(() => new Date(), w.db.pool);
    const effect = contentNoticeEffects(w.db.pool, access, w.routeKey).find(
      ({ name }) => name === 'content_discussion_change_notice',
    )!;
    async function latest(change: 'accepted-answer' | 'status') {
      const type = 'com.rezics.content.thread.' + change + '.changed.v1';
      const [row] = (
        await w.db.admin.query(
          'SELECT * FROM core.outbox WHERE type=$1 AND subject=$2 ORDER BY position DESC LIMIT 1',
          [type, thread.id],
        )
      ).rows;
      return {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type,
        time: new Date(row.recorded_at).toISOString(),
        datacontenttype: 'application/json',
        sequence: String(row.position).padStart(19, '0'),
        subject: row.subject,
        data: row.data,
      } as const;
    }
    const answer = { postId: post.id, revisionId: post.revisionId };
    const endpoint = path + '/accepted-answer';
    await w.checked('PUT', endpoint, { expectedSelectionId: null, answer }, 204);
    const selected = await latest('accepted-answer');
    await effect.run(selected);
    await effect.run(selected);
    // The author never watched. Watching later cannot duplicate this notice.
    for (const reader of [author, watcher])
      expect(await notices(reader, 'answer_change')).toMatchObject([
        { postId: post.id, actions: { open: { kind: 'thread_post', postId: post.id, revisionId: post.revisionId } } },
      ]);
    expect(await w.checked('GET', path + '/watch', undefined, 200, { bearer: author.bearer })).toMatchObject({
      watching: false,
    });
    await watch(author);
    await w.db.admin.query(
      `INSERT INTO access.resource_denial(route,resource_id,subject_id,action,reason,valid,transaction_id)
       VALUES ($1,$2,$3,'post:read','resource','(,)',$4)`,
      [routeOf(post.id), post.id, watcher.accountId, newId(routeOf(post.id)!)],
    );
    expect(await notices(watcher, 'answer_change')).toEqual([]);
    await w.checked('PUT', endpoint, { expectedSelectionId: selected.data.selectionId, answer: null }, 204);
    await effect.run(await latest('accepted-answer'));
    await effect.run(selected);
    expect(await notices(author, 'answer_change')).toMatchObject([
      { summary: 'cleared the accepted answer', postId: thread.firstPost.id },
    ]);
    await w.checked(
      'PUT',
      endpoint,
      { expectedSelectionId: (await latest('accepted-answer')).data.selectionId, answer },
      204,
    );
    await effect.run(await latest('accepted-answer'));
    expect(await notices(author, 'answer_change')).toMatchObject([{ postId: post.id }]);
    expect(await notices(watcher, 'answer_change')).toEqual([]);

    const designate = async (enabled: boolean, label = 'Fixed') => {
      const next = structuredClone(fields);
      if (!enabled) delete next[0].status;
      next[0].options[0].label = label;
      const saved = await w.checked('PUT', base + '/discussionFields', { policyRevision, fields: next }, 200);
      policyRevision = saved.revision;
    };
    const file = async (choices: string[], manager = w.owner) => {
      const { thread: current } = await w.checked('GET', directory + '?threadId=' + thread.id, undefined, 200);
      return w.checked(
        'PUT',
        directory + '/' + thread.id,
        {
          revision: current.revision,
          openingRevisionId: current.openingRevisionId,
          policyRevision,
          filingAs: 'manager',
          choices,
        },
        200,
        { bearer: manager.bearer },
      );
    };
    await file([fixed]);
    const changed = await latest('status');
    await file([fixed, area]);
    await file([fixed, area]);
    expect((await latest('status')).id).toBe(changed.id);
    await effect.run(changed);
    expect(await notices(watcher, 'status_change')).toMatchObject([
      { target: { status: 'Fixed' }, postId: thread.firstPost.id },
    ]);
    expect(await notices(author, 'status_change')).toEqual([]);
    await designate(true, 'Resolved');
    expect(await notices(watcher, 'status_change')).toMatchObject([{ target: { status: 'Resolved' } }]);

    // Another manager clears and restores the same choice while it is ordinary filing.
    // The original actor and event must never become current again.
    await w.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: author.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    });
    await w.checked('POST', '/v1/grants', {
      resource: { route: routeOf(realmId), id: realmId },
      subject: { kind: 'account', id: author.accountId },
      actions: ['realm:manage'],
      valid: '(,)',
    });
    await designate(false);
    expect(await notices(watcher, 'status_change')).toEqual([]);
    await file([area], author);
    await file([fixed, area], author);
    await designate(true);
    expect((await latest('status')).id).toBe(changed.id);
    expect(await notices(watcher, 'status_change')).toEqual([]);

    await file([area]);
    expect(await notices(watcher, 'status_change')).toEqual([]);
    const cleared = await latest('status');
    await effect.run(cleared);
    expect(await notices(watcher, 'status_change')).toMatchObject([{ summary: 'cleared the discussion status' }]);

    // Removing and restoring the designation alone also retires a clear.
    await designate(false);
    await designate(true);
    expect((await latest('status')).id).toBe(cleared.id);
    expect(await notices(watcher, 'status_change')).toEqual([]);

    // A delayed selection from a previous designation must never reach storage.
    await file([fixed]);
    const stale = await latest('status');
    await designate(false);
    await designate(true);
    await effect.run(stale);
    expect(
      (
        await w.db.admin.query(
          'SELECT notice_id FROM content.notice WHERE route=$1 AND recipient_id=$2 AND kind=$3 AND source_id=$4',
          [routeOf(watcher.accountId), watcher.accountId, 'status_change', stale.data.selectionId],
        )
      ).rows,
    ).toEqual([]);
    await file([area]);
    await effect.run(await latest('status'));
    expect(await notices(watcher, 'status_change')).toMatchObject([{ summary: 'cleared the discussion status' }]);

    // Lose the publication between Thread admission and the independent Realm lookup.
    // Exercise the real missing-row error without removing the Thread's own access evidence.
    const policy = classifications.classificationPolicy;
    const absent = newId(routeOf(realmId)!);
    const lookup = spyOn(classifications, 'classificationPolicy');
    try {
      const withdraw = () => lookup.mockImplementation((client, realm) => policy(client, { ...realm, id: absent }));
      withdraw();
      expect(await notices(watcher, 'status_change')).toEqual([]);
      lookup.mockImplementation(policy);
      await file([fixed]);
      const pending = await latest('status');
      lookup.mockRejectedValueOnce(new Error('Realm lookup interrupted'));
      await expect(effect.run(pending)).rejects.toThrow('Realm lookup interrupted');
      withdraw();
      await effect.run(pending);
      lookup.mockImplementation(policy);
      await effect.run(pending);
      expect(await notices(watcher, 'status_change')).toEqual([]);
    } finally {
      lookup.mockRestore();
    }
  } finally {
    await w.close();
  }
}, 120_000);
