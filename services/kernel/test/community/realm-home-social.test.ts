import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import membership from '../../src/community/own-realms-membership.sql';
import publicationWindow from '../../src/community/publication-page.sql';
import joinAdvice from '../../src/content/community-presentation-membership.sql';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import reference from '../../src/semantic/read-subject-reference.sql';
import summaries from '../../src/semantic/summaries-read.sql';
import { realmBoardWorld } from '../content/realm-board-create-support.ts';
import { observeSql } from '../content/support/sql-observer.ts';

test('a workshop retains discussions and exact viewer checks before and after enabling publication', async () => {
  const world = await realmBoardWorld();
  try {
    const { realm } = await world.checked('POST', '/v1/realms', { title: 'Writers', visibility: 'public' });
    const path = `/v1/realms/${realm.realmId}`;
    const get = (suffix: string, status = 200) => world.checked('GET', path + suffix, undefined, status);
    const subjectId = world.conceptId;
    const publication = `/publications/${subjectId}`;
    const { thread } = await world.checked('POST', '/v1/threads', {
      placeId: realm.realmId,
      title: 'Opening lines',
      body: fromPlainText('Which line would you keep?'),
      licence: 'MIT',
      visibility: 'published',
    });
    expect(thread.subjectIds).toEqual([]);
    const trace = observeSql(world.db.pool);
    try {
      // A catalogue outage must not interrupt this read. The authenticated
      // viewer still has to prove their exact membership and management state.
      trace.armFault({
        match: { statement: publicationWindow.sql },
        boundary: 'before',
        error: new Error('No catalogue'),
      });
      const home = await get('/home');
      expect(home.realm.contextId).toBeNull();
      expect(home.presentation.contextId).toBeNull();
      expect(home.presentation).not.toHaveProperty('join');
      expect(home.actions.manage.state).toBe('available');
      expect(home.discussions).toMatchObject({ state: 'current', threads: [{ thread: { id: thread.id } }] });
      expect(home.publications).toEqual({ items: [], next: null });
      expect(trace.records.filter(({ statement }) => statement === membership.sql)).toHaveLength(2);
      expect(trace.records.some(({ statement }) => statement === joinAdvice.sql)).toBe(false);
      expect(await get('/publications')).toEqual({ items: [], next: null });
      expect(await get('/publicationShelf')).toEqual({ items: [], next: null });
      await get('/publicationShelf?category=characters', 404);
      await get('/publications?cursor=foreign', 400);
      await get(publication, 404);
      await get(`${publication}/preparation`, 404);
      for (const sql of [publicationWindow.sql, reference.sql, summaries.sql])
        expect(trace.records.some(({ statement }) => statement === sql)).toBe(false);
    } finally {
      await trace.close();
    }
    const { community } = await get('/presentation');
    expect(community.contextId).toBeNull();
    expect(community.join.membership).toBe('nonmember');
    expect((await get('/settings')).snapshot.contextId).toBeNull();
    // Discussing a Subject does not adopt it into a catalogue.
    const { thread: related } = await world.checked('POST', '/v1/threads', {
      placeId: realm.realmId,
      subjectId,
      title: 'Reading together',
      body: fromPlainText('What does this term mean?'),
      licence: 'MIT',
      visibility: 'published',
    });
    expect(related.subjectIds).toEqual([subjectId]);
    expect((await get('/home')).publications).toEqual({ items: [], next: null });
    const publish = () => world.call('POST', `${path}/publications`, { subjectId });
    expect((await publish()).response.status).toBe(403);
    for (const verdict of ['reject', 'withdraw']) {
      await world.checked('POST', `${path}${publication}:${verdict}`, {}, 403, {
        headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
      });
    }
    const { realm: configured } = await world.checked('PATCH', path, { contextId: GLOBAL_CONTEXT }, 200, {
      headers: { 'if-match': JSON.stringify(realm.headRevisionId) },
    });
    expect(configured.contextId).toBe(GLOBAL_CONTEXT);
    const { preparation } = await get(`${publication}/preparation`);
    expect(preparation.current).toBeNull();
    expect(preparation.realm.contextId).toBe(GLOBAL_CONTEXT);
    const outsider = await world.person();
    await world.checked('POST', `${path}/publications`, { subjectId }, 403, { bearer: outsider.bearer });
    expect((await publish()).response.status).toBe(201);
    const current = await get('/home');
    expect(current.presentation.contextId).toBe(GLOBAL_CONTEXT);
    expect(current.discussions.state).toBe('current');
    expect(current.discussions.threads.map((item: { thread: { id: string } }) => item.thread.id)).toEqual(
      expect.arrayContaining([thread.id, related.id]),
    );
    expect(current.publications.items).toMatchObject([{ publication: { subjectId } }]);
  } finally {
    await world.close();
  }
}, 120_000);
