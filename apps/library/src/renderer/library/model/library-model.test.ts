import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect, test } from 'bun:test';
import type { GameLibrary, Instance, VisualNovelJournalSummary } from '@rezics/launcher-contract';
import {
  emptyLibrary,
  shelfOrder,
  gameFilterCount,
  hasFilter,
  indexLibrary,
  installationLabels,
  libraryWindow,
  predicate,
  initialRailGroup,
  railGroups,
  readingMetadata,
  scopeLibrary,
} from './library-model';

import { shelfEntries, shelfWindow } from './shelf';

const novel: Instance = { kind: 'visual-novel', name: 'Fólio 2', id: 'game-n1', subjectId: 'same' };
const second: Instance = { ...novel, id: 'game-n2' };
const game: Instance = { kind: 'local', name: 'Wharf', id: 'game-port' };
test('returning to a game mounts one batch in the selected order with adjacent pages available', () => {
  const games = Array.from({ length: 937 }, (_, index) => ({ ...game, id: String(index + 1) }));
  expect(libraryWindow(games)).toEqual({ from: 0, to: 60 });
  expect(libraryWindow(games, '60')).toEqual({ from: 0, to: 60 });
  expect(libraryWindow(games, '61')).toEqual({ from: 60, to: 120 });
  expect(libraryWindow(games, '937')).toEqual({ from: 900, to: 937 });
  expect(libraryWindow(games, '937', 1)).toEqual({ from: 840, to: 937 });
  expect(libraryWindow(games, '901', 2, 2)).toEqual({ from: 780, to: 937 });
  expect(libraryWindow(games.toReversed(), '937')).toEqual({ from: 0, to: 60 });
  expect(libraryWindow(games.slice(0, 5), '937')).toEqual({ from: 0, to: 5 });
  expect(libraryWindow([], 'missing')).toEqual({ from: 0, to: 0 });
});
test('the last team result is visible alongside the first 60 installations and survives a deep return', () => {
  const games = Array.from({ length: 90 }, (_, i) => ({ ...game, id: 'copy-' + i }));
  const team = { scope: 'organization:studio' as const, resourceId: 'web' };
  const item = { id: 'web', name: 'Zinnia', kind: 'project' as const, revision: 1, targets: [] };
  const rows = shelfEntries(games, {}, [], [{ ref: team, item }]);
  const first = shelfWindow(rows);
  expect(first.remaining).toBe(30);
  expect(first.rows.at(-1)).toEqual({ item: rows.at(-1), position: 91 });
  const later = shelfWindow(rows, 'installed-copy-85');
  expect(later.previous).toBe(60);
  expect(later.rows).toHaveLength(31);
  expect(later.rows.at(-1)).toEqual(first.rows.at(-1));
});

const minecraft: Instance = {
  kind: 'minecraft',
  name: 'Meadow',
  id: 'game-mc',
  minecraft: { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.14', prepared: false },
};
test('shelf order applies within types and keeps missing play dates last in either direction', () => {
  const unplayed = { ...game, id: 'new', name: 'A new game' };
  const games = [unplayed, novel, second, minecraft, game];
  const played = { [game.id]: 4, [novel.id]: 2, [second.id]: 7 };
  const ordered = (direction: 'asc' | 'desc', group: 'kind' | 'none') =>
    games
      .map((game) => ({ ...game, time: played[game.id] ?? 0, game }))
      .toSorted(shelfOrder({ field: 'recent', direction, group }))
      .map((item) => item.game);
  expect(ordered('desc', 'kind')).toEqual([game, unplayed, minecraft, second, novel]);
  expect(ordered('asc', 'kind')).toEqual([game, unplayed, minecraft, novel, second]);
  expect(ordered('asc', 'none')).toEqual([novel, game, second, unplayed, minecraft]);
});

const journals = new Map<string, VisualNovelJournalSummary>([
  [
    novel.id,
    {
      instanceId: novel.id,
      status: 'reading',
      rating: 9,
      completedRoutes: 2,
      totalRoutes: 4,
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ],
]);
const data: GameLibrary = {
  ...emptyLibrary,
  instances: [game, second, novel, minecraft],
  favorites: [novel.id],
  lastPlayed: { [novel.id]: 11 },
  providers: [{ title: 'Visual novels', id: 'rezics.visual-novel', eligible: [novel.id, second.id] }],
  excluded: { 'rezics.visual-novel': [novel.id] },
  collections: [{ id: 'dynamic', title: 'My queue', mode: 'dynamic', filter: { reading: ['reading', 'paused'] } }],
};

test('reading filters index active installations independently and distinguish absent data from a new journal', () => {
  const index = indexLibrary(data, journals);
  expect(index.editionLabels).toEqual(
    new Map([
      [novel.id, 'Reading'],
      [second.id, 'Plan to read'],
    ]),
  );
  expect(index.groups.map((g) => g.games.map((item) => item.id))).toEqual([[novel.id], [second.id], [novel.id]]);
  expect(readingMetadata(novel, journals)).toEqual(['Reading', '2/4 routes', '9/10']);
  expect(readingMetadata(second, journals)?.[0]).toBe('Plan to read');
  expect(readingMetadata(game, journals)).toBeUndefined();
  expect(readingMetadata(novel)).toBeUndefined();
  expect(indexLibrary(data).groups.at(-1)?.games).toEqual([]);
  const plan = { reading: ['plan'] as 'plan'[] };
  expect(index.all.filter(predicate(plan, index.favorites, index.lastPlayed, journals))).toEqual([second]);
  expect(index.all.filter(predicate(plan, index.favorites, index.lastPlayed))).toEqual([]);
  const archived = indexLibrary({ ...data, instances: [game, second] }, journals);
  expect(archived.editionLabels.size).toBe(0);
  expect(archived.groups[0]?.games).toEqual([]);
  expect(archived.groups.at(-1)?.games).toEqual([]);
  expect(railGroups(index, 'collection', index.all, false).at(-1)?.games).toEqual([minecraft, game]);
});

test('workspace collections hide one copy from summaries but retain its identity and shared memberships', () => {
  const index = indexLibrary(
    {
      ...data,
      collections: [
        ...data.collections,
        { id: 'books', title: 'Books', mode: 'manual', members: [novel.id, second.id] },
      ],
    },
    journals,
  );
  const scope = scopeLibrary(index, (game) => game.id === second.id);
  expect(scope.byId.has(novel.id)).toBeFalse();
  expect(scope.editionLabels.get(second.id)).toBe('Plan to read');
  expect(scope.groups.map((group) => group.games)).toEqual([[], [second], [], [second]]);
  expect(scope.groups.at(-1)?.members).toEqual(new Set([second.id]));
  expect(index.groups.at(-1)?.members).toEqual(new Set([novel.id, second.id]));
});

test('facets match any choice inside a group and require all groups, including negative rules', () => {
  const { all, favorites, lastPlayed } = indexLibrary(data, journals);
  expect(
    all.filter(
      predicate(
        { query: '  ＦＡＢＲＩＣ  ', loaders: ['vanilla', 'fabric'], setup: ['unprepared'] },
        favorites,
        lastPlayed,
      ),
    ),
  ).toEqual([minecraft]);
  expect(
    all.filter(
      predicate(
        { kinds: ['visual-novel', 'local'], linked: true, history: ['unplayed'], favorite: false },
        favorites,
        lastPlayed,
      ),
    ),
  ).toEqual([second]);
  expect(gameFilterCount({ query: 'A', favorite: false, setup: ['installed', 'unprepared'], kinds: [] })).toBe(3);
  expect(hasFilter({ favorite: false })).toBe(true);
  expect(hasFilter({ query: '  ', history: [], kinds: undefined })).toBe(false);
  expect(
    all.filter(
      predicate({ query: 'Fo\u0301lio 2', favorite: true, reading: ['reading'] }, favorites, lastPlayed, journals),
    ),
  ).toEqual([novel]);
});

test('overlapping collections keep every match and resolve the selected source for a shared installation', () => {
  const instances = Array.from({ length: 1000 }, (_, n) => ({ ...game, id: 'game-' + n, name: 'Port ' + n }));
  const collections = Array.from({ length: 128 }, (_, n) => ({
    id: String(n),
    title: 'Group ' + n,
    mode: 'dynamic' as const,
    filter: { kinds: ['local' as const] },
  }));
  const index = indexLibrary({ ...emptyLibrary, instances, collections });
  const rows = railGroups(index, 'collection', index.all, true);
  expect(rows).toHaveLength(128);
  expect(initialRailGroup(rows)).toBe(rows[0]?.id);
  expect(initialRailGroup(rows, '127', 'game-999')).toBe('127');
  expect(rows.at(-1)?.games).toHaveLength(1000);
  expect(index.all[10]?.name).toBe('Port 10');
  expect(railGroups(index, 'kind', index.all, true).map((row) => row.title)).toEqual(['Local games']);
  expect(railGroups(index, 'alphabetical', index.all, true)[0]?.games).toEqual(index.all);
});

test('Installed includes every active source and saved source filters follow individual installations', () => {
  const steam: Instance = { ...novel, installSource: { platform: 'steam', steamAppId: '12345' } };
  const standalone: Instance = { ...second, installSource: { platform: 'standalone' } };
  const items = [steam, standalone, game, minecraft];
  const labels = indexLibrary({ ...data, instances: items }, journals).editionLabels;
  expect(labels.get(novel.id)).toBe('Steam');
  expect(labels.get(second.id)).toBe('Standalone');
  const sameStore = indexLibrary({ ...data, instances: [steam, { ...steam, id: second.id }] }).editionLabels;
  expect(sameStore.get(second.id)).toBe('Steam · ' + second.id);
  const port: Instance = { ...steam, id: 'game-port', installSource: { platform: 'steam', steamAppId: '67890' } };
  const versions = indexLibrary({ ...data, instances: [steam, { ...steam, id: second.id }, port] }).editionLabels;
  expect(versions.get(port.id)).toBe('Steam · 67890');
  expect(versions.get(second.id)).toBe('Steam · 12345 · ' + second.id);
  const installed = predicate({ setup: ['installed'] }, new Set(), {});
  expect(items.filter(installed)).toEqual([steam, standalone, game]);
  expect(items.filter(predicate({ installPlatforms: ['unknown', 'standalone'] }, new Set(), {}))).toEqual([
    standalone,
    game,
  ]);
  expect(items.filter(predicate({ query: '12345' }, new Set(), {}))).toEqual([steam]);
  const saved = (instances: Instance[]) =>
    indexLibrary({
      ...emptyLibrary,
      instances,
      collections: [
        { id: 'dynamic', title: 'Steam', mode: 'dynamic', filter: { installPlatforms: ['steam'], linked: true } },
      ],
    }).groups.at(-1)?.games;
  expect(saved(items)).toEqual([steam]);
  expect(saved([standalone, { ...steam, installSource: { platform: 'gog' } }])).toEqual([]);
});

test('custom installation filters use stable IDs across duplicate names, renames and archival', () => {
  const id = '018943aa-abcd-4abc-9abc-0123456789ad';
  const other = '018943aa-abcd-4abc-9abc-0123456789ae';
  const item = (instance: Instance, platformId: string, title = 'Harbour'): Instance => ({
    ...instance,
    installSource: { platform: 'custom', platformId, title },
  });
  const first = item(novel, id);
  const duplicate = item(second, other);
  const entries = [first, duplicate, game];
  const labels = installationLabels(entries);
  const key = `platform:${id}` as const;
  expect(labels[key]).toContain(shortenIdentifier(id));
  expect(labels[`platform:${other}`]).toContain(shortenIdentifier(other));
  expect(indexLibrary({ ...emptyLibrary, instances: entries }).editionLabels.get(first.id)).toBe(labels[key]);
  expect(entries.filter(predicate({ query: other }, new Set(), {}))).toEqual([duplicate]);
  expect(entries.filter(predicate({ setup: ['installed'] }, new Set(), {}))).toEqual(entries);
  expect(entries.filter(predicate({ query: 'harbour' }, new Set(), {}))).toEqual([first, duplicate]);
  const filter = predicate({ installPlatforms: [key] }, new Set(), {});
  expect(entries.filter(filter)).toEqual([first]);
  expect(filter(item(novel, id, 'New name'))).toBe(true);
  expect(filter(item(novel, other))).toBe(false);
  expect(installationLabels([game], [key])[key]).toContain(shortenIdentifier(id));
});
