import {
  extensionActions,
  extensionActivityLimit,
  extensionIdPattern,
  extensionOutcomes,
  type ExtensionActivity,
} from '@rezics/launcher-contract';
import { unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { checkLocalDirectory, fileInfo, Locks, writeJson } from '../storage.ts';
import { ProviderError } from './provider-protocol.ts';
import { readBounded } from './registry.ts';

function validTarget(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 146) return false;
  const [id, contribution, ...rest] = value.split('/');
  return (
    extensionIdPattern.test(id!) &&
    !rest.length &&
    (contribution === undefined || /^[a-z][a-z0-9-]{0,47}$/u.test(contribution))
  );
}

function parseEntry(entry: ExtensionActivity): ExtensionActivity {
  const { at, action, outcome, target } = entry;
  if (
    !Number.isSafeInteger(at) ||
    at < 0 ||
    at > 8.64e15 ||
    !extensionActions.includes(action) ||
    !extensionOutcomes.includes(outcome) ||
    (target !== null && !validTarget(target)) ||
    Object.keys(entry).length !== 4
  )
    throw new Error('Invalid extension activity.');
  return { at, action, outcome, target };
}

export class AppliedModRefreshError extends Error {
  constructor() {
    super('The mod change was applied. Refresh the mod list after closing the game.');
  }
}

function failure(error: unknown): ExtensionActivity['outcome'] {
  if (error instanceof AppliedModRefreshError) return 'applied';
  if (error instanceof ProviderError) return error.code;
  return 'failed';
}

/** The host holds the profile lease. Keep history writes separate from registry and game locks. */
export class ExtensionActivityLog {
  private readonly queue = new Locks();
  private readonly directory: string;
  private readonly file: string;
  private readonly observers = new Set<() => void>();

  onChange(notify: () => void) {
    this.observers.add(notify);
    return () => this.observers.delete(notify);
  }

  private changed() {
    for (const notify of this.observers) {
      try {
        notify();
      } catch {
        // A closed observer cannot change the result of a committed local operation.
      }
    }
  }

  constructor(profile: string) {
    this.directory = join(profile, 'workbench');
    this.file = join(this.directory, 'activity.json');
  }

  private async read(): Promise<ExtensionActivity[]> {
    await checkLocalDirectory(this.directory, 'workbench');
    const info = await fileInfo(this.file);
    if (!info) return [];
    if (!info.isFile() || info.nlink !== 1) throw new Error('Invalid activity file.');
    const rows: unknown = JSON.parse((await readBounded(this.file, 32 * 1024)).toString());
    if (!Array.isArray(rows) || rows.length > extensionActivityLimit) throw new Error('Invalid extension activity.');
    return rows.map(parseEntry);
  }

  list() {
    return this.queue
      .run('activity', () => this.read())
      .catch(() => {
        throw new Error('Could not read extension activity. Check the profile or clear the history.');
      });
  }

  clear() {
    return this.queue
      .run('activity', async () => {
        await checkLocalDirectory(this.directory, 'workbench');
        const info = await fileInfo(this.file);
        if (!info) return;
        if (!info.isFile() || info.nlink !== 1) throw new Error('Invalid activity file.');
        await unlink(this.file);
      })
      .then(() => this.changed())
      .catch(() => {
        throw new Error('Could not clear extension activity. Check the profile folder.');
      });
  }

  async track<T>(
    action: ExtensionActivity['action'],
    target: string | undefined | ((result: T) => string),
    operation: () => Promise<T>,
  ): Promise<T> {
    let outcome: ExtensionActivity['outcome'] = 'completed';
    let id = typeof target === 'string' ? target : undefined;
    try {
      const result = await operation();
      if (typeof target === 'function') id = target(result);
      return result;
    } catch (error) {
      outcome = failure(error);
      throw error;
    } finally {
      const entry = { at: Date.now(), action, outcome, target: validTarget(id) ? id : null };
      await this.queue
        .run('activity', async () => {
          const rows = await this.read();
          await writeJson(this.file, [parseEntry(entry), ...rows.slice(0, extensionActivityLimit - 1)]);
        })
        .then(() => this.changed())
        .catch(() => {
          // History is advisory. A failed write cannot reverse a completed installation or block play.
        });
    }
  }
}
