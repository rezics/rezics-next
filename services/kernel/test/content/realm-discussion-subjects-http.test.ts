import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createRealmSubjectLifecycle } from '../../src/content/realm-subject-lifecycle.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';

test('Linked discussion Subjects require their exact gate and count only current published openings in that Realm', async () => {
  const world = await realmBoardWorld();
  try {
    const path = '/v1/realms/' + world.realm.realmId + '/discussionSubjects';
    const filter = (subjectId: string, subjectType = 'skos:Concept') =>
      path + '?' + new URLSearchParams({ subjectId, subjectType });
    const typed = (subjectType: string) => path + '?' + new URLSearchParams({ subjectType });
    const grant = {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: world.owner.accountId },
      actions: ['gate:realm_discussion_classification'],
      valid: '(,)',
    };
    expect((await world.call('GET', path)).value.code).toBe('platform_closed');
    await world.checked('POST', '/v1/grants', grant);
    const model = await world.subject('rezics:AIModel');
    const author = await world.subject('schema:Person');
    const book = await world.subject('schema:Book');
    const concept = await world.subject('skos:Concept', world.schemeId);
    const privateConcept = await world.subject('skos:Concept', world.schemeId);
    const otherConcept = await world.subject('skos:Concept', world.schemeId);
    const lifecycle = createRealmSubjectLifecycle({
      pool: world.db.pool,
      readIdentityMappings: readTestRealmSubjectIdentityMappings,
    });
    const project = async (itemId: string, type: 'thread' | 'post' | 'revision') => {
      const result = await world.db.admin.query<{
        id: string;
        partition_no: number;
        epoch: number;
        type: string;
        subject: string;
        position: string;
        data: unknown;
        recorded_at: Date;
      }>(
        `SELECT id, partition_no, epoch, type, subject, position::text AS position, data, recorded_at
         FROM core.outbox WHERE subject=$1 AND type=$2`,
        [itemId, `com.rezics.content.${type}.created.v1`],
      );
      const row = result.rows[0];
      if (!row) throw new Error('Missing native Content event');
      const event: CloudEvent = {
        specversion: '1.0',
        id: row.id,
        source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
        type: row.type,
        subject: row.subject,
        time: new Date(row.recorded_at).toISOString(),
        datacontenttype: 'application/json',
        sequence: row.position.padStart(19, '0'),
        data: row.data,
      };
      await lifecycle.effect.run(event);
    };
    const publish = async (
      title: string,
      subjectIds: string[],
      visibility: 'published' | 'protected',
      subjectId?: string,
    ) => {
      const { thread } = await world.checked('POST', '/v1/threads', {
        title,
        placeId: world.realm.realmId,
        visibility,
        subjectIds,
        ...(subjectId ? { subjectId } : {}),
        body: fromPlainText(title),
        licence: 'MIT',
      });
      await project(thread.firstPost.id, 'thread');
      return thread as { id: string; firstPost: { id: string; revisionId: string } };
    };
    const first = await publish('First linked discussion', [concept], 'published');
    const second = await publish('Second linked discussion', [concept], 'published');
    await publish('Different concept discussion', [otherConcept], 'published');
    const mixed = await publish('Reading a translation', [model, book, author], 'published');
    await publish('Protected discussion', [concept, privateConcept], 'protected');

    const root = await world.checked('GET', path, undefined, 200);
    expect(root.types.sort()).toEqual(['rezics:AIModel', 'schema:Book', 'schema:Person', 'skos:Concept']);
    expect(root.coverage).toBe('incomplete');
    for (const [id, type] of [
      [model, 'rezics:AIModel'],
      [book, 'schema:Book'],
      [author, 'schema:Person'],
    ] as const) {
      const details = await world.checked('GET', filter(id, type), undefined, 200);
      expect(details.subjects).toEqual([{ id, type, name: 'Fixed native board reference', minimumTopicCount: 1 }]);
      expect(details.selection).toMatchObject({ id, type });
      expect(details.discussions.map((row: { id: string }) => row.id)).toEqual([mixed.id]);
    }
    expect((await world.checked('GET', filter(model), undefined, 200)).selection).toBeNull();
    const directory = await world.checked('GET', typed('skos:Concept'), undefined, 200);
    expect(
      directory.subjects
        .map(({ id, minimumTopicCount }: { id: string; minimumTopicCount: number }) => [id, minimumTopicCount])
        .sort(),
    ).toEqual(
      [
        [concept, 2],
        [otherConcept, 1],
      ].sort(),
    );
    expect(directory.selection).toBeNull();
    const filtered = await world.call('GET', filter(concept));
    expect(filtered.response.status).toBe(200);
    expect(filtered.response.headers.get('cache-control')).toBe('private, no-store');
    const ids = (rows: { id: string }[]) => rows.map(({ id }) => id).sort();
    expect(ids(filtered.value.discussions)).toEqual([first.id, second.id].sort());
    expect((await world.checked('GET', filter(privateConcept), undefined, 200)).selection).toBeNull();
    const reader = await world.person();
    const readerCredentials = { bearer: reader.bearer };
    expect((await world.call('GET', path, undefined, readerCredentials)).value.code).toBe('platform_closed');

    const { realm } = await world.checked('POST', '/v1/realms', {
      title: 'Other scope',
      summary: 'Other scope',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT,
    });
    const other = await world.checked(
      'GET',
      '/v1/realms/' + realm.realmId + '/discussionSubjects?subjectType=skos%3AConcept&subjectId=' + concept,
      undefined,
      200,
    );
    expect(other).toMatchObject({ realmId: realm.realmId, subjects: [], coverage: 'incomplete', selection: null });

    // Retain obsolete projection rows to exercise the exact current opening guard.
    await world.checked('DELETE', '/v1/posts/' + first.firstPost.id, undefined, 204);
    const afterDeletion = await world.checked('GET', filter(concept), undefined, 200);
    expect(ids(afterDeletion.discussions)).toEqual([second.id]);
    expect(afterDeletion.subjects.find((entry: { id: string }) => entry.id === concept).minimumTopicCount).toBe(1);

    await world.checked(
      'POST',
      '/v1/posts/' + second.firstPost.id + '/revisions',
      { body: fromPlainText('Remove the topic reference'), licence: 'MIT', subjectIds: [] },
      200,
      { headers: { 'if-match': JSON.stringify(second.firstPost.revisionId) } },
    );
    const afterWithdrawal = await world.checked('GET', filter(concept), undefined, 200);
    expect(afterWithdrawal.selection).toBeNull();
    expect(ids(afterWithdrawal.subjects)).toEqual([otherConcept]);
    const restrictedConcept = await world.subject('skos:Concept', world.schemeId);
    const restricted = await publish('Restricted linked discussion', [restrictedConcept], 'published');
    const post = restricted.firstPost;
    const postResource = { id: post.id, route: routeOf(post.id)! };
    const readerSubject = { kind: 'account', id: reader.accountId };
    await world.checked('POST', '/v1/grants', { ...grant, subject: readerSubject });
    await world.checked('POST', '/v1/grants', {
      ...grant,
      resource: postResource,
      subject: readerSubject,
      actions: ['post:read'],
    });
    await world.checked('POST', '/v1/grants', {
      ...grant,
      resource: postResource,
      actions: ['moderation:takedown'],
    });
    const beforeRestriction = await world.checked('GET', filter(restrictedConcept), undefined, 200, readerCredentials);
    expect(ids(beforeRestriction.discussions)).toEqual([restricted.id]);
    expect(
      beforeRestriction.subjects.find((entry: { id: string }) => entry.id === restrictedConcept).minimumTopicCount,
    ).toBe(1);
    await world.checked(
      'POST',
      '/v1/posts/' + post.id + ':restrictRevision',
      { revisionId: post.revisionId, mode: 'public', reason: 'Restrict the public opening' },
      200,
    );
    const exactPost = await world.checked('GET', '/v1/posts/' + post.id, undefined, 200, readerCredentials);
    expect(exactPost.post.revisionId).toBe(post.revisionId);
    const afterRestriction = await world.checked('GET', filter(restrictedConcept), undefined, 200, readerCredentials);
    expect(afterRestriction.selection).toBeNull();
    expect(ids(afterRestriction.subjects)).toEqual([otherConcept]);

    // The primary Book stays. An optional model, its namesake in a reply and replayed older work
    // can each be distinguished by exact Subject, opening and revision.
    const linked = await world.subject('rezics:AIModel');
    const replyModel = await world.subject('rezics:AIModel');
    const comparison = await publish('Compare translations', [author, linked], 'published', book);
    const { post: reply } = await world.checked('POST', '/v1/threads/' + comparison.id + '/posts', {
      body: fromPlainText('A different model'),
      licence: 'MIT',
      subjectIds: [replyModel],
    });
    await project(reply.id, 'post');
    const byModel = async (id: string) => world.checked('GET', filter(id, 'rezics:AIModel'), undefined, 200);
    expect(ids((await byModel(linked)).discussions)).toEqual([comparison.id]);
    expect((await byModel(replyModel)).selection).toBeNull();
    await world.checked(
      'POST',
      '/v1/posts/' + comparison.firstPost.id + '/revisions',
      { body: fromPlainText('Keep the book and translator'), licence: 'MIT', subjectIds: [author] },
      200,
      { headers: { 'if-match': JSON.stringify(comparison.firstPost.revisionId) } },
    );
    await project(comparison.firstPost.id, 'revision');
    await project(comparison.firstPost.id, 'thread');
    expect((await byModel(linked)).selection).toBeNull();
    const retainedBook = await world.checked('GET', filter(book, 'schema:Book'), undefined, 200);
    expect(ids(retainedBook.discussions)).toEqual(ids([mixed, comparison]));

    // Keep deleted candidates in the projection. Two holes among nine values cannot hide the last value.
    const books = [book];
    for (let i = 1; i < 9; i++) books.push(await world.subject('schema:Book'));
    books.sort();
    const holes = books.filter((id) => id !== book).slice(1, 3);
    for (const id of books) {
      if (id === book) continue;
      const item = await publish('Book discussion', [id], 'published');
      if (holes.includes(id)) await world.checked('DELETE', '/v1/posts/' + item.firstPost.id, undefined, 204);
    }
    const list = typed('schema:Book');
    const early = await world.checked('GET', list, undefined, 200);
    expect(early.nextDirectoryCursor).toBeString();
    const suffix = '&directoryCursor=' + early.nextDirectoryCursor;
    const late = await world.checked('GET', list + suffix, undefined, 200);
    expect(ids([...early.subjects, ...late.subjects])).toEqual(books.filter((id) => !holes.includes(id)));
    expect(late.nextDirectoryCursor).toBeNull();
    expect((await world.call('GET', typed('schema:Person') + suffix)).value.code).toBe('invalid_cursor');
    expect((await world.call('GET', list + suffix, undefined, readerCredentials)).value.code).toBe('invalid_cursor');

    // The thirteenth raw opening is stale. The fourteenth still belongs to this exact Subject.
    const openings = [mixed];
    for (let i = 1; i < 14; i++) openings.push(await publish(`Model discussion ${i}`, [model], 'published'));
    openings.sort((a, b) => a.id.localeCompare(b.id));
    const retired = openings.splice(12, 1)[0]!;
    await world.checked('DELETE', '/v1/posts/' + retired.firstPost.id, undefined, 204);
    const modelPath = filter(model, 'rezics:AIModel');
    const firstWindow = await world.checked('GET', modelPath, undefined, 200);
    const next = '&threadCursor=' + firstWindow.nextThreadCursor;
    const secondWindow = await world.checked('GET', modelPath + next, undefined, 200);
    expect(ids([...firstWindow.discussions, ...secondWindow.discussions])).toEqual(ids(openings));
    expect(secondWindow.nextThreadCursor).toBeNull();

    // The same reader cannot transfer either sealed frontier between public and grant-only streams.
    const openPath = path.replace('/discussionSubjects', '/publicDiscussionSubjects');
    const browse = (url: string) => url.replace(path, openPath);
    expect((await world.call('GET', openPath)).value.code).toBe('platform_closed');
    await world.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    expect((await world.call('GET', browse(list + suffix))).value.code).toBe('invalid_cursor');
    expect((await world.call('GET', browse(modelPath + next))).value.code).toBe('invalid_cursor');
    const publicWindow = await world.checked('GET', browse(modelPath), undefined, 200);
    expect(ids(publicWindow.discussions)).toEqual(ids(firstWindow.discussions));
    expect(publicWindow.discussions[0]).not.toHaveProperty('boardId');
    const continuation = '&threadCursor=' + publicWindow.nextThreadCursor;
    expect((await world.call('GET', modelPath + continuation)).value.code).toBe('invalid_cursor');
    const guest = await world.kernel.handle(new Request('http://kernel.test' + browse(modelPath + continuation)));
    expect(guest.status).toBe(400);
    expect(await guest.json()).toMatchObject({ code: 'invalid_cursor' });
    const continued = await world.checked('GET', browse(modelPath + continuation), undefined, 200);
    expect(ids(continued.discussions)).toEqual(ids(secondWindow.discussions));
    const shared = await world.kernel.handle(new Request('http://kernel.test' + browse(modelPath)));
    expect(shared.status).toBe(200);
    expect(await shared.json()).toMatchObject({
      selection: { id: model, type: 'rezics:AIModel' },
      discussions: publicWindow.discussions,
    });
    await world.checked('POST', '/v1/platform/exposure/realm_discussion_directory:close', undefined, 200);

    // The first witness for this type and value is opening eight, behind seven stale links.
    const release = await world.subject('rezics:AIModelRelease');
    const releasePath = typed('rezics:AIModelRelease');
    const exact = filter(release, 'rezics:AIModelRelease');
    const sparse = [];
    for (let i = 0; i < 14; i++) sparse.push(await publish(`Release discussion ${i}`, [release], 'published'));
    sparse.sort((a, b) => a.id.localeCompare(b.id));
    for (const item of sparse.slice(0, 7))
      await world.checked('DELETE', '/v1/posts/' + item.firstPost.id, undefined, 204);
    for (const url of [path, releasePath]) {
      const start = await world.checked('GET', url, undefined, 200);
      expect(start.types).not.toContain('rezics:AIModelRelease');
      expect(JSON.stringify(start)).not.toContain(release);
      expect(start.nextDirectoryCursor).toBeString();
      const resumed = await world.checked(
        'GET',
        url + (url === path ? '?' : '&') + 'directoryCursor=' + start.nextDirectoryCursor,
        undefined,
        200,
      );
      if (url === path) expect(resumed.types).toContain('rezics:AIModelRelease');
      else expect(resumed.subjects).toMatchObject([{ id: release, minimumTopicCount: 1 }]);
    }
    expect(ids((await world.checked('GET', exact, undefined, 200)).discussions)).toEqual(ids(sparse.slice(7, 12)));
    // No name or minimum count can come from a hidden prefix, even for a directly supplied ID.
    for (const item of sparse.slice(7, 12))
      await world.checked('DELETE', '/v1/posts/' + item.firstPost.id, undefined, 204);
    const unseen = await world.checked('GET', exact, undefined, 200);
    expect(unseen).toMatchObject({ selection: null, subjects: [], discussions: [] });
    expect(JSON.stringify(unseen)).not.toContain(release);
    expect(unseen.nextThreadCursor).toBeString();
    const more = '&threadCursor=' + unseen.nextThreadCursor;
    const found = await world.checked('GET', exact + more, undefined, 200);
    expect(ids(found.discussions)).toEqual(ids(sparse.slice(12)));
    expect((await world.call('GET', modelPath + more)).value.code).toBe('invalid_cursor');
    await publish('Updated population', [release], 'published');
    expect((await world.call('GET', exact + more)).value.code).toBe('invalid_cursor');

    await world.checked('POST', '/v1/grants:revoke', { ...grant, subject: readerSubject }, 200);
    expect((await world.call('GET', filter(concept), undefined, readerCredentials)).value.code).toBe('platform_closed');
    await world.checked('POST', '/v1/grants', { ...grant, subject: readerSubject });

    // The exact linked selection remains available to the owner when the Realm becomes protected.
    const realmId = world.realm.realmId;
    await world.checked('PATCH', '/v1/realms/' + realmId, { visibility: 'protected' }, 200, {
      headers: { 'if-match': JSON.stringify(world.realm.headRevisionId) },
    });
    const protectedPage = await world.checked('GET', modelPath, undefined, 200);
    expect(protectedPage.selection).toMatchObject({ id: model });
    expect(ids(protectedPage.discussions)).toEqual(ids(firstWindow.discussions));
    await world.checked('GET', modelPath, undefined, 404, readerCredentials);
  } finally {
    await world.close();
  }
}, 120_000);
