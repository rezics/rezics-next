import type {
  CommandInvocation,
  ExtensionEdit,
  ExtensionSource,
  LoaderSelection,
  ModRequest,
  ProviderSaveSelection,
} from '@rezics/launcher-contract';
import type { LoaderRequest } from '@rezics/launcher-core';
import { resolve } from 'node:path';
import { optionalText, packageEnabled, record, reviewRevision, text } from './rpc-values';

export function extensionEdit(input: unknown): ExtensionEdit {
  const { action, id, revision, key, value, enabled, ids } = record(input);
  if (action === 'safe-mode') return { action, enabled: packageEnabled(enabled) };
  if (action === 'favorites' && Array.isArray(ids)) return { action, ids: ids.map((id) => text(id, 97)) };
  const target = { id: text(id, 97), revision: reviewRevision(revision, 'installed extension') };
  if (action === 'configure') return { action, ...target, key: text(key, 48), value: packageEnabled(value) };
  if (
    action === 'enable' ||
    action === 'disable' ||
    action === 'remove' ||
    action === 'quarantine' ||
    action === 'rollback'
  )
    return { action, ...target };
  throw new Error('Choose an extension action.');
}

export function extensionSource(input: unknown, base: string): ExtensionSource {
  const { kind, file, url, sha256, updateId } = record(input);
  if (kind === 'file') return { kind, file: resolve(base, text(file, 32767)) };
  if (kind === 'github') {
    return {
      kind,
      url: text(url, 2048),
      ...(sha256 !== undefined && { sha256: text(sha256, 64) }),
      ...(updateId !== undefined && { updateId: text(updateId, 97) }),
    };
  }
  throw new Error('Choose GitHub or a local extension file.');
}

export function invocation(input: unknown): CommandInvocation {
  const fields = record(input);
  const instanceId = optionalText(fields.instanceId, 120);
  return {
    command: text(fields.command, 150),
    ...(instanceId && { instanceId }),
    ...(fields.argument !== undefined && { argument: text(fields.argument, 4096, true) }),
  };
}

export function loaderSelection(input: unknown): LoaderSelection {
  const fields = record(input);
  return { instanceId: text(fields.instanceId, 120), loader: text(fields.loader, 150) };
}

export function modRequest(input: unknown): ModRequest;
export function modRequest(input: unknown, base: string): LoaderRequest;
export function modRequest(input: unknown, base?: string): LoaderRequest {
  const target = loaderSelection(input);
  const { action, name, direction, enabled, file, files } = record(input);
  if (action === 'order' && Array.isArray(files) && files.length <= 512) {
    return {
      ...target,
      action,
      files: files.map((row) => {
        const mod = record(row);
        return { name: text(mod.name, 200), enabled: packageEnabled(mod.enabled) };
      }),
    };
  }
  if (action === 'restore') return { ...target, action };
  if (action === 'import' && base) return { ...target, action, file: resolve(base, text(file, 32767)) };
  if (action === 'toggle') return { ...target, action, name: text(name, 200), enabled: packageEnabled(enabled) };
  if (action === 'move' && (direction === 'up' || direction === 'down')) {
    return { ...target, action, name: text(name, 200), direction };
  }
  throw new Error('Choose a mod action.');
}

export function providerSave(input: unknown): ProviderSaveSelection {
  const { instanceId, game, directory, evidenceRevision } = record(input);
  return {
    instanceId: text(instanceId, 120),
    game: text(game, 150),
    directory: text(directory, 180),
    ...(game === 'rezics.local' && { evidenceRevision: reviewRevision(evidenceRevision, 'detected saves') }),
  };
}
