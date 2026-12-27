import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { bodySearch, bookWorkReturn, hostedBookHref, parseHostedBookSearch } from '../src/books/reader/address';
import { illustrativeBookIds as ids } from '../src/books/reader/illustrative-source';
import { linkedChapterTitle } from '../src/books/reader/catalogue-chapters';
import { createHostedCatalogueApi, type HostedOccurrence, type HostedPage } from '../src/books/reader/native-api';
import {
  appendSubjectContents,
  hostedSubjectChapterHref,
  readHostedSubjectBranch,
  resolveSubjectBookAction,
  type HostedSubjectCatalogue,
} from '../src/books/reader/subject-contents-model';

const catalogue: HostedSubjectCatalogue = {
  catalogueId: ids.catalogue,
  revisionId: ids.release,
  sourceRevisionId: ids.structure,
  kind: 'publication',
  threadId: ids.thread,
};

const chapter: Extract<HostedOccurrence, { kind: 'chapter'; availability: 'available' }> = {
  availability: 'available',
  kind: 'chapter',
  occurrenceId: ids.first,
  parentId: ids.part,
  position: 0,
  title: 'At the observatory',
  target: { threadId: ids.thread, postId: ids.post, revisionId: ids.revision, sha256: 'a'.repeat(64) },
};

test('an admitted saved chapter survives removal from discovery and a withheld one never substitutes a new start', async () => {
  const address = {
    catalogueId: ids.catalogue,
    publicationRevisionId: ids.release,
    occurrenceId: ids.first,
    targetPostId: ids.post,
    targetRevisionId: ids.revision,
    targetSha256: chapter.target.sha256,
    documentPosition: { blockId: 'private-anchor', offset: 42 },
  };
  let admitted = true;
  let failed = false;
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : String(input));
      paths.push(pathname);
      if (pathname === '/v1/libraryHostedReading/metadata') {
        if (failed) return new Response(null, { status: 503 });
        return Response.json({
          state: 'saved',
          subjectId: ids.author,
          address,
          revision: '2',
          metadata: admitted
            ? { ...chapter, bodyLanguage: 'fr' }
            : { availability: 'unavailable', kind: 'unknown', occurrenceId: ids.first },
        });
      }
      return Response.json({
        subjectId: ids.author,
        items: [{ ...catalogue, catalogueId: ids.part }],
        nextCursor: null,
      });
    },
  });
  const action = () =>
    resolveSubjectBookAction(client, 'Bearer reader', ids.author, 'en', new AbortController().signal, true);
  const resume = await action();
  expect(resume?.resume).toBe(true);
  expect(resume?.resume && resume.saved).toEqual({ title: chapter.title, language: 'fr' });
  expect(resume?.estimates).toBeUndefined();
  const url = new URL(resume!.chapter!, 'https://web.test');
  expect(url.pathname).toBe(`/en/books/${ids.catalogue}/read`);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    view: 'chapter',
    subject: ids.author,
    release: ids.release,
    occurrence: ids.first,
    bodyPost: ids.post,
    bodyRevision: ids.revision,
    bodySha256: chapter.target.sha256,
  });
  expect(paths).toEqual(['/v1/libraryHostedReading/metadata']);
  admitted = false;
  expect(await action()).toEqual({ chapter: null, resume: false });
  failed = true;
  expect(await action()).toEqual({ chapter: null, resume: false });
  expect(paths.at(-1)).toBe(`/v1/subjects/${ids.author}/hostedCatalogues`);
});

test('the chosen Edition needs an explicit publication on ambiguous or incomplete discovery', async () => {
  const sameTitle = { ...catalogue, threadId: null, title: 'The Atlas of Borrowed Days' };
  const other = { ...sameTitle, catalogueId: ids.part };
  for (const page of [
    { items: [sameTitle, other], nextCursor: null },
    { items: [sameTitle], nextCursor: 'more' },
    { items: [], nextCursor: 'more' },
  ]) {
    const paths: string[] = [];
    const client = createKernelClient('https://kernel.test', {
      fetch: async (input) => {
        paths.push(new URL(input instanceof Request ? input.url : String(input)).pathname);
        return Response.json({ subjectId: ids.author, ...page });
      },
    });
    const choice = await resolveSubjectBookAction(client, null, ids.author, 'en', new AbortController().signal, true);
    expect(choice).toEqual({ chapter: null, resume: false });
    expect(paths).toEqual([`/v1/subjects/${ids.author}/hostedCatalogues`]);
  }
});

test('Reading options reuse one current description and withhold the start if the discovered release changes', async () => {
  const { catalogueId, revisionId, kind, sourceRevisionId } = catalogue;
  const release = { catalogueId, revisionId, kind, sourceRevisionId };
  const first = {
    ...chapter,
    parentId: null,
    target: { catalogueId, documentId: ids.post, revisionId: ids.revision, sha256: chapter.target.sha256 },
  };
  const estimates = { chapterCount: 80, characterCount: 0 };
  const requests: URL[] = [];
  let current: typeof release & { estimates?: typeof estimates } = { ...release, estimates };
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      requests.push(url);
      if (url.pathname.endsWith('/hostedCatalogues'))
        return Response.json({ subjectId: ids.author, items: [{ ...release, threadId: null }], nextCursor: null });
      if (url.pathname.endsWith('/children')) return Response.json({ ...release, items: [first], nextCursor: 'more' });
      return Response.json(current);
    },
  });
  const read = (include = true) =>
    resolveSubjectBookAction(client, null, ids.author, 'en', new AbortController().signal, include);
  const start = { chapter: hostedSubjectChapterHref(ids.author, catalogue, first, null, 'en'), resume: false };
  expect(await read()).toEqual({ ...start, estimates });
  expect(requests).toHaveLength(3);
  const description = () => requests.findLast((url) => url.pathname.endsWith('/' + catalogueId))!.searchParams;
  expect(Object.fromEntries(description())).toEqual({ kind: 'publication', includeEstimates: '1' });
  expect(requests.find((url) => url.pathname.endsWith('/children'))!.searchParams.get('revisionId')).toBe(revisionId);

  for (const change of [{ revisionId: ids.currentRelease }, { sourceRevisionId: ids.currentStructure }]) {
    current = { ...release, ...change, estimates };
    expect(await read()).toEqual({ chapter: null, resume: false });
  }
  current = release;
  expect(await read()).toEqual(start);
  expect(await read(false)).toEqual(start);
  expect(Object.fromEntries(description())).toEqual({ kind: 'publication', revisionId });
});

test('Read offers the story route only for the exact interactive edition and otherwise opens the first chapter', async () => {
  const { catalogueId, revisionId, kind, sourceRevisionId } = catalogue;
  const release = { catalogueId, revisionId, kind, sourceRevisionId };
  let storyRevision: string | null = revisionId;
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input) => {
      const { pathname } = new URL(input instanceof Request ? input.url : String(input));
      if (pathname.endsWith('/hostedCatalogues'))
        return Response.json({ subjectId: ids.author, items: [catalogue], nextCursor: null });
      if (pathname.endsWith('/children'))
        return Response.json({ ...release, items: [{ ...chapter, parentId: null }], nextCursor: null });
      return Response.json(
        storyRevision ? { ...release, revisionId: storyRevision, gamebookEntryId: ids.reused } : release,
      );
    },
  });
  const action = () => resolveSubjectBookAction(client, null, ids.author, 'en', new AbortController().signal);
  expect(await action()).toEqual({
    chapter: hostedBookHref(ids.catalogue, 'en', { view: 'contents', release: ids.release, subject: ids.author }),
    resume: false,
  });
  for (storyRevision of [ids.currentRelease, null]) {
    expect(await action()).toEqual({
      chapter: hostedSubjectChapterHref(ids.author, catalogue, { ...chapter, parentId: null }, null, 'en'),
      resume: false,
    });
  }
});

test('the Subject outline requests one exact bounded branch and rejects mismatched pages', async () => {
  const cursor = 'branch:/+page=2';
  const withheld = {
    availability: 'unavailable',
    kind: 'chapter',
    occurrenceId: ids.reused,
    parentId: ids.part,
    position: 1,
  } as const;
  const page: HostedPage = {
    catalogueId: ids.catalogue,
    revisionId: ids.release,
    sourceRevisionId: ids.structure,
    kind: 'publication',
    items: [chapter, withheld],
    nextCursor: 'branch:/+page=3',
  };
  let served = page;
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input) => {
      requests.push(new URL(input instanceof Request ? input.url : String(input)));
      return Response.json(served);
    },
  });
  const read = () => readHostedSubjectBranch(client, null, catalogue, ids.part, cursor, new AbortController().signal);
  expect(await read()).toEqual({ state: 'ready', value: page });
  expect(requests.map(({ pathname, searchParams }) => [pathname, Object.fromEntries(searchParams)])).toEqual([
    [
      `/v1/hostedCatalogues/${ids.catalogue}/children`,
      {
        kind: 'publication',
        revisionId: ids.release,
        parentId: ids.part,
        cursor,
        limit: '20',
      },
    ],
  ]);
  served = { ...page, revisionId: ids.currentRelease };
  expect(await read()).toEqual({ state: 'changed' });
  served = { ...page, items: [{ ...chapter, parentId: ids.secondPart }] };
  expect(await read()).toEqual({ state: 'unavailable' });
});

test('two placements carry their independent occurrence and branch but the same chapter opening', () => {
  const search = (row: typeof chapter) =>
    new URL(hostedSubjectChapterHref(ids.author, catalogue, row, null, 'en'), 'https://web.test').searchParams;
  const first = search(chapter);
  const second = search({ ...chapter, occurrenceId: ids.reused, parentId: ids.secondPart });
  expect([first.get('occurrence'), first.get('returnParent')]).toEqual([ids.first, ids.part]);
  expect([second.get('occurrence'), second.get('returnParent')]).toEqual([ids.reused, ids.secondPart]);
  for (const key of ['release', 'bodyPost', 'bodyRevision', 'bodySha256']) {
    expect(first.get(key)).toBeTruthy();
    expect(second.get(key)).toEqual(first.get(key));
  }
});

test('revealing more chapters preserves each row’s original return cursor across native pages', () => {
  const cursor = 'part:/+page=2';
  const first = appendSubjectContents(null, { items: [chapter], nextCursor: cursor });
  const later = { ...chapter, occurrenceId: ids.reused, position: 1 };
  const combined = appendSubjectContents(first, { items: [later], nextCursor: null });
  const links = combined?.rows.map(({ item, cursor }) => {
    const href = hostedSubjectChapterHref(ids.author, catalogue, item, cursor, 'en');
    const search = new URL(href, 'https://web.test').searchParams;
    return [search.get('occurrence'), search.get('returnCursor')];
  });
  expect(links).toEqual([
    [ids.first, null],
    [ids.reused, cursor],
  ]);
  expect(appendSubjectContents(first, { items: [chapter], nextCursor: null })).toBeNull();
  expect(appendSubjectContents(first, { items: [], nextCursor: cursor })).toBeNull();
});

test('a valid work return is independent of the exact chapter and bounded branch cursor', () => {
  const work = `/en/subjects/${ids.author}/the-observatory/contents?node=series-works&cursor=series%2Fpage%3D2#series-works`;
  const cursor = 'branch:/+page=2';
  const href = hostedSubjectChapterHref(ids.post, catalogue, chapter, cursor, 'en', work);
  const search = parseHostedBookSearch(Object.fromEntries(new URL(href, 'https://web.test').searchParams));

  expect(bookWorkReturn(search.workReturn, 'en')).toBe(work);
  expect(bookWorkReturn(search.workReturn, 'de')).toBeUndefined();
  const plain = `/en/subjects/${ids.post}`;
  expect(bookWorkReturn(plain, 'en')).toBe(plain);
  expect(bookWorkReturn(plain, 'de')).toBeUndefined();
  expect(bookWorkReturn(`${plain}?view=catalogues`, 'en')).toBeUndefined();
  const record = `${plain}/the-observatory`;
  expect(bookWorkReturn(`${record}#chapter-record`, 'en')).toBe(`${record}#chapter-record`);
  expect(bookWorkReturn(`${record}/contents#chapter-record`, 'en')).toBeUndefined();
  expect(search).toMatchObject({
    subject: ids.post,
    release: ids.release,
    occurrence: ids.first,
    bodyPost: ids.post,
    bodyRevision: ids.revision,
    bodySha256: chapter.target.sha256,
    returnParent: ids.part,
    returnCursor: cursor,
  });
  for (const workReturn of [
    '//web.test/a',
    '/en/orders',
    work.replace('#series-works', '&cursor=duplicate#series-works'),
  ]) {
    const rejected = parseHostedBookSearch({ ...search, workReturn });
    expect(rejected.workReturn).toBeUndefined();
    expect(rejected.occurrence).toBe(search.occurrence);
    expect(rejected.returnCursor).toBe(cursor);
  }
});

test('an editorial link cannot resolve to a different occurrence or version with the same title', async () => {
  const href = hostedBookHref(ids.catalogue, 'en', {
    view: 'chapter',
    release: ids.release,
    occurrence: ids.first,
    ...bodySearch(chapter.target),
  });
  let occurrence = chapter;
  const client = createKernelClient('https://kernel.test', {
    fetch: async () =>
      Response.json({
        catalogueId: ids.catalogue,
        kind: 'publication',
        revisionId: ids.release,
        sourceRevisionId: ids.structure,
        occurrence,
      }),
  });
  const api = createHostedCatalogueApi(client, null, new AbortController().signal);
  expect(await linkedChapterTitle(api, href)).toBe(chapter.title);
  occurrence = { ...chapter, occurrenceId: ids.reused };
  expect(await linkedChapterTitle(api, href)).toBeNull();
  occurrence = { ...chapter, target: { ...chapter.target, sha256: 'b'.repeat(64) } };
  expect(await linkedChapterTitle(api, href)).toBeNull();
});
