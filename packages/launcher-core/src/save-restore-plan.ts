import {
  isVisualNovelSaveRoot,
  type RestorePreview,
  type SharedSaveLocation,
  type VisualNovelRestoreChoice,
} from '@rezics/launcher-contract';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { LocalSaveGuard } from './local-cloud-save.ts';
import { pathOverlaps, pathContains, type Instances } from './instances.ts';
import type { SnapshotRecord } from './save-bundles.ts';
import { restoreDirectory } from './save-restore-journal.ts';
import { hashSaveTree, matchesSaveTree, type SnapshotRoot } from './save-tree.ts';
import type { SaveRoot } from './saves.ts';
import { pathnameId } from './storage.ts';

export const restoreReviewChanged =
  'The save destinations changed or the reviewed contents no longer match. Preview this backup again before restoring.';

type Route = { saved: SnapshotRoot; target: SaveRoot };
type RestorePlan = { routes: Route[]; complete: boolean; visualNovel?: RestorePreview['visualNovel'] };
type DirectoryIdentity = Awaited<ReturnType<typeof restoreDirectory>>;
export type SaveRegistrations = { instances: Pick<Instances, 'localGameLocations' | 'saveRoots'>; instanceId: string };

export async function sharedDestinations(routes: Route[], registrations?: SaveRegistrations) {
  const result = new Map<string, SharedSaveLocation[]>();
  if (!registrations || !routes.length) return result;
  const { instances, instanceId } = registrations;
  const games = await instances.localGameLocations();
  games.sort((a, b) => a.id.localeCompare(b.id));
  for (const game of games) {
    if (routes.some(({ target }) => pathContains(target.path, game.executable))) {
      throw new Error(
        'The restore would replace a registered game executable. Choose a separate save folder in Settings.',
      );
    }
    const { id, name, installSource, archived } = game;
    if (id === instanceId && !archived) continue;
    const roots = await instances.saveRoots(game);
    for (const { target } of routes) {
      for (const { path } of roots) {
        if (!pathOverlaps(target.path, path)) continue;
        const shared = result.get(target.id) ?? [];
        shared.push({ id, name, path, ...(installSource && { installSource }), ...(archived && { archived }) });
        result.set(target.id, shared);
      }
    }
  }
  return result;
}

type CheckedRoute = Route & {
  before: DirectoryIdentity;
  parent: DirectoryIdentity;
  current?: Awaited<ReturnType<typeof hashSaveTree>>;
};

// Compare local destinations without retaining old absolute paths in the backup.
export function saveLocationDigest(path: string) {
  return createHash('sha256').update(resolve(path)).digest('hex');
}

export function planSaveRestore(
  record: SnapshotRecord,
  roots: SaveRoot[],
  visualNovel: boolean,
  choices?: VisualNovelRestoreChoice[],
): RestorePlan {
  const sources = new Map(record.roots.map((root) => [root.id, root]));
  if (!sources.size || sources.size > 8 || sources.size !== record.roots.length) {
    throw new Error('The backup has invalid save locations.');
  }
  if (choices !== undefined && !visualNovel) throw new Error('Choose a visual novel to change restore destinations.');

  if (!visualNovel) {
    const routes = record.roots.map((saved) => {
      const target = roots.find(({ id }) => id === saved.id);
      if (!target) throw new Error('A save location from this snapshot is unavailable.');
      return { saved, target };
    });
    return { routes, complete: true };
  }

  const available = roots.flatMap(({ id, path }) => (isVisualNovelSaveRoot(id) ? [{ id, path }] : []));
  const availableById = new Map(available.map((root) => [root.id, root]));
  const savedRoots = record.roots.map(({ id, files, bytes, locationDigest }) => {
    if (!isVisualNovelSaveRoot(id)) throw new Error('This backup has unsupported visual novel save locations.');
    const matching = availableById.get(id);
    const moved = matching && locationDigest && locationDigest !== saveLocationDigest(matching.path);
    return { id, files, bytes, ...(moved && { changedLocation: true as const }) };
  });
  const chosen =
    choices ??
    savedRoots.flatMap(({ id, changedLocation }) =>
      !changedLocation && availableById.has(id) ? [{ sourceId: id, targetId: id }] : [],
    );
  const selected = new Map<VisualNovelRestoreChoice['sourceId'], VisualNovelRestoreChoice['targetId']>();
  const used = new Set<VisualNovelRestoreChoice['sourceId']>();
  for (const { sourceId, targetId } of chosen) {
    if (!sources.has(sourceId) || selected.has(sourceId) || (targetId !== null && !availableById.has(targetId))) {
      throw new Error(restoreReviewChanged);
    }
    if (targetId !== null) {
      if (used.has(targetId)) throw new Error('Choose a different destination for each backup folder.');
      used.add(targetId);
    }
    selected.set(sourceId, targetId);
  }
  const routes = savedRoots.flatMap(({ id }) => {
    const targetId = selected.get(id);
    return targetId ? [{ saved: sources.get(id)!, target: availableById.get(targetId)! }] : [];
  });
  return {
    routes,
    complete: selected.size === savedRoots.length && routes.length > 0,
    visualNovel: { sources: savedRoots, destinations: available, choices: chosen },
  };
}

export async function inspectRestoreTargets(
  snapshotId: string,
  routes: Route[],
  snapshotDirectory?: string,
  localImport = false,
  registrations?: SaveRegistrations,
) {
  const shared = await sharedDestinations(routes, registrations);
  const checked: CheckedRoute[] = [];
  for (const { saved, target } of routes) {
    const path = resolve(target.path);
    if (path === dirname(path) || checked.some((route) => pathOverlaps(route.target.path, path))) {
      throw new Error('The backup has invalid save locations.');
    }
    const [before, parent] = await Promise.all([restoreDirectory(path), restoreDirectory(dirname(path))]);
    if (target.id === 'selected' && !parent)
      throw new Error(
        'The save folder’s parent folder is missing. Reconnect the drive or choose a new save folder in Settings.',
      );
    // A review binds the live contents and any backup without a recorded digest.
    const current =
      before && snapshotDirectory
        ? await hashSaveTree(path, localImport ? new LocalSaveGuard() : undefined)
        : undefined;
    let replacement = saved;
    if (snapshotDirectory && saved.sha256 === undefined) {
      const inspected = await hashSaveTree(join(snapshotDirectory, pathnameId(saved.id)));
      if (!matchesSaveTree(saved, inspected)) throw new Error('This backup is damaged. Choose another backup.');
      replacement = { ...saved, sha256: inspected.sha256 };
    }
    checked.push({ saved: replacement, target: { id: target.id, path }, before, parent, ...(current && { current }) });
  }
  const revision = createHash('sha256')
    .update(JSON.stringify({ snapshotId, checked, shared: [...shared] }))
    .digest('hex');
  return { checked, revision, shared };
}
