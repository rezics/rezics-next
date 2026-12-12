import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import {
  HostedImportVisit,
  type HostedImportCreate,
  type HostedImportPlace,
  type HostedImportTransport,
} from './hosted-import-write';
import type { HostedOwnedBook, HostedTarget } from './hosted-contract';

const catalogueId = '00000000-0000-8000-8000-001000000000';
const firstHead = '00000000-0000-8000-8000-001000000001';
const refreshedHead = '00000000-0000-8000-8000-001000000002';
const nextHead = '00000000-0000-8000-8000-001000000003';
const target: HostedTarget = {
  postId: '00000000-0000-8000-8000-001000000010',
  revisionId: '00000000-0000-8000-8000-001000000011',
  threadId: '00000000-0000-8000-8000-001000000012',
  sha256: '0'.repeat(64),
};
const owner: HostedOwnedBook = {
  scope: { kind: 'same-home', route: 0, crossHome: 'unavailable' },
  viewer: { accountId: '00000000-0000-8000-8000-001000000020', authnEpoch: 1 },
  item: {
    catalogueId,
    threadId: target.threadId,
    postVisibility: 'draft',
    postRevisionId: target.revisionId,
    headRevisionId: firstHead,
    publicationId: null,
    createdAt: '2026-12-02T00:00:00Z',
  },
};
const chapters = [{ title: 'Ferry', document: fromPlainText('Mara counted the lights.') }];
const ambiguous = { ok: false, error: { kind: 'uncertain', message: 'Response lost' } } as const;
const stale = { ok: false, error: { kind: 'stale', message: 'Head changed' } } as const;
const destination = (headRevisionId: string) => ({
  ok: true as const,
  value: { headRevisionId, placeId: catalogueId, licence: 'LicenseRef-rezics-terms', subjectIds: [] },
});

test('import retries lost creation and placement results with the same sealed writes', async () => {
  const creations: HostedImportCreate[] = [];
  const placements: HostedImportPlace[] = [];
  const transport: HostedImportTransport = {
    destination: async () => destination(firstHead),
    create: async (intent) => {
      creations.push(intent);
      return creations.length === 1 ? ambiguous : { ok: true, value: target };
    },
    place: async (intent) => {
      placements.push(intent);
      return placements.length === 1 ? ambiguous : { ok: true, value: { catalogueId, revisionId: nextHead } };
    },
  };
  const visit = new HostedImportVisit({ owner, csrfToken: 'expected', isCurrent: () => true, transport });
  await visit.start(chapters);
  expect(visit.snapshot()).toMatchObject({ kind: 'failed', recovery: 'retry', completed: 0, total: 1 });
  await visit.retry();
  expect(visit.snapshot()).toMatchObject({ kind: 'failed', recovery: 'retry', completed: 0, total: 1 });
  await visit.retry();
  expect(visit.snapshot()).toEqual({ kind: 'ready', completed: 1, total: 1, revisionId: nextHead });
  expect(creations).toHaveLength(2);
  expect(creations[1]).toEqual(creations[0]);
  expect(placements).toHaveLength(2);
  expect(placements[0]?.target).toEqual(target);
  expect(placements[1]).toEqual(placements[0]);
});

test('a stale head requires explicit continuation and retains the already saved chapter', async () => {
  const placements: HostedImportPlace[] = [];
  let ownerReads = 0;
  let written = 0;
  const transport: HostedImportTransport = {
    destination: async () => destination(ownerReads++ === 0 ? firstHead : refreshedHead),
    create: async () => {
      written++;
      return { ok: true, value: target };
    },
    place: async (intent) => {
      placements.push(intent);
      return placements.length === 1 ? stale : { ok: true, value: { catalogueId, revisionId: nextHead } };
    },
  };
  const visit = new HostedImportVisit({ owner, csrfToken: 'expected', isCurrent: () => true, transport });
  await visit.start(chapters);
  expect(visit.snapshot()).toMatchObject({ kind: 'failed', recovery: 'refresh', completed: 0 });
  await visit.retry();
  expect(placements).toHaveLength(1);
  await visit.continueAtCurrentHead();
  expect(visit.snapshot()).toMatchObject({ kind: 'ready', completed: 1 });
  expect(written).toBe(1);
  expect(placements[1]?.expectedRevisionId).toBe(refreshedHead);
  expect(placements[1]?.idempotencyKey).not.toBe(placements[0]?.idempotencyKey);
  expect(placements[1]?.target).toEqual(placements[0]?.target);
});

test('a different viewer fences a late exact chapter response before placement', async () => {
  let current = true;
  let placed = false;
  const transport: HostedImportTransport = {
    destination: async () => destination(firstHead),
    create: async () => {
      current = false;
      return { ok: true, value: target };
    },
    place: async () => {
      placed = true;
      return { ok: true, value: { catalogueId, revisionId: nextHead } };
    },
  };
  const visit = new HostedImportVisit({ owner, csrfToken: 'expected', isCurrent: () => current, transport });
  await visit.start(chapters);
  expect(visit.snapshot()).toEqual({ kind: 'ended', completed: 0, total: 0 });
  expect(placed).toBe(false);
});

const original: HostedOwnedBook = {
  ...owner,
  item: {
    catalogueId,
    threadId: null,
    title: 'The Crossing',
    documentRevisionId: '00000000-0000-8000-8000-001000000021',
    visibility: 'draft',
    headRevisionId: firstHead,
    publicationId: null,
    createdAt: owner.item.createdAt,
  },
};
const manuscript = {
  catalogueId,
  documentId: '00000000-0000-8000-8000-001000000022',
  revisionId: '00000000-0000-8000-8000-001000000023',
  sha256: '1'.repeat(64),
};
const originalDestination = (head: string) => ({
  ok: true as const,
  value: { ...destination(head).value, placeId: null },
});

test('original import retries one saved manuscript and explicitly places its exact revision at the refreshed head', async () => {
  const creations: HostedImportCreate[] = [];
  const placements: HostedImportPlace[] = [];
  let reads = 0;
  const transport: HostedImportTransport = {
    destination: async () => originalDestination(reads++ ? refreshedHead : firstHead),
    create: async (input, _signal, csrf) => {
      expect(csrf).toBe('expected');
      creations.push(input);
      return creations.length === 1 ? ambiguous : { ok: true, value: manuscript };
    },
    place: async (input, _signal, csrf) => {
      expect(csrf).toBe('expected');
      placements.push(input);
      if (placements.length === 1) return ambiguous;
      if (placements.length === 2) return stale;
      return { ok: true, value: { catalogueId, revisionId: nextHead } };
    },
  };
  const visit = new HostedImportVisit({ owner: original, csrfToken: 'expected', isCurrent: () => true, transport });
  await visit.start(chapters);
  expect(placements).toHaveLength(0);
  await visit.retry();
  expect(creations).toHaveLength(2);
  expect(creations[0]).toMatchObject({ placeId: null, catalogueId, expectedViewer: original.viewer });
  expect(creations[1]).toEqual(creations[0]);
  expect(placements[0]).toMatchObject({ target: manuscript, expectedRevisionId: firstHead });
  await visit.retry();
  expect(placements[1]).toEqual(placements[0]);
  expect(visit.snapshot()).toMatchObject({ kind: 'failed', recovery: 'refresh', completed: 0 });
  await visit.continueAtCurrentHead();
  expect(creations).toHaveLength(2);
  expect(placements[2]).toMatchObject({ target: manuscript, expectedRevisionId: refreshedHead });
  expect(placements[2]?.idempotencyKey).not.toBe(placements[0]?.idempotencyKey);
  expect(visit.snapshot()).toEqual({ kind: 'ready', completed: 1, total: 1, revisionId: nextHead });
});

test('a mismatched import destination or returned source cannot silently switch a Book to a different origin', async () => {
  for (const [book, resolved, receipt, saves] of [
    [original, destination(firstHead), target, 0],
    [owner, originalDestination(firstHead), manuscript, 0],
    [original, originalDestination(firstHead), target, 1],
    [owner, destination(firstHead), manuscript, 1],
    [original, originalDestination(firstHead), { ...manuscript, documentId: catalogueId }, 1],
    [original, originalDestination(firstHead), { ...manuscript, catalogueId: nextHead }, 1],
  ] as const) {
    let created = 0;
    let placed = 0;
    const visit = new HostedImportVisit({
      owner: book,
      csrfToken: 'expected',
      isCurrent: () => true,
      transport: {
        destination: async () => resolved,
        create: async () => {
          created++;
          return { ok: true, value: receipt };
        },
        place: async () => {
          placed++;
          return ambiguous;
        },
      },
    });
    await visit.start(chapters);
    expect(created).toBe(saves);
    expect(placed).toBe(0);
    expect(visit.snapshot().completed).toBe(0);
  }
});

test('a published original or lost admission cannot continue importing chapters', async () => {
  if (original.item.threadId !== null) throw new Error('Expected a manuscript opening');
  const published: HostedOwnedBook = { ...original, item: { ...original.item, visibility: 'published' } };
  let reads = 0;
  let writes = 0;
  const transport: HostedImportTransport = {
    destination: async () => {
      reads++;
      return originalDestination(firstHead);
    },
    create: async () => {
      writes++;
      return { ok: false, error: { kind: 'denied', message: 'Grant withdrawn' } };
    },
    place: async () => {
      writes++;
      return ambiguous;
    },
  };
  const options = { csrfToken: 'expected', isCurrent: () => true, transport };
  await new HostedImportVisit({ owner: published, ...options }).start(chapters);
  expect(reads).toBe(0);
  const visit = new HostedImportVisit({ owner: original, ...options });
  await visit.start(chapters);
  await visit.retry();
  expect(visit.snapshot().kind).toBe('ended');
  expect(writes).toBe(1);
});
