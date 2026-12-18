import { expect, test } from 'bun:test';
import type { AtlasCard, AtlasQuery } from '@rezics/document/atlas';
import { atlasActions, atlasHome, firstPage, releaseCommand } from './gallery-model';

const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const atlas: AtlasCard = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000003',
  ownerId: '0192f3a0-6c1e-7b2a-9d4e-000000000004',
  realmId: null,
  title: 'Lantern Bay',
  description: '',
  subjectIds: [subjectId],
  revision: 2,
  published: 7,
  version: 12,
  visibility: 'public',
  editable: true,
  retired: false,
  source: null,
  updatedAt: '2026-12-12T12:00:00Z',
};

test('search, Subject changes and reset all discard the previous cursor without leaving a Realm', () => {
  const query: AtlasQuery = { scope: 'realm', realmId, subjectId, cursor: 'private/+A=B', q: 'bay' };
  expect(firstPage(query, '  灯 & 霧  ')).toEqual({ scope: 'realm', realmId, subjectId, q: '灯 & 霧' });
  expect(firstPage(query, query.q, '')).toEqual({ scope: 'realm', realmId, q: 'bay' });
  expect(firstPage(query, '', '')).toEqual({ scope: 'realm', realmId });
  expect(firstPage({ scope: 'mine', cursor: 'old' }, '', subjectId)).toEqual({ scope: 'mine', subjectId });
});

test('releasing an old selection and withdrawing the live release keep the publication concurrency token', () => {
  const expected = { action: 'publish', id: atlas.id, version: 12 } as const;
  expect(releaseCommand(atlas, 'publish')).toEqual({ ...expected, revision: 2, visibility: 'public' });
  expect(releaseCommand({ ...atlas, realmId }, 'publish')).toEqual({ ...expected, revision: 2, visibility: 'realm' });
  expect(releaseCommand(atlas, 'withdraw')).toEqual({ ...expected, revision: 7, visibility: 'private' });
  expect(atlasActions({ ...atlas, revision: 7 }, true).releases).toEqual(['withdraw', 'retire']);
  expect(atlasActions({ ...atlas, published: null, visibility: 'private' }, true).releases).toEqual([
    'publish',
    'retire',
  ]);
});

test('Realm readers can follow the Realm gallery, but only managers can copy within it', () => {
  const reader = { ...atlas, editable: false };
  const realm = { ...reader, realmId, visibility: 'realm' as const };
  expect(atlasHome(reader)).toEqual({});
  expect(atlasHome(atlas)).toEqual({ scope: 'mine' });
  expect(atlasHome(realm)).toEqual({ scope: 'realm', realmId });
  expect(atlasActions(reader, true)).toEqual({ copy: true, edit: false, releases: [] });
  expect(atlasActions(realm, true)).toEqual({ copy: false, edit: false, releases: [] });
  expect(atlasActions({ ...realm, editable: true }, true)).toEqual({
    copy: true,
    edit: true,
    releases: ['publish', 'withdraw', 'retire'],
  });
});

test('retirement closes edit and copy, and restoration requires an active writing session', () => {
  const retired = { ...atlas, retired: true, published: null, visibility: 'private' as const };
  expect(atlasActions(retired, true)).toEqual({ copy: false, edit: false, releases: ['restore'] });
  expect(releaseCommand(retired, 'restore')).toEqual({ action: 'restore', id: atlas.id, version: 12 });
  for (const card of [atlas, retired, { ...atlas, editable: false }]) {
    expect(atlasActions(card, false)).toEqual({ copy: false, edit: false, releases: [] });
  }
});
