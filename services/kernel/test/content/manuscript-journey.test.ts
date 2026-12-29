import { expect, test } from 'bun:test';
import type { HostedDocumentTarget } from '../../src/content/hosted-chapters-model.ts';
import type { ManuscriptPage } from '../../src/content/manuscript-model.ts';
import { routeOf } from '../../src/route/route.ts';
import { documentEvidence, guest, manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';
import { observeSql } from './support/sql-observer.ts';

test('A novelist saves, pins and replaces a chapter without forum policies, Posts or reactions', async () => {
  await withManuscriptJourney(
    async (f) => {
      // Only this test's disposable clone loses the forum policy and both reaction read paths.
      const { pool } = f.system.database;
      await pool.query(`
        ALTER TABLE content.publication_policy RENAME TO unavailable_policy;
        ALTER TABLE content.reaction RENAME TO unavailable_reaction;
        ALTER TABLE content.reaction_total RENAME TO unavailable_total;
      `);
      const observer = observeSql(pool);
      try {
        const book = await f.createBook();
        const { path, structure, opening } = book;
        const a = manuscript('The ferry arrived at dawn.');
        const b = manuscript('The ferry arrived just before sunrise.');
        const c = manuscript('The last ferry arrived at dusk.');
        const targetA = await book.chapter(a);
        const draft = book.documentPath(targetA.documentId);
        const occurrenceId = f.id();
        expect(await f.get(`${path}/children?kind=structure`)).toMatchObject({
          revisionId: structure.revisionId,
          items: [],
        });
        const appended = await book.append(structure.revisionId, occurrenceId, targetA);

        // Save B with the actual validator returned for A. Retrying the lost response must not create another revision.
        const ifMatch = await book.head(targetA, a);
        const key = crypto.randomUUID();
        const save = () => f.request<HostedDocumentTarget>('PUT', draft, b, { ifMatch, key });
        await f.request('PUT', draft, b, { status: 400 });
        const { value: targetB } = await save();
        f.checkReceipt(targetB, b, book.catalogueId, targetA.documentId);
        expect(targetB.revisionId).not.toBe(targetA.revisionId);
        expect((await save()).value).toEqual(targetB);
        await f.request('PUT', draft, c, { ifMatch, key, status: 422 });
        await f.request('PUT', draft, c, { ifMatch, status: 412 });

        // The previous outline predates the chapter. A missing occurrence on the live outline is a different error.
        await book.pin(structure.revisionId, occurrenceId, targetB, { status: 412 });
        await book.pin(appended.revisionId, f.id(), targetB, { status: 400 });
        const nextValidator = await book.head(targetB, b);
        const drafts = await f.get<ManuscriptPage>(`${book.privatePath}/documents`);
        expect(drafts.items).toEqual([expect.objectContaining({ ...targetB, title: b.title })]);
        const history = await f.get<ManuscriptPage>(`${draft}/revisions`);
        expect(history.items.map((item) => item.revisionId)).toEqual([targetB.revisionId, targetA.revisionId]);
        expect(history.nextCursor).toBeNull();
        expect(await f.get(`${draft}?revisionId=${targetA.revisionId}`)).toMatchObject({
          ...targetA,
          ...a,
          headRevisionId: targetB.revisionId,
        });
        const point = book.occurrence(occurrenceId);
        const current = await f.get(`${point}?kind=structure`);
        expect(current).toMatchObject({ revisionId: appended.revisionId, occurrence: { target: targetA } });
        expect(current.document).toEqual(documentEvidence(a, f.authorId));
        const pinned = await book.pin(appended.revisionId, occurrenceId, targetB);

        // Making the opening public still leaves B private until the first prepared release is activated.
        await f.get(`${point}?kind=structure`, { ...guest, status: 404 });
        await f.get(path, { ...guest, status: 404 });
        const published = await book.visibility(opening, 'published');
        await f.request(
          'PUT',
          `${book.privatePath}/visibility`,
          { visibility: 'draft' },
          {
            ifMatch: JSON.stringify(opening.revisionId),
            status: 412,
          },
        );
        await f.get(point, { ...guest, status: 404 });
        const stage = await book.prepare(pinned.revisionId);
        const first = await book.activate(stage);
        await book.read(occurrenceId, targetB, b, first);
        await f.get(draft, { ...guest, status: 401 });
        await f.get(`${draft}?revisionId=${targetB.revisionId}`, { as: f.system.actors.other, status: 404 });

        // Neither a subsequent save nor an explicit draft pin replaces a released chapter.
        const { value: targetC } = await f.request<HostedDocumentTarget>('PUT', draft, c, { ifMatch: nextValidator });
        f.checkReceipt(targetC, c, book.catalogueId, targetA.documentId);
        await book.head(targetC, c);
        await book.read(occurrenceId, targetB, b);
        const repinned = await book.pin(pinned.revisionId, occurrenceId, targetC);
        await book.read(occurrenceId, targetB, b);
        // Even someone who knows C's complete identity cannot fetch it through B's membership.
        const body = (target: HostedDocumentTarget) =>
          `${point}/body?kind=publication&revisionId=${first}&targetDocumentId=${target.documentId}` +
          `&targetRevisionId=${target.revisionId}&targetSha256=${target.sha256}`;
        expect((await f.get(body(targetB), guest)).document).toEqual({
          ...documentEvidence(b, f.authorId),
          byline: { label: '@author' },
          subjectIds: b.subjectIds,
        });
        const withheld = await f.get(body(targetC), guest);
        expect(withheld.occurrence).toEqual({
          occurrenceId,
          kind: 'chapter',
          availability: 'unavailable',
          parentId: null,
          position: 0,
        });
        expect(withheld.document).toBeNull();

        const replacement = {
          expectedRevisionId: repinned.revisionId,
          expectedPublicationId: first,
          occurrenceId,
          target: targetC,
        };
        const replace = `${path}:replacePublishedChapter`;
        const second = await f.post(replace, replacement);
        expect(second.revisionId).not.toBe(first);
        await f.post(replace, replacement, { status: 412 });
        expect(await f.get(path, guest)).toMatchObject({ revisionId: second.revisionId });
        await book.read(occurrenceId, targetC, c);
        await book.read(occurrenceId, targetB, b, first);

        // Withdrawing the opening closes both exact addresses. The author still has the current private head.
        await book.visibility(published, 'draft');
        for (const publicationId of [first, second.revisionId]) {
          await f.get(book.occurrence(occurrenceId, publicationId), { ...guest, status: 404 });
        }
        await book.head(targetC, c);

        // Even a swallowed dependency failure would leave a query in this observation.
        expect(observer.records.some(({ statement }) => /content\.manuscript\b/i.test(statement))).toBe(true);
        expect(
          observer.records.some(({ statement }) =>
            /content\.(?:publication_policy|publication_slow_|reaction)/i.test(statement),
          ),
        ).toBe(false);
      } finally {
        await observer.close();
      }
      const { rows } = await pool.query(`
        SELECT EXISTS(SELECT FROM content.thread) AS threads, EXISTS(SELECT FROM content.post) AS posts
      `);
      expect(rows).toEqual([{ threads: false, posts: false }]);
    },
    { manuscriptScopesOnly: true },
  );
}, 240_000);

test('A document is private to its writer and can be pinned only in its own Book', async () => {
  await withManuscriptJourney(async (f) => {
    const book = await f.createBook();
    const otherBook = await f.createBook(manuscript('Another opening.', 'On the far bank'));
    const draft = manuscript('Unplaced chapter from the first Book.');
    const source = await book.chapter(draft);
    const url = book.documentPath(source.documentId);
    const { other, moderator } = f.system.actors;
    const outsider = [other, moderator].find(({ actor }) => routeOf(actor.accountId) !== routeOf(f.authorId));
    if (!outsider) throw new Error('Expected an account outside the writer route');
    const stranger = { as: outsider, status: 404 };
    const ifMatch = await book.head(source, draft);
    for (const path of [url, `${url}/revisions`, `${book.privatePath}/documents`, `${book.path}?kind=structure`]) {
      await f.get(path, stranger);
    }
    await f.request('PUT', url, manuscript('Unauthorized edit.'), { ...stranger, ifMatch });
    await book.head(source, draft);

    // Both Books live on the same author's route. Substituting the enclosing Book must fail even with exact bytes.
    await f.get(otherBook.documentPath(source.documentId), { status: 404 });
    const occurrenceId = f.id();
    const append = (target: HostedDocumentTarget, status: number) =>
      otherBook.append(otherBook.structure.revisionId, occurrenceId, target, { status });
    await append(source, 400);
    await append({ ...source, catalogueId: otherBook.catalogueId }, 404);
    await append(otherBook.opening, 400);
    const own = await otherBook.chapter(draft);
    await append({ ...own, sha256: '0'.repeat(64) }, 404);
    expect(await f.get(`${otherBook.path}/children?kind=structure`)).toMatchObject({
      revisionId: otherBook.structure.revisionId,
      items: [],
    });
    const inserted = await append(own, 200);
    const different = await otherBook.chapter(manuscript('A different private document.'));
    await otherBook.pin(inserted.revisionId, occurrenceId, different, { status: 400 });
    const original = await f.get(`${otherBook.occurrence(occurrenceId)}?kind=structure`);
    expect(original).toMatchObject({ revisionId: inserted.revisionId, occurrence: { target: own } });
  });
}, 180_000);
