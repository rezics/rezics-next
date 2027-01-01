import { shortenIdentifier } from '@rezics/ui/short-identifier';
import {
  installPlatforms,
  installSourceLabel,
  type InstallPlatform,
  installedFrom,
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type GameLibrary,
  type Instance,
  type LibraryFilter,
  type VisualNovelJournalSummary,
  visualNovelJournalLabels,
} from '@rezics/launcher-contract';

export const kinds = { local: 'Local games', 'visual-novel': 'Visual novels', minecraft: 'Minecraft' };
export type GameSort = {
  field: 'title' | 'recent' | 'kind';
  direction: 'asc' | 'desc';
  group: 'none' | 'kind';
};
export const defaultGameSort: GameSort = { field: 'title', direction: 'asc', group: 'none' };
export const libraryPageSize = 60;

// A return from details should never have to mount every preceding game to restore keyboard focus.
export function libraryWindow(
  games: readonly { id: string }[],
  returnId?: string,
  earlier = 0,
  later = 0,
  initial: 8 | typeof libraryPageSize = libraryPageSize,
) {
  const index = returnId ? games.findIndex((game) => game.id === returnId) : 0;
  const start = Math.floor(Math.max(0, index) / initial) * initial;
  return {
    from: Math.max(0, start - earlier * libraryPageSize),
    to: Math.min(games.length, start + initial + later * libraryPageSize),
  };
}

export const emptyLibrary: GameLibrary = {
  instances: [],
  collections: [],
  providers: [],
  favorites: [],
  lastPlayed: {},
  excluded: {},
  revision: '',
};
export type LibraryGroup = {
  id: string;
  title: string;
  mode: 'manual' | 'favorites' | 'dynamic' | 'provider';
  members: Set<string>;
  games: Instance[];
  filter?: LibraryFilter;
  eligible?: Set<string>;
  extension?: string;
};

export type Grouping = 'collection' | 'kind' | 'alphabetical';
export type RailGroup = {
  id: string;
  title: string;
  games: Instance[];
  collection?: LibraryGroup;
};
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
type Sortable = { id: string; name: string; kind: string };
export const byName = (a: Sortable, b: Sortable) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id);
export function kindName(kind: string) {
  return Object.hasOwn(kinds, kind) ? kinds[kind as Instance['kind']] : kind;
}
export const byKind = (a: Sortable, b: Sortable) =>
  collator.compare(kindName(a.kind), kindName(b.kind)) || byName(a, b);

export function shelfOrder({ field, direction, group }: GameSort) {
  const sign = direction === 'asc' ? 1 : -1;
  return (a: Sortable & { time: number }, b: Sortable & { time: number }) => {
    if (field === 'kind') return sign * byKind(a, b);
    if (group === 'kind' && a.kind !== b.kind) return collator.compare(kindName(a.kind), kindName(b.kind));
    if (field === 'title') return sign * byName(a, b);
    // Items without a usage date stay last in either direction.
    const first = a.time;
    const second = b.time;
    if (!first || !second) return Number(!!second) - Number(!!first) || byName(a, b);
    return sign * (first - second) || byName(a, b);
  };
}

/** A filter follows a Platform ID even when two services have the same display name. */
export function installationLabels(instances: readonly Instance[], selected: readonly InstallPlatform[] = []) {
  const labels: Record<InstallPlatform, string> = { ...installPlatforms };
  const custom = new Map<InstallPlatform, string>();
  for (const game of instances) {
    const source = game.installSource;
    if (source?.platform !== 'custom') continue;
    const key = installedFrom(game);
    if (key?.startsWith('platform:') && !custom.has(key)) custom.set(key, source.title);
  }
  const names = new Set(Object.values(installPlatforms).map((label) => label.toLowerCase()));
  const repeated = new Set<string>();
  for (const label of custom.values()) {
    const name = label.toLowerCase();
    if (names.has(name)) repeated.add(name);
    names.add(name);
  }
  const customIds = [...custom.keys()].map((item) => item.slice(9));
  for (const [key, label] of custom) {
    labels[key] = repeated.has(label.toLowerCase())
      ? `${label} · ${shortenIdentifier(key.slice(9), customIds)}`
      : label;
  }
  // Keep saved rules removable even when the last matching installation was archived or relabelled.
  for (const key of selected)
    labels[key] ??=
      'Platform · ' +
      shortenIdentifier(
        key.slice(9),
        selected.map((item) => item.slice(9)),
      );
  return labels;
}

export function gameTerms(game: Instance) {
  const data = game.minecraft;
  const platform = installedFrom(game);
  return [
    game.name,
    game.id,
    kinds[game.kind],
    data?.version,
    data && minecraftLoaderNames[data.loader],
    data && minecraftLoaderVersion(data),
    game.openSource && 'Open-source game',
    game.openSource?.version,
    platform === 'minecraft' || platform === 'rezics'
      ? installPlatforms[platform]
      : platform && installSourceLabel(game.installSource),
    game.installSource?.platform === 'steam' && game.installSource.steamAppId,
    game.installSource?.platform === 'custom' && game.installSource.platformId,
  ]
    .filter(Boolean)
    .join(' ')
    .normalize('NFKC')
    .toLowerCase();
}

export function gameFilterCount({ query: _query, ...criteria }: LibraryFilter) {
  return Object.values(criteria).reduce<number>(
    (count, value) => count + (Array.isArray(value) ? value.length : Number(value !== undefined)),
    0,
  );
}

export function hasFilter(filter: LibraryFilter) {
  return !!filter.query?.trim() || gameFilterCount(filter) > 0;
}

export type ReadingIndex = ReadonlyMap<string, VisualNovelJournalSummary>;

const readingStatuses: Record<keyof typeof visualNovelJournalLabels, [string, string]> = {
  plan: ['计划阅读', '計畫閱讀'],
  reading: ['阅读中', '閱讀中'],
  paused: ['已暂停', '已暫停'],
  completed: ['已读完', '已讀完'],
  dropped: ['已放弃', '已放棄'],
};

export function readingMetadata(game: Instance, journals?: ReadingIndex, t?: import('../../game-text').GameText) {
  if (!journals || game.kind !== 'visual-novel') return;
  const row = journals.get(game.id);
  const status = row?.status ?? 'plan';
  return [
    t ? t(visualNovelJournalLabels[status], ...readingStatuses[status]) : visualNovelJournalLabels[status],
    !!row?.totalRoutes && `${row.completedRoutes}/${row.totalRoutes} ` + (t ? t('routes', '路线', '路線') : 'routes'),
    !!row?.rating && `${row.rating}/10`,
  ];
}

export function predicate(
  filter: LibraryFilter,
  favorites: Set<string>,
  played: Record<string, number>,
  journals?: ReadingIndex,
) {
  const needle = filter.query?.normalize('NFKC').trim().toLowerCase();
  const sources = new Set(filter.installPlatforms);
  return (game: Instance) => {
    const platform = installedFrom(game);
    return (
      (!filter.kinds?.length || filter.kinds.includes(game.kind)) &&
      (!filter.loaders?.length || (!!game.minecraft && filter.loaders.includes(game.minecraft.loader))) &&
      (!filter.setup?.length || filter.setup.includes(platform ? 'installed' : 'unprepared')) &&
      (!sources.size || (!!platform && sources.has(platform))) &&
      (!filter.history?.length || filter.history.includes(played[game.id] ? 'played' : 'unplayed')) &&
      (!filter.reading?.length ||
        (game.kind === 'visual-novel' &&
          !!journals &&
          filter.reading.includes(journals.get(game.id)?.status ?? 'plan'))) &&
      (filter.favorite === undefined || favorites.has(game.id) === filter.favorite) &&
      (filter.linked === undefined || !!game.subjectId === filter.linked) &&
      (filter.openSource === undefined || !!game.openSource === filter.openSource) &&
      (!needle || gameTerms(game).includes(needle))
    );
  };
}

export function installationLabel(name: string, edition: string | undefined) {
  return edition ? name + ' · ' + edition : name;
}

// Compare all copies before filtering. A recognisable edition should keep its label in a narrower view.
export function editionNames(all: readonly Instance[], journals?: ReadingIndex) {
  const names = new Map<string, string>();
  const platforms = installationLabels(all);
  for (const copies of Map.groupBy(all, (game) => game.name.normalize('NFKC').trim().toLowerCase()).values()) {
    if (copies.length < 2) continue;
    for (const [key, games] of Map.groupBy(copies, installedFrom)) {
      const platform = key && key !== 'unknown' ? platforms[key] : '';
      const context = (game: Instance) =>
        [
          game.installSource?.platform === 'steam' && game.installSource.steamAppId,
          game.minecraft &&
            [
              game.minecraft.version,
              minecraftLoaderNames[game.minecraft.loader],
              minecraftLoaderVersion(game.minecraft),
            ]
              .filter(Boolean)
              .join(' '),
          game.modProfile?.profile,
          game.openSource?.version,
          readingMetadata(game, journals)?.[0],
        ]
          .filter(Boolean)
          .join(' · ');
      const variants = Map.groupBy(games, context);
      for (const [details, matches] of variants) {
        const ids = matches.map((game) => game.id);
        for (const game of matches)
          names.set(
            game.id,
            [platform, variants.size > 1 && details, matches.length > 1 && shortenIdentifier(game.id, ids)]
              .filter(Boolean)
              .join(' · ') || kinds[game.kind],
          );
      }
    }
  }
  return names;
}

export function indexLibrary(data: GameLibrary, journals?: ReadingIndex) {
  const all = data.instances.toSorted(byName);
  const editionLabels = editionNames(all, journals);
  const byId = new Map(all.map((game) => [game.id, game]));
  const favorites = new Set(data.favorites);
  const groups: LibraryGroup[] = [];
  function collect(
    id: string,
    title: string,
    mode: LibraryGroup['mode'],
    ids: Iterable<string>,
    extra: Partial<LibraryGroup> = {},
  ) {
    const games: Instance[] = [];
    const members = new Set<string>();
    for (const key of ids) {
      const game = byId.get(key);
      if (game && !members.has(key)) {
        games.push(game);
        members.add(key);
      }
    }
    groups.push({ id, title, mode, members, games: games.sort(byName), ...extra });
  }
  collect('favorites', 'Favorites', 'favorites', favorites);
  for (const provider of data.providers) {
    const excluded = new Set(data.excluded[provider.id] ?? []);
    collect(
      provider.id,
      provider.title,
      'provider',
      provider.eligible.filter((id) => !excluded.has(id)),
      { eligible: new Set(provider.eligible), ...(provider.extension && { extension: provider.extension }) },
    );
  }
  for (const entry of data.collections) {
    if (entry.mode === 'manual') collect(entry.id, entry.title, entry.mode, entry.members);
    else
      collect(
        entry.id,
        entry.title,
        entry.mode,
        all.filter(predicate(entry.filter, favorites, data.lastPlayed, journals)).map((g) => g.id),
        { filter: entry.filter },
      );
  }
  return { all, editionLabels, groups, favorites, byId, lastPlayed: data.lastPlayed, journals };
}

export type LibraryIndex = ReturnType<typeof indexLibrary>;
export type LibraryScope = Pick<LibraryIndex, 'all' | 'byId' | 'groups' | 'editionLabels'>;

/** Project collection counts, covers and shortcuts without changing shared membership or copy labels. */
export function scopeLibrary(index: LibraryIndex, includesGame: (game: Instance) => boolean): LibraryScope {
  const all = index.all.filter(includesGame);
  if (all.length === index.all.length) return index;
  const byId = new Map(all.map((game) => [game.id, game]));
  const groups = index.groups.map((group) => {
    const games = group.games.filter((game) => byId.has(game.id));
    return {
      ...group,
      games,
      members: new Set(games.map((game) => game.id)),
      ...(group.eligible && { eligible: group.eligible.intersection(byId) }),
    };
  });
  return { all, byId, groups, editionLabels: index.editionLabels };
}

export function railGroups(index: LibraryScope, grouping: Grouping, matched: Instance[], filtered: boolean) {
  const visible = new Set(matched.map((game) => game.id));
  const rows: RailGroup[] = [];
  if (grouping === 'collection') {
    const grouped = new Set<string>();
    for (const group of index.groups) {
      const games = group.games.filter((game) => visible.has(game.id));
      if (filtered && !games.length) continue;
      for (const game of games) grouped.add(game.id);
      rows.push({ id: group.id, title: group.title, games, collection: group });
    }
    const loose = matched.filter((game) => !grouped.has(game.id));
    if (loose.length) rows.push({ id: 'ungrouped', title: 'Uncategorized', games: loose });
  } else if (grouping === 'kind') {
    for (const [id, title] of Object.entries(kinds)) {
      const games = matched.filter((game) => game.kind === id);
      if (games.length) rows.push({ id, title, games });
    }
  } else if (matched.length) rows.push({ id: 'all', title: 'Games', games: matched });
  return rows;
}

/** Resolve one source for the current installation even when it belongs to several collections. */
export function initialRailGroup(rows: readonly RailGroup[], groupId?: string, active?: string) {
  const current = groupId && rows.find((row) => row.id === groupId);
  if (current && (!active || current.collection?.members.has(active))) return current.id;
  const source = active && rows.find((row) => row.games.some((game) => game.id === active));
  if (source) return source.id;
  return rows.find((row) => row.games.length)?.id;
}
