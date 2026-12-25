import type { Client } from '@rezics/vault';
import { backupFolders, type BackupFolders, type Plan } from './backup-folders';
import { observeLifecycle } from './ui';
import { backupName } from './download';
import { automatic } from './messages';

type Action = 'check' | 'now' | 'stop' | { choose: number } | { hours: number };
export type BackupStatus = {
  pending: boolean;
  error?: 'settings' | 'permission' | 'archive' | 'write';
  notice?: 'picker' | 'changed';
  plan?: { name: string; hours: number; saved?: number; beforeSwitch?: number; next: number };
  run(action: Action): void;
  forget?(): Promise<void>;
};

export type StartBackups = (client: Client, update: (status?: BackupStatus) => void) => () => void;
const retry = 5 * 60_000;

function due(plan: Plan) {
  if (plan.failure) return plan.failure.at + retry;
  return plan.saved ? plan.saved + plan.hours * 3_600_000 : 0;
}

// A picker may stay open while another manager changes the destination, saves a
// copy or disables the schedule. Apply a user action only to the plan they saw.
function matchesReview(stored?: Plan, reviewed?: Plan) {
  return (
    stored?.folder.id === reviewed?.folder.id &&
    stored?.hours === reviewed?.hours &&
    stored?.saved === reviewed?.saved &&
    stored?.failure?.at === reviewed?.failure?.at
  );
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
  let notice: BackupStatus['notice'];
  let refresh = false;
  let remoteChange = false;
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
    const reviewed = plan;
    update({
      pending,
      notice,
      error: issue ?? plan?.failure?.reason,
      plan: plan && {
        name: plan.folder.name,
        hours: plan.hours,
        saved: plan.saved,
        beforeSwitch: plan.beforeSwitch,
        next: due(plan),
      },
      run: (action) => void run(action, reviewed),
      // Native storage drops its directory in the same transaction as the profile.
      forget: forget && (() => exclusive(forget)),
    });
  }

  async function save(next?: Plan) {
    await folders!.save(plan, next);
    plan = next;
    if (!signal.aborted) changes?.postMessage('changed');
    else if (changes) {
      // The initiating window locked while a final write was completing.
      const notify = new BroadcastChannel(key);
      notify.postMessage('changed');
      notify.close();
    }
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
      await folders!.write(chosen, archive(), backupName());
    } catch (error) {
      if (!current() || suspended) return;
      if (error === 'backup-permission' || (error instanceof DOMException && error.name === 'NotAllowedError'))
        reason = 'permission';
      await save({ ...chosen, failure: { at: Date.now(), reason } });
      return;
    }
    // Once a write has completed, record its outcome even if the user locked during the write.
    await save({ folder: chosen.folder, hours: chosen.hours, saved: Date.now() });
  }

  async function run(action: Action, reviewed?: Plan) {
    if (!current() || (suspended && action === 'check')) return;
    if (pending) {
      if (action === 'check') refresh = true;
      return;
    }
    if (action !== 'check') notice = undefined;
    remoteChange = false;
    refresh = false;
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
            !Number.isFinite(new Date(stored.beforeSwitch ?? 0).getTime()) ||
            !Number.isSafeInteger(stored.failure?.at ?? 0) ||
            !Number.isFinite(new Date(due(stored)).getTime()))
        )
          throw Error('Invalid automatic backup schedule.');
        if (notice === 'picker' && !matchesReview(stored, plan)) notice = undefined;
        plan = stored;
        if (action !== 'check' && (remoteChange || !matchesReview(plan, reviewed))) {
          notice = 'changed';
          return;
        }
        if (action === 'stop') return save();
        if (typeof action === 'object') {
          if ('choose' in action && folder)
            await save({ folder, hours: action.choose, beforeSwitch: plan?.saved ?? plan?.beforeSwitch });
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
      // A failed selection does not change the existing schedule or its retry deadline.
      if (picking || error === 'backup-permission') notice = 'picker';
      else issue = 'settings';
    } finally {
      pending = false;
      if (current() && (folders || issue)) {
        publish();
        if (!suspended && (refresh || (picking && !issue))) {
          queueMicrotask(check);
        } else if (!suspended && (plan || issue)) {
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
  changes?.addEventListener(
    'message',
    () => {
      if (pending) remoteChange = true;
      check();
    },
    { signal },
  );
  window.addEventListener('online', check, { signal });
  check();
  return () => {
    listeners.abort();
    clearTimeout(timer);
    changes?.close();
  };
};
