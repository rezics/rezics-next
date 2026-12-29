import { VIDEO_MAX_PART_BYTES, VIDEO_MAX_TRACKS } from '@rezics/definitions/video';
import { checksum } from './objects';
import { transferQueue, type Checkpoint } from './transfer';
import type { VideoTransfer } from './types';

const store = 'sessions';
const lifetime = 24 * 60 * 60 * 1000;
type Session = Pick<VideoTransfer, 'accountId' | 'sessionId'>;
type Receipt = Session & { updated: number; checkpoint?: Checkpoint };

export class VideoRestartRequired extends Error {
  constructor() {
    super('There is no complete local encode for this submission. Start a fresh submission.');
    this.name = 'VideoRestartRequired';
  }
}

async function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('rezics-video-transfers', 1);
    let blocked = false;
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Video storage is blocked.'));
    };
    request.onupgradeneeded = () => {
      const rows = request.result.createObjectStore(store, { keyPath: ['accountId', 'sessionId'] });
      rows.createIndex('updated', 'updated');
    };
    request.onsuccess = () => (blocked ? request.result.close() : resolve(request.result));
    request.onerror = () => reject(request.error);
  });
}

async function receipt({ accountId, sessionId }: Session, action: 'start' | 'read' | 'forget' | Checkpoint) {
  const db = await database();
  try {
    return await new Promise<Checkpoint | undefined>((resolve, reject) => {
      const tx = db.transaction(store, 'readwrite');
      const rows = tx.objectStore(store);
      const key = [accountId, sessionId];
      let result: Checkpoint | undefined;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      const updated = Date.now();
      if (action === 'forget') rows.delete(key);
      else if (action === 'start') rows.add({ accountId, sessionId, updated });
      else if (action === 'read') {
        const read = rows.get(key);
        read.onsuccess = () => {
          const row = read.result as Receipt | undefined;
          if (row && row.updated + lifetime > updated) result = row.checkpoint;
        };
      } else {
        // Cancellation or eviction during conversion must not recreate a deleted record.
        const current = rows.getKey(key);
        current.onsuccess = () => {
          if (current.result) rows.put({ accountId, sessionId, updated, checkpoint: action });
        };
      }
      // The only writer keeps at most four receipts, each with at most one upload window.
      const cursor = rows.index('updated').openKeyCursor(null, 'prev');
      let seen = 0;
      cursor.onsuccess = () => {
        const entry = cursor.result;
        if (!entry) return;
        if (++seen > 4 || Number(entry.key) + lifetime <= updated) rows.delete(entry.primaryKey);
        entry.continue();
      };
    });
  } finally {
    db.close();
  }
}

export async function beginTransfer(job: Session) {
  try {
    await receipt(job, 'start');
  } catch (error) {
    if (error instanceof DOMException && error.name === 'ConstraintError') {
      throw new Error('This submission already has a producer. Resume the transfer or use a new submission.');
    }
    // An unavailable local quota still permits online production. Recovery will require a fresh submission.
  }
}

export async function saveTransfer(job: Session, checkpoint: Checkpoint) {
  await receipt(job, checkpoint).catch(() => undefined);
}

export async function forgetVideo(sessionId: string, accountId: string) {
  await receipt({ accountId, sessionId }, 'forget');
}

export async function recoverVideo(job: VideoTransfer) {
  job.signal.throwIfAborted();
  const state = await receipt(job, 'read').catch(() => undefined);
  job.signal.throwIfAborted();
  if (
    !state ||
    !state.result.counts.length ||
    state.result.counts.length > VIDEO_MAX_TRACKS ||
    state.pending.length > 2
  ) {
    throw new VideoRestartRequired();
  }
  const queue = transferQueue(job, state);
  try {
    for (const item of state.pending) {
      if (
        item.bytes.byteLength > VIDEO_MAX_PART_BYTES ||
        item.bytes.byteLength !== item.part.byteCount ||
        (await checksum(item.bytes)) !== item.part.sha256
      )
        throw new VideoRestartRequired();
      await queue.admit(item);
    }
    await queue.drain();
    queue.report(1);
    if (state.pending.length) await saveTransfer(job, queue.snapshot(state.result));
    job.signal.throwIfAborted();
    return state.result;
  } finally {
    queue.cancel();
  }
}
