import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { InvalidHostedCursorError, InvalidHostedStructureError } from '../../src/content/hosted-chapters-model.ts';
import {
  listHostedChapterReleases,
  readHostedBookSerialStarts,
  type HostedChapterReleaseQuery,
  type HostedChapterStream,
} from '../../src/content/hosted-chapter-releases.ts';
import readChain from '../../src/content/read-chain.sql';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof hostedChaptersFixture>>;
beforeAll(async () => {
  f = await hostedChaptersFixture();
});
afterAll(async () => {
  await f?.close();
});

async function page(works: readonly HostedChapterStream[], options: Partial<HostedChapterReleaseQuery> = {}) {
  return (
    await listHostedChapterReleases(
      f.readDependencies(),
      {
        source: 'books',
        works,
        order: 'latestChapters',
        ...options,
      },
      { actor: { kind: 'anonymous' }, deadline: Date.now() + 60_000 },
    )
  ).value;
}

async function start(work: HostedChapterStream) {
  const results = await readHostedBookSerialStarts(f.readDependencies(), [work], {
    actor: { kind: 'anonymous' },
    deadline: Date.now() + 60_000,
  });
  return results.get(work.workId);
}

async function book(title: string, existing?: string, firstRole?: 'main' | 'bonus') {
  const workId: string =
    existing ??
    (
      await f.native.command('/v1/subjects', {
        type: 'schema:Book',
        labels: { en: title },
      })
    ).subject.id;
  const book = await f.native.thread();
  const catalogueId = book.firstPost.id;
  const linked = await f.native.revise(book.firstPost, { subjectIds: [workId] });
  expect(linked.status, JSON.stringify(linked.value)).toBe(200);
  await f.projectSubjectThread(book.id);
  const path = '/v1/hostedCatalogues/' + catalogueId;
  const work = { workId, editionId: null, language: null, catalogueId };
  const nextId = () => f.newOccurrenceIdFor(catalogueId);
  const first = {
    occurrenceId: nextId(),
    parentId: null,
    kind: 'chapter' as const,
    title: 'One',
    ...(firstRole ? { chapterRole: firstRole } : {}),
    position: 0,
    target: f.target(await f.native.thread()),
  };
  const secondSource = await f.native.thread();
  const second = {
    ...first,
    chapterRole: 'main' as const,
    occurrenceId: nextId(),
    title: 'Two',
    position: 1,
    target: f.target(secondSource),
  };
  const part = { occurrenceId: nextId(), parentId: null, kind: 'part' as const, title: 'Part', position: 2 };
  const created = await f.native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: book.id,
    placements: [first, second, part],
  });
  let head: string = created.revisionId;
  let publication: string | null = null;
  async function publish(occurrenceIds: string[]) {
    const result = await f.native.command(
      path + ':publish',
      {
        expectedRevisionId: head,
        expectedPublicationId: publication,
        occurrenceIds,
      },
      200,
    );
    publication = result.revisionId as string;
    return publication;
  }
  return {
    first,
    second,
    part,
    work,
    path,
    publish,
    nextId,
    head,
    async appendSecond() {
      const result = await f.native.command(
        path + ':publishChapter',
        {
          expectedRevisionId: head,
          expectedPublicationId: publication,
          occurrenceId: second.occurrenceId,
          target: second.target,
          parentId: null,
          beforeOccurrenceId: null,
          selectedAncestors: [],
        },
        200,
      );
      publication = result.revisionId as string;
      return publication;
    },
    async correctAndMove() {
      const revised = await f.native.revise(secondSource.firstPost, { body: fromPlainText('Corrected source') });
      expect(revised.status).toBe(200);
      const target = { ...second.target, revisionId: revised.value.post.revisionId, sha256: revised.value.post.sha256 };
      const result = await f.native.command(
        path + ':revise',
        {
          expectedRevisionId: head,
          placements: [{ ...second, title: 'Corrected', target, position: 0 }, { ...first, position: 1 }, part],
        },
        200,
      );
      head = result.revisionId;
      return target;
    },
  };
}

test('a sparse chapter lookup pins one of two citations to the same published Post', async () => {
  const { native } = f;
  const opening = await native.thread();
  const catalogueId = opening.firstPost.id;
  const target = f.target(await native.thread());
  const occurrences = [0, 1, 2].map(() => f.newOccurrenceIdFor(catalogueId));
  const structure = await native.command('/v1/hostedCatalogues', {
    postId: catalogueId,
    threadId: opening.id,
    placements: occurrences.map((occurrenceId, position) => ({
      occurrenceId,
      parentId: null,
      position,
      kind: 'chapter',
      title: 'Reprint',
      target,
    })),
  });
  const publish = (expectedPublicationId: string | null, occurrenceIds: string[]) =>
    native.command(
      '/v1/hostedCatalogues/' + catalogueId + ':publish',
      { expectedRevisionId: structure.revisionId, expectedPublicationId, occurrenceIds },
      200,
    );
  const release = await publish(null, occurrences);
  const statement = (id: string, content: string) => ({ property: { id }, value: { type: 'value', content } });
  const href = (occurrence: string, locale: string) =>
    '/' +
    locale +
    '/books/' +
    catalogueId +
    '/read?' +
    new URLSearchParams({
      view: 'chapter',
      release: release.revisionId,
      occurrence,
      bodyPost: target.postId,
      bodyRevision: target.revisionId,
      bodySha256: target.sha256,
    });
  const cited = href(occurrences[1]!, 'fr');
  const reading = 'rezics:hostedChapter';
  const placement = 'rezics:chapter';
  const chapterIds: string[] = [];
  // Four full native windows precede the only linked placement.
  for (let position = 1; position <= 49; position++) {
    const { subject } = await native.command('/v1/subjects', {
      type: 'schema:Chapter',
      labels: { en: 'Chapter ' + position },
      ...(position === 49 && {
        statements: { [reading]: [statement(reading, href(occurrences[0]!, 'en')), statement(reading, cited)] },
      }),
    });
    chapterIds.push(subject.id);
  }
  const { subject: holder } = await native.command('/v1/subjects', {
    type: 'schema:Book',
    labels: { en: 'Collected letters' },
    statements: {
      [placement]: chapterIds.map((id, i) => ({
        ...statement(placement, id),
        qualifiers: [statement('schema:position', i === 48 ? '100' : String(i + 1))],
      })),
    },
  });
  const linked = await native.revise(opening.firstPost, { subjectIds: [holder.id] });
  expect(linked.status).toBe(200);
  await f.projectSubjectThread(opening.id);
  const links = linkProjection(native.pool);
  for (const home of new Set([holder.id, ...chapterIds].map((id) => partitionOf(routeOf(id)!)))) {
    for (let i = 0; i < 200; i++) {
      const batch = await links.run(home);
      if (batch.status === 'read' && !batch.envelopes) break;
      if (i === 199 || batch.status === 'stopped') throw new Error('Chapter links did not catch up');
    }
  }
  const exact = (occurrenceId: string) => ({
    occurrenceId,
    targetPostId: target.postId,
    targetRevisionId: target.revisionId,
    targetSha256: target.sha256,
  });
  const search = (occurrenceId: string, cursor?: string, anonymous = true) =>
    native.call(
      'POST',
      '/v1/subjects/' + holder.id + '/chapters:search',
      {
        context: GLOBAL_CONTEXT,
        languages: ['en'],
        spoilerThreshold: 0,
        scope: { kind: 'hosted', catalogueId, revisionId: release.revisionId, sourceRevisionId: structure.revisionId },
        exactReading: exact(occurrenceId),
        ...(cursor && { cursor }),
      },
      { anonymous },
    );
  const selected = occurrences[1]!;
  const first = await search(selected);
  expect(first.status, JSON.stringify(first.value)).toBe(202);
  const cursor = first.value.next;
  expect((await search(occurrences[0]!, cursor)).status).toBe(400);
  expect((await search(selected, cursor, false)).status).toBe(400);
  // The reader still holds the original published selection after the head changes.
  await publish(release.revisionId, [occurrences[0]!]);
  const found = await search(selected, cursor);
  expect(found.status, JSON.stringify(found.value)).toBe(200);
  expect(found.value.items).toMatchObject([
    {
      chapter: { id: chapterIds[48] },
      placement: { holder: holder.id, position: '100' },
      hostedHref: cited,
    },
  ]);
  expect(found.value.next).toBeNull();
  const uncited = occurrences[2]!;
  const pending = await search(uncited);
  expect(pending.status).toBe(202);
  expect((await search(uncited, pending.value.next)).value).toMatchObject({ items: [], next: null });
  expect((await native.revise(linked.value.post, { subjectIds: [] })).status).toBe(200);
  expect((await search(selected, cursor)).status).toBe(404);
});

// Given two admitted Books and a later second chapter of A.
// When the author corrects, reorders, withdraws and restores that occurrence.
// Then the two orders use original release clocks and current exact destinations.
test('Latest Chapters retains two rows where Updated selects one Work and reselects on withdrawal', async () => {
  const a = await book('North');
  const b = await book('South');
  const one = a.first.occurrenceId;
  const two = a.second.occurrenceId;
  await a.publish([one]);
  expect(await start(a.work)).toBeNull();
  await b.publish([b.first.occurrenceId]);
  const secondPublication = await a.appendSecond();
  const works = [a.work, a.work, b.work];
  const initial = await page(works);
  expect(initial.items.map((row) => row.occurrenceId)).toEqual([two, b.first.occurrenceId, one]);
  expect(initial.items[0]!.releaseRevisionId).toBe(secondPublication);
  const clocks = initial.items.map((row) => row.releasedAt);
  expect(await start(a.work)).toEqual({ startedAt: initial.items[0]!.releasedAt, startChapter: initial.items[0]! });
  expect(initial.items[2]).not.toHaveProperty('chapterRole');
  expect((await page([a.work])).items).toHaveLength(2);
  expect((await page([a.work], { order: 'updated' })).items).toEqual([initial.items[0]!]);
  const next = await page(works, { order: 'updated', limit: 1 });
  expect(next.items).toEqual([initial.items[0]!]);
  expect(next.nextCursor).toBeString();
  const continued = await page(works, { order: 'updated', limit: 1, cursor: next.nextCursor! });
  expect(continued).toEqual({ items: [initial.items[1]!], nextCursor: null });
  const firstPage = await page(works, { limit: 1 });
  expect((await page(works, { limit: 1, cursor: firstPage.nextCursor! })).items).toEqual([initial.items[1]!]);
  await expect(page(works, { limit: 1, cursor: firstPage.nextCursor!, source: 'another' })).rejects.toThrow(
    InvalidHostedCursorError,
  );
  await expect(page(works, { limit: 1, cursor: next.nextCursor! })).rejects.toThrow(InvalidHostedCursorError);
  await expect(page(works, { limit: 21 })).rejects.toThrow(InvalidHostedStructureError);
  const target = await a.correctAndMove();
  const corrected = await a.publish([two, one, a.part.occurrenceId]);
  const revised = await page(works);
  expect(revised.items.map((row) => row.releasedAt)).toEqual(clocks);
  expect(revised.items[0]).toMatchObject({
    title: 'Corrected',
    releaseRevisionId: corrected,
    targetRevisionId: target.revisionId,
    targetSha256: target.sha256,
  });
  await expect(page(works, { limit: 1, cursor: firstPage.nextCursor! })).rejects.toThrow(InvalidHostedCursorError);
  const withdrawn = await a.publish([one]);
  expect(await start(a.work)).toBeNull();
  const updated = await page(works, { order: 'updated' });
  expect(updated.items.map((row) => row.workId)).toEqual([b.work.workId, a.work.workId]);
  expect(updated.items[1]).toMatchObject({ occurrenceId: one, releaseRevisionId: withdrawn, releasedAt: clocks[2] });
  await a.publish([]);
  expect((await page(works)).items).toEqual([initial.items[1]!]);
  const restored = await a.publish([two, one]);
  const current = await page(works);
  expect(current.items.map((row) => row.releasedAt)).toEqual(clocks);
  expect(current.items[0]!.releaseRevisionId).toBe(restored);
  expect(await start(a.work)).toEqual({ startedAt: initial.items[0]!.releasedAt, startChapter: current.items[0]! });
});

test('ambiguous streams withhold activity and a tied publication continues by occurrence', async () => {
  const a = await book('East');
  const b = await book('East', a.work.workId);
  await a.publish([a.first.occurrenceId, a.second.occurrenceId, a.part.occurrenceId]);
  const automatic = { workId: a.work.workId, editionId: null, language: null };
  const tied = await page([automatic], { limit: 1 });
  const tail = await page([automatic], { limit: 1, cursor: tied.nextCursor! });
  expect(tied.items[0]!.releasedAt).toBe(tail.items[0]!.releasedAt);
  expect([tied.items[0]!.occurrenceId, tail.items[0]!.occurrenceId]).toEqual(
    [a.first.occurrenceId, a.second.occurrenceId].sort().reverse(),
  );
  expect(tail.nextCursor).toBeNull();
  await b.publish([b.first.occurrenceId]);
  expect((await page([automatic])).items).toEqual([]);
  expect((await page([a.work, b.work])).items).toEqual([]);
  expect((await page([a.work])).items).toHaveLength(2);
  expect((await page([{ ...a.work, language: 'fr' }])).items).toEqual([]);
  expect((await page([{ ...a.work, workId: f.newOccurrenceId() }])).items).toEqual([]);
});

// Given a sealed candidate with a consented private translation.
// When activation publishes the translation and consent is revoked before opening.
// Then discovery never reads bytes and the pinned address cannot fall back to another body.
test('only activation releases a prepared language and exact reader authorization remains live', async () => {
  const a = await book('West', undefined, 'main');
  const target = f.target(await f.native.thread('draft', fromPlainText('Withheld translation')));
  const occurrenceId = a.first.occurrenceId;
  const work = { ...a.work, language: 'fr' };
  const bound = await f.native.command(
    a.path + '/occurrences/' + occurrenceId + ':bindLanguage',
    {
      expectedRevisionId: a.head,
      language: 'fr',
      title: 'Un',
      target,
    },
    200,
  );
  const grant = { catalogueId: a.work.catalogueId, target };
  const consent = await f.native.command('/v1/posts/' + target.postId + ':issueRevisionDisclosure', grant, 200);
  const stageId = a.nextId();
  const stage = a.path + '/publicationPreparations/' + stageId;
  let preparation = await f.native.command(
    a.path + ':prepareRelease',
    {
      stageId,
      expectedRevisionId: bound.revisionId,
      expectedPublicationId: null,
      mode: 'whole',
    },
    202,
  );
  for (let step = 0; !preparation.candidate?.coverageComplete; step++) {
    expect(step).toBeLessThan(24);
    preparation = await f.native.command(stage + ':advance', { stepId: a.nextId() }, 200);
  }
  await f.native.command(stage + ':seal', {}, 200);
  expect((await page([work])).items).toEqual([]);
  let activation = await f.native.command(stage + ':startActivation', {}, 200);
  for (let step = 0; activation.state !== 'ready'; step++) {
    expect(step).toBeLessThan(8);
    activation = await f.native.command(stage + ':advanceActivation', {}, 200);
  }
  const { publicationId } = await f.native.command(stage + ':activate', {}, 200);
  expect(await start(work)).toMatchObject({ startedAt: expect.any(String) });
  const observer = observeSql(f.native.pool);
  const selected = await (async () => {
    try {
      const rows = await page([work]);
      expect(rows.items).toHaveLength(1);
      expect(rows.items[0]).toMatchObject({
        title: 'Un',
        language: 'fr',
        occurrenceId,
        releaseRevisionId: publicationId,
        targetPostId: target.postId,
        targetRevisionId: target.revisionId,
        targetSha256: target.sha256,
      });
      expect(rows.items[0]).not.toHaveProperty('document');
      expect(
        observer.records.filter(
          (row) => row.statement === readChain.sql && row.parameters[readChain.params.indexOf('include_body')] === true,
        ),
      ).toHaveLength(0);
      return rows.items[0]!;
    } finally {
      await observer.close();
    }
  })();
  await f.native.command(
    '/v1/posts/' + target.postId + ':revokeRevisionDisclosure',
    { ...grant, disclosureId: consent.disclosureId },
    200,
  );
  expect((await page([work])).items).toEqual([]);
  expect(await start(work)).toBeNull();
  if (!('targetPostId' in selected)) throw new Error('Expected the selected Post translation');
  const exact = new URLSearchParams({
    kind: 'publication',
    revisionId: selected.releaseRevisionId,
    language: selected.language!,
    targetPostId: selected.targetPostId,
    targetRevisionId: selected.targetRevisionId,
    targetSha256: selected.targetSha256,
  });
  const opened = await f.native.call('GET', a.path + '/occurrences/' + occurrenceId + '/body?' + exact, undefined, {
    anonymous: true,
  });
  expect(opened.status).toBe(200);
  expect(opened.value.document).toBeNull();
  expect((await page([a.work])).items).toHaveLength(2);
});

test('only an explicitly published main chapter starts the serial and clearing its role withholds the date', async () => {
  const a = await book('Coda', undefined, 'bonus');
  const one = a.first.occurrenceId;
  const two = a.second.occurrenceId;
  await a.publish([one]);
  expect((await page([a.work])).items[0]!.chapterRole).toBe('bonus');
  expect(await start(a.work)).toBeNull();
  const release = await a.publish([one, two]);
  const rows = (await page([a.work])).items;
  const main = rows.find((row) => row.occurrenceId === two)!;
  expect(main.chapterRole).toBe('main');
  expect(await start(a.work)).toEqual({ startedAt: main.releasedAt, startChapter: main });
  const changed = await f.native.command(
    a.path + ':updateDraftPoint',
    {
      expectedRevisionId: a.head,
      occurrenceId: two,
      title: a.second.title,
      target: a.second.target,
      chapterRole: null,
    },
    200,
  );
  expect(await start(a.work)).toEqual({ startedAt: main.releasedAt, startChapter: main });
  await f.native.command(
    a.path + ':publish',
    {
      expectedRevisionId: changed.revisionId,
      expectedPublicationId: release,
      occurrenceIds: [one, two],
    },
    200,
  );
  expect(await start(a.work)).toBeNull();
});
