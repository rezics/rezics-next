import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { illustrativeBookIds as ids } from '../src/books/reader/illustrative-source';
import type { HostedOccurrence, HostedPage } from '../src/books/reader/native-api';
import {
  hostedSubjectChapterHref,
  readHostedSubjectBranch,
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
