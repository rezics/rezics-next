import {
  reviewExtensionPermissions,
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

function needsDependencyReview({ replaces, dependencyPlan }: ExtensionReview) {
  if (!replaces || !dependencyPlan) return false;
  const { changes, affected } = dependencyPlan;
  return Boolean(affected.length || changes?.added.length || changes?.removed.length);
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
    const receipt = result.value as ExtensionReview;
    if (
      result.partial ||
      receipt.revision !== review.revision ||
      receipt.source.kind !== 'file' ||
      receipt.source.sha256 !== review.source.sha256 ||
      receipt.manifest.id !== review.manifest.id ||
      !receipt.installationRevision
    )
      throw new Error('Incomplete installation.');
    return receipt;
  };

  if (signal.aborted) return;
  let previous: ExtensionReview;
  const expanded = new Error('Review and install expanded permissions before starting dev-extension.');
  const dependencyChange = new Error('Review and install dependency changes before starting dev-extension.');
  let seen = await stamp(path);
  try {
    if (!seen) throw new Error('Missing manifest.');
    previous = await preview();
    if (previous.replaces && previous.permissions?.added.length !== 0) throw expanded;
    if (needsDependencyReview(previous)) throw dependencyChange;
    previous = await install(previous);
  } catch (error) {
    if (signal.aborted) return;
    if (error === expanded || error === dependencyChange) throw error;
    throw new Error('Cannot start dev-extension. Validate the local manifest and check its installed source.');
  }

  const { id } = previous.manifest;
  async function matchesInstallation() {
    const result = await automate({ command: 'list-extensions' }, signal);
    if (result.partial) return false;
    const current = (result.value as WorkbenchState).extensions.find((item) => item.manifest.id === id);
    return (
      current?.source.kind === 'file' &&
      current.source.sha256 === previous.source.sha256 &&
      current.installationRevision === previous.installationRevision
    );
  }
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
      // Reinstall and rollback can restore the exact same bytes under a new installation.
      if (next.installationRevision !== previous.installationRevision || !(await matchesInstallation())) {
        return report('review-required', 'installation');
      }
      if (
        reviewExtensionPermissions(next.manifest, previous.manifest).added.length ||
        (next.replaces && next.permissions?.added.length !== 0)
      ) {
        return report('review-required', 'capabilities');
      }
      if (needsDependencyReview(next)) return report('review-required', 'dependencies');
      if (next.source.sha256 === previous.source.sha256) {
        report('unchanged');
        continue;
      }
      previous = await install(next);
      report('reloaded');
    } catch {
      if (signal.aborted) return;
      // A competing install can invalidate the preview while the host is applying it.
      const matches = await matchesInstallation().catch(() => undefined);
      if (signal.aborted) return;
      if (matches === false) return report('review-required', 'installation');
      // Host and filesystem errors can include paths or source text. Keep the live copy and wait for the next save.
      report('skipped', 'invalid-or-stale');
    }
  }
}
