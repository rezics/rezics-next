import { VIDEO_MAX_PART_BYTES } from '@rezics/definitions/video';
import type { ProducedPart, VideoProduction, VideoProgress, VideoTransfer } from './types';

type Destination = Pick<VideoTransfer, 'upload' | 'onProgress' | 'signal'>;
export type Checkpoint = {
  result: VideoProduction;
  confirmedParts: number;
  confirmedBytes: number;
  pending: ProducedPart[];
};

/** One writer calls admit serially. It may keep one further, finalized object while waiting for space. */
export function transferQueue(job: Destination, previous?: Checkpoint) {
  const stop = new AbortController();
  const signal = AbortSignal.any([job.signal, stop.signal]);
  const pending = new Map<ProducedPart, Promise<void>>();
  const progress: VideoProgress = {
    conversion: previous ? 1 : 0,
    producedBytes: previous?.confirmedBytes ?? 0,
    confirmedBytes: previous?.confirmedBytes ?? 0,
    producedParts: previous?.confirmedParts ?? 0,
    confirmedParts: previous?.confirmedParts ?? 0,
  };

  function report(conversion = progress.conversion) {
    progress.conversion = conversion;
    if (!signal.aborted) job.onProgress?.({ ...progress });
  }

  async function admit(object: ProducedPart) {
    const { part, bytes } = object;
    if (part.byteCount !== bytes.byteLength || !bytes.byteLength || bytes.byteLength > VIDEO_MAX_PART_BYTES) {
      throw new Error('Invalid part size.');
    }
    signal.throwIfAborted();
    while (
      pending.size >= 2 ||
      progress.producedBytes - progress.confirmedBytes + bytes.byteLength > VIDEO_MAX_PART_BYTES
    ) {
      await Promise.race(pending.values());
      signal.throwIfAborted();
    }
    progress.producedBytes += part.byteCount;
    progress.producedParts++;
    report();
    // Schedule after insertion, even when the uploader throws synchronously.
    const write = Promise.resolve()
      .then(async () => {
        signal.throwIfAborted();
        await job.upload(part, bytes, signal);
        signal.throwIfAborted();
        pending.delete(object);
        progress.confirmedParts++;
        progress.confirmedBytes += part.byteCount;
        report();
      })
      .catch((error) => stop.abort(error));
    pending.set(object, write);
  }

  function snapshot(result: VideoProduction): Checkpoint {
    return {
      result,
      confirmedBytes: progress.confirmedBytes,
      confirmedParts: progress.confirmedParts,
      pending: [...pending.keys()],
    };
  }

  async function drain() {
    signal.throwIfAborted();
    await new Promise<void>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      void Promise.all(pending.values()).then(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      });
    });
    signal.throwIfAborted();
  }

  return { admit, report, snapshot, drain, signal, cancel: () => stop.abort() };
}
