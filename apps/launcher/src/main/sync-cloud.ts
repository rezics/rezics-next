import { isLauncherPreferences } from '@rezics/client';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import type { ChangeReview, CloudApi, DataReview, PreferenceReview } from '../shared/sync-cloud';
import type { CloudContext } from './cloud-context';
import { text } from './rpc-values';
import { syncOrigin } from './sync-store';

const settings = { kind: 'settings', id: 'default' } as const;

async function saveExport(name: string, data: unknown, signal: AbortSignal) {
  const { dialog } = await import('electron');
  signal.throwIfAborted();
  const choice = await dialog.showSaveDialog({
    title: 'Save private Launcher data',
    defaultPath: name + '.json',
    filters: [{ name: 'JSON', extensions: ['json'] }],
  });
  if (choice.canceled || !choice.filePath) return false;
  signal.throwIfAborted();
  try {
    if (!choice.filePath.toLowerCase().endsWith('.json')) throw new Error();
    await writeFile(choice.filePath, JSON.stringify(data), { mode: 0o600, flag: 'wx', flush: true });
    return true;
  } catch {
    throw new Error('Choose a new, writable JSON file for the export.');
  }
}

export function createCloud(ctx: CloudContext) {
  const { sync, core, overlay } = ctx;
  type Review<T> = { accountId: string; signal: AbortSignal; data: T };
  let preferences: Review<PreferenceReview> | undefined;
  let comparison: Review<ChangeReview> | undefined;
  let snapshot: Review<DataReview & Awaited<ReturnType<typeof sync.snapshot>>> | undefined;

  function account() {
    const current = ctx.currentAccount();
    if (!current || current.signal.aborted) throw new Error('Select a REZICS account.');
    return current;
  }
  function reviewed<T extends { review: string }>(entry: Review<T> | undefined, review: string) {
    if (!entry || entry.signal.aborted || entry.accountId !== account().accountId || entry.data.review !== review)
      throw new Error('Review this action again for the selected account.');
    return entry;
  }
  async function local() {
    const favoriteExtensions = await core.workbench.favorites();
    const value = { overlay: overlay.preferences(), favoriteExtensions };
    if (!isLauncherPreferences(value)) throw new Error('Check the local Overlay shortcut and extension favorites.');
    return value;
  }
  const handlers: CloudApi = {
    async reviewSyncPreferences(source) {
      if (source !== 'live' && source !== 'cache') throw new Error('Choose a settings source.');
      const owner = account();
      const cached = source === 'cache';
      const remote = cached ? await sync.cached(owner.accountId, settings) : await sync.read(owner.accountId, settings);
      if (!remote) throw new Error('Read cloud preferences once before queuing offline changes.');
      const data = {
        review: randomUUID(),
        local: await local(),
        remote,
        cached,
        writable: 'writable' in remote && remote.writable === true,
      };
      owner.signal.throwIfAborted();
      preferences = { ...owner, data };
      return data;
    },
    async applySyncPreferences(review, action) {
      const { data, signal, accountId } = reviewed(preferences, review);
      const { remote, cached, writable } = data;
      if (action === 'export' && !cached && remote.value)
        return saveExport(
          'launcher-preferences',
          { origin: syncOrigin(ctx.catalogUrl), accountId, preferences: remote.value },
          signal,
        );
      const pull = action === 'pull-overlay' || action === 'pull-favorites';
      if (pull) {
        if (cached || !isDeepStrictEqual(remote, await sync.read(accountId, settings)))
          throw new Error('Check the latest cloud preferences before applying them.');
      }
      const current = await local();
      signal.throwIfAborted();
      if (!isDeepStrictEqual(current, data.local)) throw new Error('Local preferences changed. Compare again.');
      preferences = undefined;
      if (pull) {
        if (action === 'pull-overlay' && remote.value?.overlay) await overlay.updatePreferences(remote.value.overlay);
        else if (action === 'pull-favorites' && remote.value?.favoriteExtensions)
          await core.workbench.syncFavorites(remote.value.favoriteExtensions, current.favoriteExtensions);
        else throw new Error('There is no cloud value for this preference.');
        ctx.changed();
        return true;
      }
      if (!cached && !writable) throw new Error('Cloud preferences are read-only.');
      const next = { ...remote.value };
      switch (action) {
        case 'queue-overlay':
          next.overlay = current.overlay;
          break;
        case 'queue-favorites':
          next.favoriteExtensions = current.favoriteExtensions;
          break;
        case 'queue-both':
          Object.assign(next, current);
          break;
        case 'queue-delete':
          if (!remote.value) throw new Error('No cloud preferences to remove.');
          break;
        default:
          throw new Error('Choose a preference action.');
      }
      await sync.enqueue(accountId, remote, action === 'queue-delete' ? null : next);
      return true;
    },
    async syncPending() {
      const entries = (await sync.list(account().accountId)).map(({ payload, key, attempts, status, retryAt }) => {
        const { kind, id, generation, revision, value } = payload;
        const title =
          kind === 'profile' && value && 'label' in value
            ? value.label
            : kind === 'collection' && value && 'title' in value
              ? value.title
              : undefined;
        return {
          key,
          attempts,
          status,
          retryAt,
          kind,
          id,
          generation,
          revision,
          deleted: value === null,
          ...(title && { title }),
        };
      });
      return { origin: syncOrigin(ctx.catalogUrl), entries };
    },
    async syncChanges() {
      return sync.changes(account().accountId);
    },
    async syncCompare(key) {
      const owner = account();
      const entry = (await sync.list(owner.accountId)).find((row) => row.key === key);
      if (!entry) throw new Error('Refresh the queue to review this change.');
      const remote = await sync.read(owner.accountId, entry.payload);
      const data = { review: randomUUID(), key, queued: entry.payload, remote, writable: remote.writable };
      owner.signal.throwIfAborted();
      comparison = { ...owner, data };
      return data;
    },
    async syncResolve(review) {
      const { accountId, data } = reviewed(comparison, review);
      if (!data.writable) throw new Error('This cloud copy is read-only.');
      comparison = undefined;
      await sync.replace(accountId, data.key, data.remote);
    },
    async syncSend(review) {
      const { accountId, data } = reviewed(comparison, review);
      if (!data.writable || data.queued.generation !== data.remote.generation)
        throw new Error('Check write access and review the current cloud copy.');
      comparison = undefined;
      await sync.send(accountId, data.key);
    },
    async syncDiscard(key) {
      await sync.discard(account().accountId, text(key, 36));
    },
    async syncForgetCache() {
      preferences = comparison = snapshot = undefined;
      await sync.forget(account().accountId);
    },
    async reviewSyncData() {
      const owner = account();
      const contents = await sync.snapshot(owner.accountId);
      const counts: DataReview['counts'] = {};
      for (const { kind, value } of contents.items) if (value !== null) counts[kind] = (counts[kind] ?? 0) + 1;
      const data = { review: randomUUID(), generation: contents.generation, counts, writable: contents.writable };
      owner.signal.throwIfAborted();
      snapshot = { ...owner, data: { ...contents, ...data } };
      return data;
    },
    async exportSyncData(review) {
      const { data, accountId, signal } = reviewed(snapshot, review);
      return saveExport(
        'launcher-data',
        { origin: syncOrigin(ctx.catalogUrl), accountId, generation: data.generation, items: data.items },
        signal,
      );
    },
    async clearSyncData(review) {
      const { data, accountId } = reviewed(snapshot, review);
      if (!data.writable) throw new Error('Cloud data is read-only.');
      await sync.clear(accountId, data.cursor, data.review);
      preferences = comparison = snapshot = undefined;
    },
  };
  return {
    handlers,
    abandonRendererRequests() {
      preferences = comparison = snapshot = undefined;
    },
  };
}
