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
  return {
    readGameLibrary: async () => structuredClone(library),
    async reviewGameStorage(instanceId, action) {
      removing = action === 'uninstall';
      return {
        instanceId,
        title: installation.name,
        action,
        revision: '5'.repeat(64),
        source: '/Games/Voyage',
        ...(action === 'export' && {
          destination: '/Volumes/Arcade/REZICS Transfers/' + instanceId,
          copyBytes: artifact.size + (artifact.payload?.size ?? 0),
        }),
        allocatedBytes: artifact.size * 2,
        ...(action === 'move' && {
          destination: '/Volumes/Arcade/REZICS Games/' + instanceId,
          copyBytes: artifact.size * 2 + 123456,
        }),
      };
    },
    async applyGameStorage() {
      if (!removing) return;
      installation.removed = 'uninstalled';
      library.instances = library.instances.filter((i) => i.id !== installation.id);
    },
    async listArchivedInstances() {
      return installation.removed ? [{ ...installation, kind: 'local' as const }] : [];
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
      if (ref.releaseId === releaseId) return { ...voyageReview(0), local: 'uninstalled' };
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
