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
  const pending = new Set<ProducedPart>();
  // A slow write may outlive many completions in the other slot. Subscribe once
  // to the next change, including cancellation while the transport is still closing.
  const changes = new EventTarget();
  const notify = () => changes.dispatchEvent(new Event('change'));
  signal.addEventListener('abort', notify, { once: true });

  function waitForChange() {
    return new Promise<void>((resolve) => changes.addEventListener('change', () => resolve(), { once: true }));
  }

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
      await waitForChange();
      signal.throwIfAborted();
    }
    progress.producedBytes += part.byteCount;
    progress.producedParts++;
    report();
    // Schedule after insertion, even when the uploader throws synchronously.
    pending.add(object);
    void Promise.resolve()
      .then(async () => {
        signal.throwIfAborted();
        await job.upload(part, bytes, signal);
        signal.throwIfAborted();
        pending.delete(object);
        progress.confirmedParts++;
        progress.confirmedBytes += part.byteCount;
        report();
        notify();
      })
      .catch((error) => stop.abort(error));
  }

  function snapshot(result: VideoProduction): Checkpoint {
    return {
      result,
      confirmedBytes: progress.confirmedBytes,
      confirmedParts: progress.confirmedParts,
      pending: [...pending],
    };
  }

  async function drain() {
    signal.throwIfAborted();
    while (pending.size) {
      await waitForChange();
      signal.throwIfAborted();
    }
  }

  return { admit, report, snapshot, drain, signal, cancel: () => stop.abort() };
}
