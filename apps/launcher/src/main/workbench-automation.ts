import { packExtension, validateExtensionFile } from '@rezics/launcher-core';
import { isAbsolute, resolve } from 'node:path';
import type { RegisteredAutomationHandler } from './automation-types';
import { optionalText, record, reviewRevision, text } from './rpc-values';
import {
  extensionEdit,
  extensionSource,
  invocation,
  loaderSelection,
  modRequest,
  providerSave,
} from './workbench-values';

function request(argument: unknown) {
  const { base, batch } = record(argument);
  if (typeof base !== 'string' || !isAbsolute(base)) throw new Error('Supply an absolute working folder.');
  return { base, fields: record(batch) };
}

export const workbenchCommands = {
  'game-library': {
    input: 'none',
    description: 'Read installed games, provider collections, favorites and saved local filters.',
    run: async ({ library }) => ({ value: await library.list() }),
  },
  'edit-game-library': {
    input: 'json',
    description: 'Edit a local collection using the revision from game-library. Game files stay in place.',
    run: async ({ library }, argument) => ({ value: await library.edit(argument), installedChanged: true }),
  },
  'validate-extension': {
    input: 'path',
    argument: 'manifest',
    description: 'Validate a local extension without installing or executing it.',
    async run(_, argument) {
      const { manifest, source } = await validateExtensionFile(text(argument, 32767));
      return { value: { manifest, source } };
    },
  },
  'pack-extension': {
    input: 'json-with-base',
    description: 'Package a manifest as a new portable .rezext file.',
    async run(_, argument) {
      const { base, fields } = request(argument);
      return {
        value: await packExtension(
          resolve(base, text(fields.manifest, 32767)),
          resolve(base, text(fields.file, 32767)),
        ),
      };
    },
  },
  'list-extensions': {
    input: 'none',
    description: 'List installed workbench extensions, safe mode, favorites, issues and available repairs.',
    run: async ({ workbench }) => ({ value: await workbench.list() }),
  },
  'preview-extension': {
    input: 'json-with-base',
    description: 'Review an extension from a local file or public GitHub Release.',
    async run({ workbench }, argument, signal) {
      const { base, fields } = request(argument);
      return { value: await workbench.preview(extensionSource(fields.source, base), signal) };
    },
  },
  'install-extension': {
    input: 'json-with-base',
    description: 'Install or reload the exact reviewed extension.',
    async run({ workbench }, argument, signal) {
      const { base, fields } = request(argument);
      const source = extensionSource(fields.source, base);
      const revision = reviewRevision(fields.revision, 'extension');
      return { value: await workbench.install(source, revision, signal), extensionsChanged: true };
    },
  },
  'edit-extension': {
    input: 'json',
    description: 'Enable, disable, remove, configure, quarantine damage, change favorites or set safe mode.',
    async run({ workbench }, argument) {
      return { value: await workbench.edit(extensionEdit(argument)), extensionsChanged: true };
    },
  },
  'extension-context': {
    input: 'json',
    description:
      'Discover server lists in the library, and games, loaders, views and commands for the current context.',
    async run({ workbench }, argument) {
      return { value: await workbench.context(optionalText(record(argument).instanceId, 120)) };
    },
  },
  'run-extension-command': {
    input: 'json',
    description: 'Run an extension command with optional instanceId and argument.',
    run: async ({ workbench }, argument) => ({ value: await workbench.invoke(invocation(argument)) }),
  },
  'preview-extension-save': {
    input: 'json',
    description: 'Review an active game provider’s suggested save folder for a local instance.',
    run: async ({ workbench }, argument) => ({ value: await workbench.previewSave(providerSave(argument)) }),
  },
  'apply-extension-save': {
    input: 'json',
    description: 'Use a reviewed save folder without copying or moving files.',
    async run({ workbench }, argument) {
      const selection = providerSave(argument);
      const revision = reviewRevision(record(argument).revision, 'save folder');
      const value = await workbench.applySave(selection, revision);
      return { value, installedChanged: true, saveHistoryChanged: selection.instanceId, extensionsChanged: true };
    },
  },
  'extension-mods': {
    input: 'json',
    description: 'Read the selected instance and loader mod list.',
    run: async ({ workbench }, argument) => ({ value: await workbench.readMods(loaderSelection(argument)) }),
  },
  'preview-extension-mod': {
    input: 'json-with-base',
    description: 'Review a local mod import, toggle, move or configuration restore.',
    async run({ workbench }, argument) {
      const { fields, base } = request(argument);
      return { value: await workbench.previewMods(modRequest(fields, base)) };
    },
  },
  'apply-extension-mod': {
    input: 'json-with-base',
    description: 'Apply a reviewed loader change while the game is closed.',
    async run({ workbench }, argument) {
      const { fields, base } = request(argument);
      const change = modRequest(fields, base);
      const value = await workbench.applyMods(change, reviewRevision(fields.revision, 'mod change'));
      return { value, modFolderChanged: change.instanceId };
    },
  },
} as const satisfies Record<string, RegisteredAutomationHandler>;
