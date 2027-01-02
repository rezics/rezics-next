import {
  bundledPluginManifests,
  isInstallPlatform,
  type InstallPlatform,
  visualNovelJournalStatuses,
  libraryLimits as limits,
  type GameLibrary,
  type LibraryChange,
  type LibraryPreferences,
  type LibraryProvider,
  type PlayerCollection,
  type WorkbenchState,
} from '@rezics/launcher-contract';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import * as v from 'valibot';
import { executableKey, matchGame } from './extensions/game-evidence.ts';
import { readBounded, revisionOf } from './extensions/registry.ts';
import { instanceView, type Instances, type LocalInstance, type StoredInstance } from './instances.ts';
import type { InstallationIssue } from '@rezics/launcher-contract';
import { fileInfo, Locks, writeJson } from './storage.ts';

const gameId = v.pipe(v.string(), v.regex(/^game-[a-zA-Z0-9_-]{1,115}$/u));
const customId = v.pipe(v.string(), v.regex(/^collection-[0-9a-f-]{36}$/u));
const target = v.pipe(v.string(), v.maxLength(150), v.regex(/^[a-z][\w-]*\.[a-z][\w-]*(\/[a-z][\w-]*)?$/u));
const title = v.pipe(
  v.string(),
  v.trim(),
  v.minLength(1),
  v.maxLength(limits.title),
  v.regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+$/u),
);
const unique = (entries: string[]) => new Set(entries).size === entries.length;
const filter = v.strictObject({
  query: v.optional(v.pipe(v.string(), v.maxLength(limits.query), v.trim())),
  kinds: v.optional(
    v.pipe(
      v.array(v.picklist(['minecraft', 'local', 'visual-novel'])),
      v.maxLength(3),
      v.check((list) => unique(list)),
    ),
  ),
  loaders: v.optional(
    v.pipe(
      v.array(v.picklist(['vanilla', 'fabric', 'forge', 'neoforge'])),
      v.maxLength(4),
      v.check((list) => unique(list)),
    ),
  ),
  setup: v.optional(
    v.pipe(
      v.array(v.picklist(['installed', 'unprepared'])),
      v.maxLength(2),
      v.check((list) => unique(list)),
    ),
  ),
  installPlatforms: v.optional(
    v.pipe(
      v.array(v.custom<InstallPlatform>(isInstallPlatform)),
      v.maxLength(limits.installPlatforms),
      v.check((list) => unique(list)),
    ),
  ),
  history: v.optional(
    v.pipe(
      v.array(v.picklist(['played', 'unplayed'])),
      v.maxLength(2),
      v.check((list) => unique(list)),
    ),
  ),
  reading: v.optional(
    v.pipe(
      v.array(v.picklist(visualNovelJournalStatuses)),
      v.maxLength(visualNovelJournalStatuses.length),
      v.check((list) => unique(list)),
    ),
  ),
  favorite: v.optional(v.boolean()),
  linked: v.optional(v.boolean()),
  openSource: v.optional(v.boolean()),
});
const members = v.pipe(
  v.array(gameId),
  v.maxLength(limits.memberships),
  v.check((list) => unique(list)),
);
const preferences = v.strictObject({
  collections: v.pipe(
    v.array(
      v.variant('mode', [
        v.strictObject({ id: customId, title, mode: v.literal('manual'), members }),
        v.strictObject({ id: customId, title, mode: v.literal('dynamic'), filter }),
      ]),
    ),
    v.maxLength(limits.collections),
    v.check((list) => unique(list.map(({ id }) => id))),
  ),
  favorites: members,
  excluded: v.record(target, members),
  lastPlayed: v.record(gameId, v.pipe(v.number(), v.safeInteger(), v.minValue(0))),
});
const revision = v.pipe(v.string(), v.regex(/^[\da-f]{64}$/u));
const batch = v.pipe(
  v.array(gameId),
  v.minLength(1),
  v.maxLength(limits.batch),
  v.check((list) => unique(list)),
);
const edit = v.variant('action', [
  v.strictObject({
    action: v.literal('create'),
    revision,
    title,
    filter: v.optional(filter),
    instanceIds: v.optional(batch),
  }),
  v.strictObject({ action: v.literal('rename'), revision, id: customId, title }),
  v.strictObject({ action: v.literal('filter'), revision, id: customId, filter }),
  v.strictObject({ action: v.literal('delete'), revision, id: customId }),
  v.strictObject({
    action: v.literal('membership'),
    revision,
    id: v.union([customId, v.literal('favorites'), target]),
    instanceIds: batch,
    include: v.boolean(),
  }),
]);

function checkSize(data: LibraryPreferences) {
  const count =
    data.favorites.length +
    data.collections.reduce((sum, entry) => sum + (entry.mode === 'manual' ? entry.members.length : 0), 0) +
    Object.values(data.excluded).reduce((sum, list) => sum + list.length, 0);
  if (
    data.collections.length > limits.collections ||
    count > limits.memberships ||
    Buffer.byteLength(JSON.stringify(data)) > limits.bytes
  ) {
    throw new Error('This library has reached its collection limit. Remove an unused collection or a few memberships.');
  }
}

async function libraryProviders(records: StoredInstance[], profile: string, state?: WorkbenchState) {
  const providers: LibraryProvider[] = [];
  const byName = new Map<string, LocalInstance[]>();
  for (const entry of records) {
    if (entry.kind === 'minecraft') continue;
    const name = executableKey(entry.executable);
    const matches = byName.get(name) ?? [];
    matches.push(entry);
    byName.set(name, matches);
  }
  for (const plugin of Object.values(bundledPluginManifests)) {
    if (!('collection' in plugin)) continue;
    providers.push({
      ...plugin.collection,
      eligible: records.filter((record) => record.kind === plugin.instanceKind).map((r) => r.id),
    });
  }
  if (state && !state.safeMode) {
    for (const { enabled, manifest, dependencyPlan } of state.extensions) {
      if (!enabled || dependencyPlan?.blocked) continue;
      for (const game of manifest.contributes.games ?? []) {
        if (!game.collection) continue;
        const eligible = [];
        for (const entry of byName.get(executableKey(game.executable)) ?? []) {
          if (await matchGame(entry, game, profile)) eligible.push(entry.id);
        }
        providers.push({
          id: manifest.id + '/' + game.id,
          extension: manifest.id,
          title: game.title,
          eligible,
        });
      }
    }
  }
  return providers;
}

function apply(
  data: LibraryPreferences,
  change: LibraryChange,
  records: StoredInstance[],
  providers: LibraryProvider[],
) {
  const entry = 'id' in change ? data.collections.find((c) => c.id === change.id) : undefined;
  if ('title' in change) {
    const names = [
      'Favorites',
      ...providers.map((p) => p.title),
      ...data.collections.filter((c) => c !== entry).map((c) => c.title),
    ];
    if (names.some((name) => name.toLowerCase() === change.title.toLowerCase()))
      throw new Error('Choose a different collection name.');
  }
  if (change.action === 'create') {
    const id = 'collection-' + randomUUID();
    if (change.instanceIds) {
      const active = new Set(records.map((game) => game.id));
      if (change.filter || !change.instanceIds.every((id) => active.has(id)))
        throw new Error('Choose active games for a manual collection.');
    }
    data.collections.push(
      change.filter
        ? { id, title: change.title, mode: 'dynamic', filter: change.filter }
        : { id, title: change.title, mode: 'manual', members: change.instanceIds ?? [] },
    );
  } else if (change.action === 'membership') {
    const provider = providers.find((p) => p.id === change.id);
    const eligible = new Set(provider ? provider.eligible : records.map((record) => record.id));
    if (!change.instanceIds.every((id) => eligible.has(id)))
      throw new Error('Choose active games supported by this collection.');
    const merge = (existing: string[], include: boolean) => {
      const ids = new Set(existing);
      for (const id of change.instanceIds) include ? ids.add(id) : ids.delete(id);
      return [...ids];
    };
    if (provider) {
      const next = merge(data.excluded[provider.id] ?? [], !change.include);
      if (next.length) data.excluded[provider.id] = next;
      else delete data.excluded[provider.id];
    } else if (change.id === 'favorites') data.favorites = merge(data.favorites, change.include);
    else if (entry?.mode === 'manual') entry.members = merge(entry.members, change.include);
    else throw new Error('Choose a manual collection. Dynamic collections follow their filters.');
  } else if (!entry) throw new Error('This collection is no longer available.');
  else if (change.action === 'delete') data.collections = data.collections.filter((c) => c !== entry);
  else if (change.action === 'rename') entry.title = change.title;
  else if (entry.mode === 'dynamic') entry.filter = change.filter;
  else throw new Error('Choose a dynamic collection to edit filters.');
}

function defaults(): LibraryPreferences {
  return { collections: [], favorites: [], excluded: {}, lastPlayed: {} };
}

export class GameLibraryStore {
  private readonly path: string;
  private readonly lane = new Locks();

  constructor(
    private readonly root: string,
    private readonly instances: Pick<Instances, 'activeRecords'>,
    private readonly workbench: { list(): Promise<WorkbenchState> },
  ) {
    this.path = join(root, 'game-library.json');
  }

  private async read() {
    if (!(await fileInfo(this.path))) return defaults();
    const bytes = await readBounded(this.path, limits.bytes);
    const current = v.parse(preferences, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)));
    checkSize(current);
    return current;
  }

  private async snapshot(change?: unknown, signal?: AbortSignal): Promise<GameLibrary> {
    const damaged: InstallationIssue[] = [];
    const [records, state] = await Promise.all([
      this.instances.activeRecords(damaged),
      this.workbench.list().catch(() => undefined),
    ]);
    const providers = await libraryProviders(records, this.root, state);
    let issue: string | undefined;
    const data = await this.read().catch(() => {
      issue =
        'Collections could not be read. Your games are available. Check game-library.json in the Library profile before editing.';
      return defaults();
    });
    if (change !== undefined) {
      if (issue) throw new Error(issue);
      const parsed = v.safeParse(edit, change);
      if (!parsed.success) throw new Error('Check the collection name, filters and chosen games.');
      if (revisionOf(data) !== parsed.output.revision)
        throw new Error('The library changed. Review your selection and try again.');
      apply(data, parsed.output, records, providers);
      checkSize(data);
      signal?.throwIfAborted();
      await writeJson(this.path, data);
    }
    return {
      ...data,
      providers,
      revision: revisionOf(data),
      instances: records.map(instanceView),
      ...(damaged.length && { damaged }),
      ...(issue && { issue }),
    };
  }

  list() {
    return this.lane.run('library', () => this.snapshot());
  }

  edit(change: unknown, signal?: AbortSignal) {
    if (change === undefined) throw new Error('Choose a library change.');
    return this.lane.run('library', () => this.snapshot(change, signal));
  }

  // A reviewed transfer replaces one complete collection in a single local revision.
  importCollection(collection: PlayerCollection, revision: string, signal: AbortSignal) {
    return this.lane.run(
      'library',
      async () => {
        const data = await this.snapshot();
        if (data.issue || data.revision !== revision) throw new Error('Review the current library first.');
        const { collections, favorites, excluded, lastPlayed } = data;
        const active = new Set(data.instances.map((entry) => entry.id));
        if (collection.mode === 'manual' && collection.members.some((id) => !active.has(id)))
          throw new Error('Link every member to an installed game first.');
        const others = collections.filter((row) => row.id !== collection.id);
        const names = ['Favorites', ...data.providers.map((p) => p.title), ...others.map((row) => row.title)];
        if (names.some((name) => name.toLowerCase() === collection.title.trim().toLowerCase()))
          throw new Error('Choose a different collection name.');
        const index = collections.findIndex((row) => row.id === collection.id);
        collections[index === -1 ? collections.length : index] = collection;
        const next = v.parse(preferences, { collections, favorites, excluded, lastPlayed });
        checkSize(next);
        signal.throwIfAborted();
        await writeJson(this.path, next);
      },
      signal,
    );
  }

  recordLaunch(id: string, started: number) {
    return this.lane.run('library', async () => {
      const prefs = await this.read();
      prefs.lastPlayed[v.parse(gameId, id)] = started;
      checkSize(prefs);
      await writeJson(this.path, prefs);
    });
  }
}
