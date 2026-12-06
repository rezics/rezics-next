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
  value: { headRevisionId, placeId: catalogueId, audienceId: null, licence: 'LicenseRef-rezics-terms', subjectIds: [] },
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
