import {
  type ExtensionManifest,
  type ExtensionReview,
  type WorkbenchState,
  validateExtensionManifest,
} from '@rezics/launcher-contract';
import { lstat, realpath } from 'node:fs/promises';
import { dirname, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { AutomationRequest } from '../src/main/automation-commands';
import type { AutomationResult } from '../src/main/automation-types';

type Automate = (request: AutomationRequest, signal?: AbortSignal) => Promise<AutomationResult>;

// Bind authority to the section and target. Scripts can change inside their original guest capabilities.
function capabilities({ contributes }: ExtensionManifest) {
  const scopes = new Set<string>();
  const add = (...parts: string[]) => scopes.add(JSON.stringify(parts));
  for (const kind of Object.keys(contributes)) {
    switch (kind) {
      case 'games':
        for (const game of contributes.games ?? []) add(kind, game.id, game.executable);
        break;
      case 'views':
        for (const view of contributes.views ?? []) add(kind, view.id, view.location, view.game ?? '');
        break;
      case 'commands':
        for (const command of contributes.commands ?? []) add(kind, command.id, command.game ?? '');
        break;
      case 'libraries':
      case 'settings':
        for (const item of contributes[kind] ?? []) add(kind, item.id);
        break;
      case 'loaders':
        for (const loader of contributes.loaders ?? []) {
          const file = loader.strategy === 'rename' ? '' : loader.stateFile;
          for (const suffix of loader.extensions) {
            add(kind, loader.id, loader.game, loader.directory, loader.strategy, file, suffix);
          }
        }
        break;
      default:
        throw new Error('Review this new contribution type before using dev-extension.');
    }
  }
  return scopes;
}

// Poll the chosen path, not the containing tree. Editors can replace the underlying file on save.
async function stamp(file: string) {
  try {
    const stat = await lstat(file, { bigint: true });
    if (stat.isFile() && relative(file, await realpath(file)) === '') {
      return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(':');
    }
  } catch {
    // A file can briefly disappear between saves.
  }
}

export async function developExtension(file: string, automate: Automate, signal: AbortSignal): Promise<void> {
  const path = resolve(file);
  const source = { kind: 'file', file: path };
  const base = dirname(path);
  const preview = async () => {
    const result = await automate(
      {
        command: 'preview-extension',
        argument: { base, batch: { source } },
      },
      signal,
    );
    const review = result.value as ExtensionReview;
    if (
      result.partial ||
      review.source.kind !== 'file' ||
      !/^[a-f0-9]{64}$/u.test(review.source.sha256) ||
      !review.revision
    ) {
      throw new Error('Invalid local preview.');
    }
    validateExtensionManifest(review.manifest);
    return review;
  };
  const install = async (review: ExtensionReview) => {
    signal.throwIfAborted();
    const result = await automate(
      {
        command: 'install-extension',
        argument: { base, batch: { source, revision: review.revision } },
      },
      signal,
    );
    if (result.partial) throw new Error('Incomplete installation.');
  };

  if (signal.aborted) return;
  let previous: ExtensionReview;
  let allowed: Set<string>;
  let seen = await stamp(path);
  try {
    if (!seen) throw new Error('Missing manifest.');
    previous = await preview();
    allowed = capabilities(previous.manifest);
    await install(previous);
  } catch {
    if (signal.aborted) return;
    throw new Error('Cannot start dev-extension. Validate the local manifest and check its installed source.');
  }

  const { id } = previous.manifest;
  function report(status: string, reason?: string) {
    console.log(
      JSON.stringify({ status, id, version: previous.manifest.version, sha256: previous.source.sha256, reason }),
    );
  }
  report('watching');
  while (!signal.aborted) {
    try {
      await delay(200, undefined, { signal });
      const changed = await stamp(path);
      if (changed === seen) continue;
      await delay(150, undefined, { signal });
      if (changed !== (await stamp(path))) continue;
      seen = changed;
      if (!seen) {
        report('skipped', 'unavailable');
        continue;
      }
      const next = await preview();
      if (next.manifest.id !== id) return report('review-required', 'identity');
      if ([...capabilities(next.manifest)].some((scope) => !allowed.has(scope))) {
        return report('review-required', 'capabilities');
      }
      if (next.source.sha256 === previous.source.sha256) {
        report('unchanged');
        continue;
      }
      // Do not undo an uninstall or overwrite another editor's local replacement.
      const result = await automate({ command: 'list-extensions' }, signal);
      const state = result.value as WorkbenchState;
      const current = state.extensions.find((item) => item.manifest.id === id);
      if (result.partial || current?.source.kind !== 'file' || current.source.sha256 !== previous.source.sha256) {
        return report('review-required', 'installation');
      }
      await install(next);
      previous = next;
      report('reloaded');
    } catch {
      if (signal.aborted) return;
      // Host and filesystem errors can include paths or source text. Keep the live copy and wait for the next save.
      report('skipped', 'invalid-or-stale');
    }
  }
}
