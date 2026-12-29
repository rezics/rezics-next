import type { VideoPlan } from '@rezics/definitions/video';
// The package exports its registration API only. Emit its intact classic worker as a same-origin asset.
import aacUrl from '../../../node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.worker.js?url';
import { beginTransfer, saveTransfer } from './recovery';
import { transferQueue } from './transfer';
import type {
  VideoChoices,
  VideoInspection,
  VideoProduction,
  VideoTransfer,
  WorkerCommand,
  WorkerTask,
  WorkerUpdate,
} from './types';

export { default as videoProducerNoticesUrl } from './NOTICE.txt?url';
export { forgetVideo, recoverVideo, VideoRestartRequired } from './recovery';
export type {
  VideoChoices,
  VideoInspection,
  VideoProduction,
  VideoProgress,
  VideoTransfer,
  VideoUpload,
} from './types';

type Completed = Extract<WorkerUpdate, { result: unknown }>;

async function run(task: WorkerTask, signal?: AbortSignal, queue?: ReturnType<typeof transferQueue>) {
  signal?.throwIfAborted();
  const worker = new Worker(new URL('./producer.worker.ts', import.meta.url), { type: 'module' });
  let dispose: (() => void) | undefined;
  try {
    return await new Promise<Completed>((resolve, reject) => {
      const abort = () => reject(signal?.reason);
      signal?.addEventListener('abort', abort, { once: true });
      dispose = () => signal?.removeEventListener('abort', abort);
      worker.onerror = (event) => {
        event.preventDefault();
        reject(new Error(event.message || 'Video worker failed to start.'));
      };
      worker.onmessageerror = () => reject(new Error('Cannot read a video worker message.'));
      worker.onmessage = ({ data }: MessageEvent<WorkerUpdate>) => {
        try {
          if (data.type === 'error') return reject(new Error(data.message));
          if (data.type === 'progress') return queue?.report(data.conversion);
          if (data.type === 'part' && queue) {
            void queue
              .admit({ part: data.part, bytes: data.bytes })
              .then(() => {
                if (!signal?.aborted) worker.postMessage({ type: 'admitted' } satisfies WorkerCommand);
              })
              .catch(reject);
          } else if (data.type === task.type) resolve(data);
          else reject(new Error('Unexpected video worker response.'));
        } catch (error) {
          reject(error);
        }
      };
      worker.postMessage({ ...task, aacUrl } satisfies WorkerCommand);
    });
  } finally {
    dispose?.();
    worker.terminate();
  }
}

export async function inspectVideo(file: File, signal?: AbortSignal): Promise<VideoInspection> {
  const reply = await run({ type: 'inspect', file }, signal);
  if (reply.type !== 'inspect') throw new Error('Missing inspection.');
  return reply.result;
}

/** Trial the chosen codecs together before creating an upload session. No bytes leave this device. */
export async function planVideo(file: File, choices: VideoChoices, signal?: AbortSignal): Promise<VideoPlan> {
  const reply = await run({ type: 'plan', file, choices }, signal);
  if (reply.type !== 'plan') throw new Error('Missing production plan.');
  return reply.result;
}

export async function produceVideo(
  job: VideoTransfer & {
    file: File;
    choices: VideoChoices;
    plan: VideoPlan;
  },
): Promise<VideoProduction> {
  const { file, choices, plan, signal } = job;
  signal.throwIfAborted();
  await beginTransfer(job);
  const queue = transferQueue(job);
  try {
    const reply = await run({ type: 'produce', file, choices, plan }, signal, queue);
    if (reply.type !== 'produce') throw new Error('Missing production counts.');
    // A lost final PUT can be reconciled without re-encoding. Keep counts until Studio confirms seal.
    const checkpoint = queue.snapshot(reply.result);
    await saveTransfer(job, checkpoint);
    queue.report(1);
    await queue.drain();
    if (checkpoint.pending.length) await saveTransfer(job, queue.snapshot(reply.result));
    signal.throwIfAborted();
    return reply.result;
  } catch (error) {
    // An earlier upload denial takes precedence over a subsequent codec or worker error.
    queue.signal.throwIfAborted();
    throw error;
  } finally {
    queue.cancel();
  }
}
