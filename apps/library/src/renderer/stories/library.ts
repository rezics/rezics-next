import {
  minecraftPlugin,
  visualNovelPlugin,
  type GameLibrary,
  type Instance,
  type LibraryEdit,
  type VisualNovelJournal,
  type VisualNovelJournalDesktopApi,
} from '@rezics/launcher-contract';

export const nightTrain: Instance = {
  id: 'game-night-train',
  kind: 'visual-novel',
  name: 'Night Train',
  installSource: { platform: 'standalone' },
  subjectId: '6b390000-428a-435d-b7f3-42fed295df16',
};

const installed: Instance[] = [
  nightTrain,
  { id: 'game-bell', kind: 'visual-novel', name: 'After the Last Bell' },
  { id: 'game-letters', kind: 'visual-novel', name: 'Letters from the Coast' },
  {
    id: 'game-harbor',
    kind: 'local',
    name: 'Harbor Pilot',
    installSource: { platform: 'steam', steamAppId: '12345' },
  },
  {
    id: 'game-orchard',
    kind: 'local',
    name: 'Apricot Orchard',
    installSource: { platform: 'custom', platformId: '018943aa-abcd-4abc-9abc-0123456789ad', title: 'Harbour' },
  },
  { id: 'game-satellites', kind: 'local', name: 'Borrowed Satellites' },
  { id: 'game-kites', kind: 'local', name: 'Kite Festival' },
  { id: 'game-summit', kind: 'local', name: 'Summit Express' },
  { id: 'game-map', kind: 'local', name: 'The Cartographer’s Workshop — A Field Guide to Impossible Islands' },
  { id: 'game-snow', kind: 'visual-novel', name: '雪の降る駅' },
  {
    id: 'game-river',
    kind: 'minecraft',
    name: 'River valley · Friends server',
    minecraft: { version: '1.21.1', loader: 'fabric', fabricVersion: '0.16.10', prepared: true },
  },
  {
    id: 'game-cabin',
    kind: 'minecraft',
    name: 'Cabin build',
    minecraft: { version: '1.21.4', loader: 'vanilla', prepared: false },
  },
];

export type Profile =
  | 'welcome'
  | 'empty'
  | 'single'
  | 'returning'
  | 'mixed'
  | 'large'
  | 'copies'
  | 'playing'
  | 'game-links'
  | 'steam-changed'
  | 'mod-profiles'
  | 'mod-recovery';

export function libraryFor(profile: Profile): GameLibrary {
  const instances =
    profile === 'empty' || profile === 'welcome'
      ? []
      : profile === 'single'
        ? [nightTrain]
        : profile === 'mixed'
          ? installed.filter((game) =>
              ['game-orchard', 'game-night-train', 'game-cabin', 'game-harbor'].includes(game.id),
            )
          : [...installed];
  if (profile === 'copies' || profile === 'steam-changed')
    instances.push({ ...nightTrain, id: 'game-night-train-archive' });
  if (profile === 'copies') {
    const pilot = { kind: 'local', name: 'Harbor Pilot' } as const;
    instances.push(
      { ...pilot, id: 'game-harbor-north', installSource: { platform: 'steam', steamAppId: '12345' } },
      { ...pilot, id: 'game-harbor-south', installSource: { platform: 'steam', steamAppId: '54321' } },
      { ...pilot, id: 'game-harbor-west', installSource: { platform: 'gog' } },
    );
  }
  if (profile === 'large') {
    const places = ['Coast', 'Canyon', 'Caverns', 'Lake', 'Desert', 'Rainforest', 'Glacier'];
    for (const place of places) {
      for (let day = 1; day <= 8; day++) {
        instances.push({
          id: 'game-expedition-' + place.toLowerCase() + '-' + day,
          name: 'Expedition · ' + place + ' · Day ' + day,
          kind: 'minecraft',
          minecraft: { version: '1.21.4', loader: 'vanilla', prepared: true },
        });
      }
    }
  }
  return {
    instances,
    revision: '1',
    providers: [visualNovelPlugin, minecraftPlugin].map(({ collection, instanceKind }) => ({
      ...collection,
      eligible: instances.filter((game) => game.kind === instanceKind).map((game) => game.id),
    })),
    favorites:
      instances.length > 1
        ? [nightTrain.id, 'game-harbor', 'game-river'].filter((id) => instances.some((game) => game.id === id))
        : [],
    lastPlayed:
      instances.length > 1 ? { [nightTrain.id]: Date.UTC(2026, 4, 12), 'game-harbor': Date.UTC(2026, 3, 1) } : {},
    excluded: {},
    collections:
      instances.length > 1
        ? [
            {
              id: 'collection-6b390000-428a-435d-b7f3-42fed295df17',
              title: 'Weekend with friends',
              mode: 'manual',
              members:
                profile === 'mixed' ? ['game-orchard', 'game-harbor'] : ['game-river', 'game-kites', 'game-satellites'],
            },
            {
              id: 'collection-6b390000-428a-435d-b7f3-42fed295df18',
              title: 'Still to try',
              mode: 'dynamic',
              filter: { history: ['unplayed'], setup: ['installed'] },
            },
          ]
        : [],
  };
}

export function editLibrary(library: GameLibrary, change: LibraryEdit) {
  if (change.revision !== library.revision) throw new Error('The library has changed. Try again.');
  const next = structuredClone(library);
  next.revision = String(Number(library.revision) + 1);
  const target = 'id' in change && next.collections.find((item) => item.id === change.id);
  if (change.action === 'create') {
    const id = 'collection-' + crypto.randomUUID();
    const title = change.title.trim();
    next.collections.push(
      change.filter
        ? { id, title, mode: 'dynamic', filter: change.filter }
        : { id, title, mode: 'manual', members: change.instanceIds ?? [] },
    );
  } else if (change.action === 'membership') {
    const update = (ids: string[], include: boolean) => {
      const members = new Set(ids);
      for (const id of change.instanceIds) include ? members.add(id) : members.delete(id);
      return [...members];
    };
    if (change.id === 'favorites') next.favorites = update(next.favorites, change.include);
    else if (target && target.mode === 'manual') target.members = update(target.members, change.include);
    else if (next.providers.some((provider) => provider.id === change.id)) {
      next.excluded[change.id] = update(next.excluded[change.id] ?? [], !change.include);
    } else throw new Error('Choose a manual collection.');
  } else if (target) {
    if (change.action === 'delete') next.collections = next.collections.filter((item) => item !== target);
    else if (change.action === 'rename') target.title = change.title;
    else if (target.mode === 'dynamic') target.filter = change.filter;
  }
  return next;
}

export function journalsFor(
  library: GameLibrary | (() => GameLibrary),
  conflict: boolean,
): VisualNovelJournalDesktopApi {
  const journals = new Map<string, VisualNovelJournal & { updatedAt: string }>();
  const updatedAt = '2026-05-12T10:15:00Z';
  function includeImports() {
    for (const game of (typeof library === 'function' ? library() : library).instances) {
      if (journals.has(game.id)) continue;
      if (game.kind !== 'visual-novel') continue;
      const reading = game.id === nightTrain.id;
      journals.set(game.id, {
        instanceId: game.id,
        status: reading ? 'reading' : game.id === 'game-bell' ? 'completed' : 'plan',
        rating: reading ? 8 : null,
        notes: reading ? 'Return to the platform before Mira boards the last carriage.' : '',
        routes: reading
          ? [
              { name: 'Mira at the station', completed: true },
              { name: 'The signal keeper', completed: false },
              { name: 'Dawn at the coast', completed: false },
            ]
          : [],
        revision: '1',
        updatedAt,
      });
    }
  }
  function read(id: string) {
    includeImports();
    const journal = journals.get(id);
    if (!journal) throw new Error('This novel is no longer installed.');
    return journal;
  }
  return {
    async listVisualNovelJournals() {
      includeImports();
      return [...journals.values()].map(({ instanceId, status, rating, routes, updatedAt }) => ({
        instanceId,
        status,
        rating,
        totalRoutes: routes.length,
        completedRoutes: routes.filter((route) => route.completed).length,
        updatedAt,
      }));
    },
    async readVisualNovelJournal(id) {
      return read(id);
    },
    async updateVisualNovelJournal(id, draft, revision) {
      if (conflict) {
        conflict = false;
        journals.set(id, { ...read(id), rating: 9, revision: '2' });
      }
      if (revision !== read(id).revision) throw new Error('The journal changed. Reload before saving.');
      const saved = {
        ...draft,
        instanceId: id,
        updatedAt: '2026-05-13T14:00:00Z',
        revision: String(Number(revision) + 1),
      };
      journals.set(id, saved);
      return saved;
    },
    async importVisualNovelJournal() {
      return null;
    },
    async exportVisualNovelJournal() {
      return false;
    },
  };
}
