import type { VideoChange, VideoClient, VideoSubmission } from '@rezics/definitions/video';
import { convert } from './media';
import { inventory, sidecars } from './objects';
import { jpegLimit, videoPlan } from './profile';
import { inspectSource, openSource } from './source';
import { transferQueue } from './transfer';
import type { VideoChoices, VideoProgress } from './types';

export type NativeVideo = Pick<VideoChoices, 'audioIds' | 'captions' | 'retainSource'> & {
  draft: VideoChange;
  file: Blob;
  poster: Blob;
};

type Client = Pick<VideoClient, 'read' | 'start' | 'upload' | 'seal'>;

async function readPoster(file: Blob) {
  if (file.size < 12 || file.size > jpegLimit) throw new Error('Invalid JPEG size.');
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  // Locate the first baseline or progressive frame before the scan. The server verifies the complete image.
  if (view.getUint16(0) === 0xffd8 && view.getUint16(file.size - 2) === 0xffd9) {
    for (let pos = 2; pos + 9 < file.size;) {
      const marker = view.getUint16(pos);
      const length = view.getUint16(pos + 2);
      if (marker < 0xff00 || marker === 0xffda || length < 2 || pos + length + 2 > file.size) break;
      if ((marker === 0xffc0 || marker === 0xffc2) && length >= 8) {
        const height = view.getUint16(pos + 5);
        const width = view.getUint16(pos + 7);
        if (height && width && width <= 8192 && height <= 8192 && width * height <= 40_000_000) {
          return { bytes, dimensions: { width, height } };
        }
        break;
      }
      pos += 2 + length;
    }
  }
  throw new Error('Supply a JPEG poster for the prepared video.');
}

export async function inspectNativeVideo(file: Blob) {
  const input = openSource(file);
  try {
    return (await inspectSource(input, file, true)).inspection;
  } finally {
    input.dispose();
  }
}

/** A headless host supplies its authorized client and disk-backed blobs. Never silently drop or transcode a track. */
export async function* submitVideoBatch(
  client: Client,
  jobs: Iterable<NativeVideo> | AsyncIterable<NativeVideo>,
  signal: AbortSignal,
  onProgress?: (draft: VideoChange, value: VideoProgress) => void,
): AsyncGenerator<VideoSubmission> {
  for await (const job of jobs) {
    signal.throwIfAborted();
    const { draft, file } = job;
    const current = await client.read({ id: draft.id }, { signal });
    if (
      current.id !== draft.id ||
      current.revision !== draft.revision ||
      current.state !== 'draft' ||
      !current.actions.includes('start') ||
      !!job.retainSource !== current.rights.retainMaster
    ) {
      throw new Error('Expected an authorized fresh draft with the selected source retention policy.');
    }
    if (!current.subjectId) throw new Error('Link the draft to a work before automatic sealing.');
    const input = openSource(file);
    const dispose = () => input.dispose();
    signal.addEventListener('abort', dispose, { once: true });
    const queue = transferQueue({
      signal,
      onProgress: (value) => onProgress?.(draft, value),
      upload: (part, bytes, writeSignal) => client.upload(draft.id, part, bytes, writeSignal),
    });
    let sealed: VideoSubmission;
    try {
      const source = await inspectSource(input, file, true);
      const poster = await readPoster(job.poster);
      const image = async () => poster.bytes;
      const choices: VideoChoices = {
        heights: source.inspection.heights,
        audioIds: job.audioIds,
        captions: job.captions ?? [],
        retainSource: !!job.retainSource,
      };
      const plan = videoPlan(file, source, choices, poster.dimensions);
      await sidecars(file, choices, plan, image);
      await convert(source, choices, plan, { trial: true, copyOnly: true, signal });
      const session = await client.start({ id: draft.id, revision: draft.revision, plan }, { signal });
      if (session.id !== draft.id || session.state !== 'uploading' || session.reservedParts !== 0) {
        throw new Error('A fresh upload session is required.');
      }
      const objects = inventory(plan, queue.admit);
      await sidecars(file, choices, plan, image, objects.emit);
      await convert(source, choices, plan, {
        emit: objects.emit,
        onProgress: queue.report,
        copyOnly: true,
        signal: queue.signal,
      });
      const { counts } = await objects.finish();
      await queue.drain();
      sealed = await client.seal({ id: session.id, revision: session.revision, counts }, { signal });
    } catch (error) {
      queue.signal.throwIfAborted();
      throw error;
    } finally {
      queue.cancel();
      signal.removeEventListener('abort', dispose);
      input.dispose();
    }
    yield sealed;
  }
}
