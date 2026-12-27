import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createRealmSubjectLifecycle } from '../../src/content/realm-subject-lifecycle.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { observeSql } from './support/sql-observer.ts';

test('a committed opening cannot disappear through an undelivered original or a stale recovery acknowledgement', async () => {
  const w = await realmBoardWorld();
  const { admin, pool } = w.db;
  try {
    const realmId = w.realm.realmId as string;
    const base = '/v1/realms/' + realmId;
    const directory = base + '/discussionClassifications';
    const shared = base + '/publicDiscussionClassifications';
    await w.checked('POST', '/v1/grants', {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: w.owner.accountId },
      actions: ['gate:realm_discussion_classification', 'gate:realm_thread_tags'],
      valid: '(,)',
    });
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    await w.checked(
      'PUT',
      base + '/discussionFields',
      {
        policyRevision: 0,
        fields: [
          {
            id: crypto.randomUUID(),
            name: 'Section',
            source: 'assignment',
            required: false,
            maximum: 1,
            options: [{ id: crypto.randomUUID(), label: 'Bugs', managerOnly: false }],
          },
        ],
      },
      200,
    );
    const get = (path: string) => w.checked('GET', path, undefined, 200);
    const bugs = (await get(directory + '?fieldsOnly=yes')).fields[0].options[0].id;
    const model = await w.subject('rezics:AIModel');
    const other = await w.subject('rezics:AIModel');
    const selected = '?filters=' + bugs + '&subjectId=' + model;
    const newest = directory + selected + '&sort=newest';
    const oldest = shared + selected + '&sort=oldest';
    const linked = base + '/discussionSubjects?subjectType=rezics%3AAIModel&subjectId=' + model;
    const after = (cursor: string) => '&cursor=' + encodeURIComponent(cursor);
    const ids = (page: Record<string, unknown>) => (page.discussions as { id: string }[]).map((item) => item.id);
    const publish = async (title: string, subjectIds: string[]) =>
      (
        await w.checked('POST', '/v1/threads', {
          title,
          subjectIds,
          placeId: realmId,
          visibility: 'published',
          body: fromPlainText(title),
          licence: 'MIT',
          classification: { policyRevision: 1, choices: [bugs] },
        })
      ).thread as { id: string; firstPost: { id: string; revisionId: string } };
    const lifecycle = createRealmSubjectLifecycle({ pool, readIdentityMappings: readTestRealmSubjectIdentityMappings });
    const first = await publish('Original report', [model]);
    for (let i = 0; i < 11; i++) await publish('Unrelated ' + i, []);
    const changing = await publish('Unclassified model', [other]);
    const revise = async (revision: string, subjects: string[]) => {
      await w.checked(
        'POST',
        '/v1/posts/' + changing.firstPost.id + '/revisions',
        {
          body: fromPlainText('Current original links'),
          licence: 'MIT',
          subjectIds: subjects,
        },
        200,
        { headers: { 'if-match': JSON.stringify(revision) } },
      );
      return (await get(directory + '?threadId=' + changing.id)).thread.openingRevisionId as string;
    };
    const sparse = await get(newest);
    expect(ids(sparse)).toEqual([]);
    expect(sparse.nextCursor).toBeString();
    expect(await lifecycle.repairPage()).toEqual({ examined: 8, failures: 0 });
    expect(await lifecycle.repairPage()).toEqual({ examined: 5, failures: 0 });
    // Model the completed route walk after native delivery. The fixture has
    // no relay, so the following writes have no open consumer receipts.
    await admin.query('UPDATE content.realm_subject_sweep_state SET complete=true,next_route=65536 WHERE singleton');
    expect(ids(await get(newest + after(sparse.nextCursor)))).toEqual([first.id]);
    expect((await get(linked)).coverage).toBe('current');
    // One rare linked key now wins over thirteen Bugs keys. Add a second
    // eligible opening after that seek, before the page can certify absence.
    pool.options.max = 3;
    const trace = observeSql(pool);
    const changeDuringRead = async () => {
      const rare = await get(newest);
      expect(ids(rare)).toEqual([first.id]);
      expect(rare.nextCursor).toBeNull();
      const page = trace.records.find((row) => row.statement.includes('FROM content.realm_subject_candidate entry'));
      if (!page) throw new Error('Missing ordered candidate window');
      const hold = trace.hold({ statement: page.statement }, 'after');
      const pending = w.call('GET', newest);
      let revision: string;
      try {
        await Promise.race([
          hold.entered,
          pending.then(() => {
            throw new Error('Expected a second ordered window');
          }),
        ]);
        revision = await revise(changing.firstPost.revisionId, [model]);
      } finally {
        hold.release();
      }
      expect((await pending).value.code).toBe('dependency_unavailable');
      return revision;
    };
    const added = await changeDuringRead().finally(() => trace.close());
    expect((await get(linked)).coverage).toBe('incomplete');
    expect((await w.call('GET', newest + after(sparse.nextCursor))).value.code).toBe('invalid_cursor');
    const lagged = await get(newest);
    expect(ids(lagged)).toEqual([changing.id]);
    expect(lagged.nextCursor).toBeString();
    expect(ids(await get(shared + selected))).toEqual([changing.id]);

    // Revise again after the worker reads the source but before its former
    // ticket could be acknowledged. No second owner is held during mapping.
    let revised: string | undefined;
    const racing = createRealmSubjectLifecycle({
      pool,
      readIdentityMappings: async (db, originals) => {
        if (!revised) revised = await revise(added, [other]);
        return readTestRealmSubjectIdentityMappings(db, originals);
      },
    });
    await racing.repairPage();
    expect(revised).toBeString();
    expect((await get(linked)).coverage).toBe('incomplete');
    expect(await lifecycle.repairPage()).toEqual({ examined: 1, failures: 0 });
    expect((await get(linked)).coverage).toBe('current');
    expect(ids(await get(newest))).toEqual([first.id]);
    expect((await w.call('GET', newest + after(lagged.nextCursor))).value.code).toBe('invalid_cursor');
    expect((await w.call('GET', newest + after(sparse.nextCursor))).value.code).toBe('invalid_cursor');

    const members = [first.id];
    for (let i = 0; i < 12; i++) members.push((await publish('Linked report ' + i, [model])).id);
    await lifecycle.repairPage();
    await lifecycle.repairPage();
    const descending = await get(newest);
    const ascending = await get(oldest);
    expect(ids(descending)).toEqual(members.slice(1).reverse());
    expect(ids(ascending)).toEqual(members.slice(0, 12));
    const extra = await publish('Above the captured ceiling', [model]);
    // A pending append can temporarily force the managed driver. Its
    // captured range still ends before the new opening in both directions.
    expect(ids(await get(oldest + after(ascending.nextCursor)))).toEqual([members[12]!]);
    const rejected = await get(newest + after(descending.nextCursor));
    expect(ids(rejected)).toEqual([]);
    expect(rejected.nextCursor).toBeString();
    expect(await lifecycle.repairPage()).toEqual({ examined: 1, failures: 0 });
    expect(ids(await get(newest + after(rejected.nextCursor)))).toEqual([first.id]);
    expect(ids(await get(newest))[0]).toBe(extra.id);
    await revise(revised!, [other, model]);
    expect((await w.call('GET', oldest + after(ascending.nextCursor))).value.code).toBe('invalid_cursor');
    await lifecycle.repairPage();
    expect((await w.call('GET', newest + after(descending.nextCursor))).value.code).toBe('invalid_cursor');
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:close', undefined, 200);
  } finally {
    await w.close();
  }
}, 120_000);
