import type { Client } from '@rezics/vault';
import { backupFolders, type BackupFolders, type Plan } from './backup-folders';
import { observeLifecycle } from './ui';
import { automatic } from './messages';

type Action = 'check' | 'now' | 'stop' | { choose: number } | { hours: number };
export type BackupStatus = {
  pending: boolean;
  error?: 'settings' | 'picker' | 'permission' | 'archive' | 'write';
  plan?: { name: string; hours: number; saved?: number; next: number };
  run(action: Action): void;
  forget?(): Promise<void>;
};

export type StartBackups = (client: Client, update: (status?: BackupStatus) => void) => () => void;
const retry = 5 * 60_000;

function due(plan: Plan) {
  if (plan.failure) return plan.failure.at + retry;
  return plan.saved ? plan.saved + plan.hours * 3_600_000 : 0;
}

// Mounted for the unlocked manager, independent of the active page and selected vault.
export const startBackups: StartBackups = (client, update) => {
  const { device, profileId } = client.snapshot();
  const listeners = new AbortController();
  const { signal } = listeners;
  const key = 'rezics-vault-backups:' + device;
  const changes = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel(key);
  let folders: BackupFolders | undefined;
  let plan: Plan | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let suspended = false;
  let pending = false;
  let issue: BackupStatus['error'];

  function current() {
    const state = client.snapshot();
    return !signal.aborted && !state.locked && state.device === device && state.profileId === profileId;
  }

  function exclusive(work: () => Promise<void>) {
    return navigator.locks ? navigator.locks.request(key, work) : work();
  }

  function publish() {
    if (!current()) return;
    const forget = folders?.forget;
    update({
      pending,
      error: issue ?? plan?.failure?.reason,
      plan: plan && { name: plan.folder.name, hours: plan.hours, saved: plan.saved, next: due(plan) },
      run: (action) => void run(action),
      // Native storage drops its directory in the same transaction as the profile.
      forget: forget && (() => exclusive(forget)),
    });
  }

  async function save(next?: Plan) {
    await folders!.save(plan, next);
    plan = next;
    if (!signal.aborted) changes?.postMessage('changed');
  }

  async function write(chosen: Plan) {
    publish();
    let reason: NonNullable<Plan['failure']>['reason'] = 'write';
    async function* archive() {
      try {
        for await (const chunk of client.backup()) {
          if (!current() || suspended) throw Error('Backup interrupted.');
          yield chunk;
        }
      } catch (error) {
        reason = 'archive';
        throw error;
      }
    }
    try {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      await folders!.write(chosen, archive(), 'rezics-vault-' + stamp + '-' + crypto.randomUUID() + '.json');
    } catch (error) {
      if (!current() || suspended) return;
      if (error === 'backup-permission' || (error instanceof DOMException && error.name === 'NotAllowedError'))
        reason = 'permission';
      await save({ ...chosen, failure: { at: Date.now(), reason } });
      return;
    }
    // Once a write has completed, record its outcome even if the user locked during the write.
    await save({ ...chosen, saved: Date.now(), failure: undefined });
  }

  async function run(action: Action) {
    if (!current() || pending || (suspended && action === 'check')) return;
    clearTimeout(timer);
    pending = true;
    issue = undefined;
    if (folders) publish();
    let picking = false;
    try {
      // Invoke the picker in the click handler before waiting for a lock or storage.
      picking = typeof action === 'object' && 'choose' in action;
      const folder = picking ? await folders!.choose() : undefined;
      if (picking && !folder) return;
      picking = false;
      folders ??= await backupFolders(device);
      if (!folders) {
        if (current()) update();
        return;
      }
      await exclusive(async () => {
        if (!current()) return;
        const stored = await folders!.read();
        if (!current()) return;
        if (
          stored &&
          (!stored.folder?.id ||
            typeof stored.folder.name !== 'string' ||
            !automatic.intervals.some(([hours]) => stored.hours === hours) ||
            !Number.isSafeInteger(stored.saved ?? 0) ||
            !Number.isSafeInteger(stored.failure?.at ?? 0) ||
            !Number.isFinite(new Date(due(stored)).getTime()))
        )
          throw Error('Invalid automatic backup schedule.');
        plan = stored;
        if (action === 'stop') return save();
        if (typeof action === 'object') {
          if ('choose' in action && folder) await save({ folder, hours: action.choose });
          if ('hours' in action && plan) await save({ ...plan, hours: action.hours });
        }
        if (!plan || !current() || suspended) return;
        // Re-read under the origin lock. Two tabs returning together owe just one copy.
        const now = Date.now();
        const previous = plan.failure?.at ?? plan.saved ?? 0;
        if (action === 'now' || previous > now || due(plan) <= now) await write(plan);
      });
    } catch (error) {
      if (picking && error instanceof DOMException && error.name === 'AbortError') return;
      issue = picking || error === 'backup-permission' ? 'picker' : 'settings';
    } finally {
      pending = false;
      if (current() && (folders || issue)) {
        publish();
        if (!suspended && (plan || issue)) {
          const delay = issue || !plan ? retry : Math.max(0, due(plan) - Date.now());
          timer = setTimeout(check, delay);
        }
      }
    }
  }

  function check() {
    void run('check');
  }
  observeLifecycle(
    signal,
    () => {
      suspended = true;
      clearTimeout(timer);
    },
    () => {
      suspended = false;
      check();
    },
  );
  changes?.addEventListener('message', check, { signal });
  window.addEventListener('online', check, { signal });
  check();
  return () => {
    listeners.abort();
    clearTimeout(timer);
    changes?.close();
  };
};
