import { SyncCapacityError, SyncRace, type LocalChange, type SyncAdapter } from '@rezics/account-sync/core';
import {
  decodeVideoPosition,
  syncLimits,
  validVideoPositionChange,
  videoPositionId,
  type VideoPosition,
} from '@rezics/operations/account-sync';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import { videoTime } from '../../video/links';

export function positionLabel(row: VideoPosition, peers: readonly string[] = []) {
  return [
    row.title,
    shortenIdentifier(row.timelineId, peers),
    videoTime(row.positionMs) + ' / ' + videoTime(row.durationMs),
  ].join(' · ');
}

function openPositions() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-video-positions', 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore('positions');
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Video position storage blocked'));
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
  });
}

async function transact<T>(
  signal: AbortSignal,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore, fail: (error: unknown) => void) => () => T,
) {
  signal.throwIfAborted();
  const db = await openPositions();
  try {
    signal.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('positions', mode);
      let reason: unknown;
      const fail = (error: unknown) => {
        reason = error;
        try {
          tx.abort();
        } catch {
          // A completed write must still be reported to its original account.
        }
      };
      const cancel = () => fail(signal.reason);
      signal.addEventListener('abort', cancel, { once: true });
      tx.onabort = () => {
        signal.removeEventListener('abort', cancel);
        reject(reason ?? tx.error ?? new Error('Video position transaction aborted'));
      };
      try {
        const finish = run(tx.objectStore('positions'), fail);
        tx.oncomplete = () => {
          signal.removeEventListener('abort', cancel);
          try {
            resolve(finish());
          } catch (error) {
            reject(error);
          }
        };
      } catch (error) {
        fail(error);
      }
    });
  } finally {
    db.close();
  }
}

const ownerKeys = (owner: string) => IDBKeyRange.bound([owner], [owner, []], false, true);

export type SavedVideo = { id: string; value: string; row: VideoPosition };

export async function readVideoPositions(
  owner: string,
  signal: AbortSignal,
  target?: Pick<VideoPosition, 'subjectId' | 'timelineId'>,
) {
  const range = target ? IDBKeyRange.only([owner, await videoPositionId(owner, target)]) : ownerKeys(owner);
  const [keys, values] = await transact(signal, 'readonly', (store) => {
    const keys = store.getAllKeys(range, syncLimits.entries + 1);
    const values = store.getAll(range, syncLimits.entries + 1);
    return () => [keys.result, values.result] as const;
  });
  if (keys.length > syncLimits.entries) throw new SyncCapacityError();
  const rows: SavedVideo[] = [];
  for (let i = 0; i < keys.length; i += 32) {
    signal.throwIfAborted();
    const group = await Promise.all(
      keys.slice(i, i + 32).map(async (key, offset) => {
        const value: string = values[i + offset];
        const row = decodeVideoPosition(value);
        if (
          !row ||
          !Array.isArray(key) ||
          key.length !== 2 ||
          key[0] !== owner ||
          key[1] !== (await videoPositionId(owner, row))
        )
          throw new Error('Invalid video position');
        return { id: key[1] as string, row, value };
      }),
    );
    rows.push(...group);
  }
  return rows;
}

/** Compare and replace only the reviewed cuts. A stale clear aborts the entire incoming batch. */
async function replace(owner: string, changes: readonly LocalChange[], signal: AbortSignal) {
  for (let i = 0; i < changes.length; i += 32) {
    signal.throwIfAborted();
    await Promise.all(
      changes.slice(i, i + 32).map(async ({ id, next }) => {
        if (!(await validVideoPositionChange(owner, id, next))) throw new Error('Invalid video position');
      }),
    );
  }
  return transact(signal, 'readwrite', (store, fail) => {
    const delta = changes.reduce((n, { prior, next }) => n + Number(prior === null) - Number(next === null), 0);
    if (delta > 0) {
      const count = store.count(ownerKeys(owner));
      count.onsuccess = () => {
        if (count.result + delta > syncLimits.entries) fail(new SyncCapacityError());
      };
    }
    for (const { id, prior, next } of changes) {
      const key = [owner, id];
      const read = store.get(key);
      read.onsuccess = () => {
        if ((read.result === undefined ? null : read.result) !== prior) return fail(new SyncRace());
        if (next === null) store.delete(key);
        else store.put(next, key);
      };
    }
    return () => true;
  });
}

export function videoPositionSync(owner: string): SyncAdapter<'video-positions'> {
  return {
    owner,
    area: 'video-positions',
    async read(signal) {
      const rows = await readVideoPositions(owner, signal);
      return new Map(rows.map(({ id, value }) => [id, value]));
    },
    apply: (id, prior, next, signal) => replace(owner, [{ id, prior, next }], signal),
    applyBatch: (changes, signal) => replace(owner, changes, signal),
    describe(id, value, other) {
      const row = decodeVideoPosition(value);
      if (!row) return shortenIdentifier(id);
      const peer = other ? decodeVideoPosition(other) : undefined;
      if (row.realmId && peer && row.realmId !== peer.realmId) {
        const realm = shortenIdentifier(row.realmId, peer.realmId ? [peer.realmId] : []);
        return positionLabel(row) + ' · ' + m.game_visit_realm({ realm });
      }
      return positionLabel(row);
    },
    merge(_id, _base, local, remote) {
      if (!local || !remote) return;
      const a = decodeVideoPosition(local);
      const b = decodeVideoPosition(remote);
      // Two saves of the same moment can differ in title language and device clock.
      if (
        a &&
        b &&
        a.subjectId === b.subjectId &&
        a.timelineId === b.timelineId &&
        a.positionMs === b.positionMs &&
        a.durationMs === b.durationMs &&
        a.realmId === b.realmId
      )
        return remote;
    },
  };
}
