import type { GameUpdateChannel, OpenSourceReplacement } from '@rezics/launcher-contract';
import type { DesktopApi } from '../../shared/desktop';
import { libraryFor } from './library';
import { voyage, voyageReview } from './game-downloads';

export function installedVoyage(outcome: 'changed' | 'index' | 'running' | 'blocked' = 'changed'): Partial<DesktopApi> {
  let listener: Parameters<DesktopApi['onGameVerificationProgress']>[0] | undefined;
  let cancel: (() => void) | undefined;
  let repaired = false;
  const library = structuredClone(libraryFor('returning'));
  const installation = library.instances.find((entry) => entry.id === 'game-orchard')!;
  const { packageId, releaseId, version, artifact } = voyage;
  installation.name = voyage.title;
  delete installation.installSource;
  installation.openSource = { packageId, releaseId, version };
  let updateChannel: GameUpdateChannel = 'stable';
  let removing = false;
  const stable: OpenSourceReplacement = {
    id: 'voyage-june',
    version: '1.5.0',
    channel: 'stable',
    changes: 'Fixes dock arrivals after midnight.',
    publisher: 'Tidewater Studio',
    provenance: voyageReview(0).release.provenance,
    artifact: { ...artifact, sha256: '3'.repeat(64) },
  };
  const test: OpenSourceReplacement = {
    ...stable,
    id: 'voyage-july',
    version: '2.0.0',
    channel: 'test',
    changes: 'Tests the ice channel route.',
    artifact: { ...artifact, sha256: '4'.repeat(64) },
  };
  const originals = library.instances.slice();
  const archive = new Set<string>();
  let reviewed: import('@rezics/launcher-contract').GameStorageReview | undefined;
  let location = '/Games/Voyage';
  function refreshLibrary() {
    library.instances = originals.filter((instance) => !archive.has(instance.id));
  }
  return {
    readGameLibrary: async () => structuredClone(library),
    onGameVerificationProgress(listenerFn) {
      listener = listenerFn;
      return () => {
        listener = undefined;
      };
    },
    async cancelGameVerification() {
      cancel?.();
    },
    async verifyOpenSourceGame(instanceId, attempt) {
      listener?.(attempt, { phase: 'files', checked: 1835, total: 2600, problems: 2 });
      if (outcome === 'running')
        return new Promise<null>((resolve) => {
          cancel = () => resolve(null);
        });
      const base = {
        instanceId,
        version,
        releaseId,
        packageId,
        artifact,
        checked: 2600,
        missing: 0,
        changed: 0,
        blocked: 0,
        examples: [],
        index: 'verified' as const,
        recovery: 'verified' as const,
      };
      if (repaired) return { ...base, next: 'none' };
      if (outcome === 'index')
        return { ...base, checked: 0, index: 'changed', recovery: 'missing', next: 'repair-online' };
      if (outcome === 'blocked')
        return {
          ...base,
          blocked: 1,
          next: 'check-access',
          examples: [{ path: 'music/harbor.ogg', status: 'blocked' }],
        };
      return {
        ...base,
        missing: 1,
        changed: 2,
        next: 'repair-local',
        examples: [
          { path: 'maps/outer-islands/western-reef.dat', status: 'missing' },
          { path: 'textures/harbor.dds', status: 'changed' },
          { path: 'locale/zh-Hant/messages.json', status: 'changed' },
        ],
      };
    },
    async repairOpenSourceGame() {
      repaired = true;
      return installation;
    },
    async reviewGameStorage(instanceId, action) {
      const game = originals.find((item) => item.id === instanceId)!;
      return (reviewed = {
        instanceId,
        title: game.name,
        action,
        revision: '5'.repeat(64),
        source: action === 'unlink' ? '/Steam/steamapps/common/Harbor Pilot/play.exe' : location,
        allocatedBytes: action === 'unlink' || action === 'export' ? 0 : artifact.size * 2,
        ...(action === 'export' && {
          destination: '/Volumes/Arcade/REZICS Transfers/' + instanceId,
          copyBytes: artifact.size + (artifact.payload?.size ?? 0),
        }),
        ...(action === 'move' && {
          destination: '/Volumes/Arcade/REZICS Games/' + instanceId,
          copyBytes: artifact.size * 2 + 123456,
        }),
      });
    },
    async applyGameStorage() {
      if (!reviewed || reviewed.action === 'export') return;
      if (reviewed.destination) {
        location = reviewed.destination;
        return;
      }
      const game = originals.find((item) => item.id === reviewed!.instanceId)!;
      game.removed = reviewed.action === 'unlink' ? 'unlinked' : 'uninstalled';
      archive.add(game.id);
      refreshLibrary();
    },
    async listArchivedInstances() {
      return originals.filter((item) => archive.has(item.id)).map((game) => ({ ...game, kind: 'local' as const }));
    },
    async setLocalGameArchived(id, archived) {
      const game = originals.find((item) => item.id === id)!;
      if (archived) archive.add(id);
      else {
        archive.delete(id);
        delete game.removed;
      }
      refreshLibrary();
      return { status: archived ? 'archived' : 'restored', instance: game };
    },
    async readInstalledOpenSourceRelease() {
      const recommended = updateChannel === 'test' ? test : stable;
      return {
        status: 'published',
        installed: { packageId, releaseId, version, artifact },
        updateChannel,
        ...((updateChannel === 'stable' || updateChannel === 'test') && {
          recommendation: { releaseId: recommended.id, notes: '' },
        }),
        replacements: { items: updateChannel === 'test' ? [test, stable] : [stable], nextCursor: null },
      };
    },
    async setGameUpdateChannel(_, lane) {
      updateChannel = lane;
    },
    async reviewOpenSourceRelease(ref) {
      if (ref.releaseId === releaseId)
        return {
          ...voyageReview(0),
          ...(archive.has(installation.id) && {
            local: installation.removed === 'uninstalled' ? ('uninstalled' as const) : ('archived' as const),
          }),
        };
      const candidate = ref.releaseId === stable.id ? stable : test;
      const review = voyageReview(0, {
        ...voyage,
        artifact: candidate.artifact,
        releaseId: ref.releaseId,
        version: candidate.version,
      });
      return { ...review, release: { ...review.release, ...candidate } };
    },
    async installOpenSourceRelease() {
      throw new Error('Download interrupted. The installed game remains available.');
    },
  };
}
