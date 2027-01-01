import type { GameUpdateChannel, OpenSourceReplacement } from '@rezics/launcher-contract';
import type { DesktopApi } from '../../shared/desktop';
import { libraryFor } from './library';
import { voyage, voyageReview } from './game-downloads';

export function installedVoyage(): Partial<DesktopApi> {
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
