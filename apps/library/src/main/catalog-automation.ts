import { gameCommands } from './game-automation';
import { gameChannels } from '@rezics/launcher-contract';
import type { RegisteredAutomationHandler } from './automation-types';
import {
  catalogKind,
  optionalText,
  overlayPackageIds,
  packageEnabled,
  record,
  releaseReference,
  reviewRevision,
  text,
} from './rpc-values';

export const catalogCommands = {
  ...gameCommands,
  'search-rezics-packages': {
    input: 'json',
    async run(core, argument) {
      const { kind, query, cursor } = record(argument);
      return {
        value: await core.listPackages(catalogKind(kind), optionalText(query, 120), optionalText(cursor, 4096)),
      };
    },
  },
  'rezics-package-releases': {
    input: 'json',
    async run(core, argument) {
      const { packageId, cursor } = record(argument);
      return { value: await core.listReleases(text(packageId), optionalText(cursor, 4096)) };
    },
  },
  'installed-game-releases': {
    input: 'json',
    description:
      'Check the installed release, its update channel and a page of compatible versions. Pass instanceId and optional cursor.',
    async run(core, argument) {
      const { instanceId, cursor } = record(argument);
      return { value: await core.readInstalledOpenSourceRelease(text(instanceId), optionalText(cursor, 4096)) };
    },
  },
  'set-game-update-channel': {
    input: 'json',
    description: 'Set stable, preview, test or pinned for one installed copy. Changes suggestions only.',
    async run(core, argument) {
      const { instanceId, channel } = record(argument);
      const lane = [...gameChannels, 'pinned' as const].find((choice) => choice === channel);
      if (!lane) throw new Error('Choose a release channel.');
      await core.setGameUpdateChannel(text(instanceId), lane);
      return { value: { instanceId, channel: lane }, installedChanged: true };
    },
  },
  'review-open-source-release': {
    input: 'json',
    description: 'Review the exact release, compatible build, retained bytes and installation space.',
    async run(core, argument, signal) {
      return { value: await core.reviewOpenSourceRelease(releaseReference(record(argument)), signal) };
    },
  },
  'list-open-source-downloads': {
    input: 'json',
    description: 'List retained game downloads offline. Start with {} and pass nextCursor as cursor until null.',
    async run(core, argument) {
      const { cursor } = record(argument);
      return { value: await core.listOpenSourceDownloads(cursor === undefined ? undefined : text(cursor, 128)) };
    },
  },
  'discard-open-source-download': {
    input: 'json',
    description: 'Discard one retained download using its reviewed key and revision from list-open-source-downloads.',
    async run(core, argument, _signal, { tasks }) {
      const fields = record(argument);
      const key = reviewRevision(fields.key, 'download key');
      const revision = reviewRevision(fields.revision, 'retained download');
      await core.discardOpenSourceDownload(key, revision);
      tasks.gameDownloadsChanged();
      return { value: { key, revision, status: 'discarded' } };
    },
  },
  'install-open-source-release': {
    input: 'json',
    description:
      'Install or resume with packageId, releaseId and a confirmed review-open-source-release revision. Optional gameSourceFolder selects the exact exported game directory.',
    async run(core, argument, signal, { tasks }) {
      const fields = record(argument);
      const revision = reviewRevision(fields.revision, 'open-source release');
      const review = { ...releaseReference(fields), revision };
      const folder = fields.gameSourceFolder === undefined ? undefined : text(fields.gameSourceFolder, 32_767);
      const value = await tasks.installGame(
        (control) => core.installOpenSourceRelease(review, folder ? { ...control, gameSourceFolder: folder } : control),
        signal,
        review,
      );
      return { value, installedChanged: true };
    },
  },
  'repair-open-source-game': {
    input: 'text',
    argument: 'instance-id',
    description:
      'Replace publisher files with the pinned build after approval. Use verify-game-files for a read-only offline check.',
    async run(core, argument, signal, { tasks }) {
      const value = await tasks.repairGame(text(argument), core.repairOpenSourceGame, signal);
      return { value, installedChanged: true };
    },
  },
  'preview-rezics-package': {
    input: 'json',
    async run(core, argument, signal) {
      const fields = record(argument);
      return {
        value: await core.previewCatalogInstall(releaseReference(fields), optionalText(fields.instanceId), signal),
      };
    },
  },
  'install-rezics-package': {
    input: 'json',
    async run(core, argument, signal) {
      const fields = record(argument);
      const release = releaseReference(fields);
      const instanceId = optionalText(fields.instanceId);
      const revision = reviewRevision(fields.revision, 'package installation');
      await core.installReviewedCatalogPackage(release, { revision, ...(signal && { signal }) }, instanceId);
      const value = { ...release, instanceId, status: 'installed' };
      return instanceId ? { value, modFolderChanged: instanceId } : { value, extensionsChanged: true };
    },
  },
  'list-overlay-extensions': {
    input: 'none',
    run: async (core) => ({ value: await core.listOverlayExtensions() }),
  },
  'reorder-overlay-extensions': {
    input: 'json',
    description: 'Save a reviewed display order for the installed Overlay extensions.',
    async run(core, argument) {
      const { packageIds, orderRevision } = record(argument);
      const ids = overlayPackageIds(packageIds);
      await core.reorderOverlayExtensions(ids, reviewRevision(orderRevision, 'Overlay extension order'));
      return { value: { packageIds: ids, status: 'applied' }, extensionsChanged: true };
    },
  },
  'repair-overlay-extension': {
    input: 'json',
    async run(core, argument, signal) {
      const fields = record(argument);
      const packageId = text(fields.packageId);
      await core.repairOverlayExtension(
        packageId,
        reviewRevision(fields.revision, 'installed Overlay extension'),
        signal,
      );
      return { value: { packageId, status: 'repaired' }, extensionsChanged: true };
    },
  },
  'set-overlay-extension-enabled': {
    input: 'json',
    async run(core, argument) {
      const fields = record(argument);
      const packageId = text(fields.packageId);
      const enabled = packageEnabled(fields.enabled);
      await core.changeOverlayExtension(
        packageId,
        reviewRevision(fields.revision, 'installed Overlay extension'),
        enabled,
      );
      return { value: { packageId, enabled }, extensionsChanged: true };
    },
  },
  'uninstall-overlay-extension': {
    input: 'json',
    async run(core, argument) {
      const fields = record(argument);
      const packageId = text(fields.packageId);
      await core.changeOverlayExtension(
        packageId,
        reviewRevision(fields.revision, 'installed Overlay extension'),
        null,
      );
      return { value: { packageId, status: 'uninstalled' }, extensionsChanged: true };
    },
  },
} satisfies Record<string, RegisteredAutomationHandler>;
