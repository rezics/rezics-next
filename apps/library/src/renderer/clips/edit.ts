import { gameClipByteLimit } from '@rezics/launcher-contract';
import {
  BlobSource,
  BufferTarget,
  CanvasSink,
  CanvasSource,
  EncodedVideoPacketSource,
  EncodedPacketSink,
  Input,
  MP4,
  Output,
  WEBM,
  WebMOutputFormat,
} from 'mediabunny';

export type Selection = { start: number; end: number; left: number; top: number; width: number; height: number };
export const clipLength = 15;
async function openVideo(file: Blob) {
  if (!file.size || file.size > 256 * 1024 * 1024) throw new Error('Choose a recording up to 256 MiB.');
  const input = new Input({ source: new BlobSource(file, { maxCacheSize: 8 * 1024 * 1024 }), formats: [WEBM, MP4] });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('No supported video track.');
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    if (width < 2 || height < 2 || width > 4096 || height > 4096 || width * height > 9_000_000)
      throw new Error('Choose a recording up to 4K.');
    const first = await track.getFirstTimestamp();
    const duration = Math.floor(((await track.computeDuration()) - first) * 1000) / 1000;
    if (!Number.isFinite(duration) || duration < 0.25 || duration > 3600)
      throw new Error('Choose a recording up to an hour long.');
    return { input, track, width, height, first, duration };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

/** MediaRecorder's live WebM has no seek index. Remux only our own bounded VP8 recording for the trim controls. */
export async function inspectClip(file: Blob, recorded: boolean) {
  const { input, track, duration } = await openVideo(file);
  try {
    if (!recorded) return { file, duration };
    const target = new BufferTarget();
    const output = new Output({ target, format: new WebMOutputFormat() });
    const source = new EncodedVideoPacketSource('vp8');
    const decoderConfig = await track.getDecoderConfig();
    if (!decoderConfig) throw new Error('Missing recording settings.');
    output.addVideoTrack(source);
    await output.start();
    let first = true;
    for await (const packet of new EncodedPacketSink(track).packets()) {
      await source.add(packet, first ? { decoderConfig } : undefined);
      first = false;
    }
    source.close();
    await output.finalize();
    if (!target.buffer) throw new Error('Missing recording.');
    return { file: new Blob([target.buffer], { type: 'video/webm' }), duration };
  } finally {
    input.dispose();
  }
}

export function validClip(edit: Selection, duration: number) {
  const { start, end, left, top, width, height } = edit;
  return (
    [start, end, left, top, width, height].every(Number.isFinite) &&
    start >= 0 &&
    end <= duration &&
    end - start >= 0.25 &&
    end - start <= clipLength + 1e-6 &&
    left >= 0 &&
    top >= 0 &&
    width >= 0 &&
    height >= 0 &&
    left + width <= 100 &&
    top + height <= 100
  );
}

/** Only encoded canvas pixels cross into the export. Drop audio, source metadata and original packets. */
export async function renderClip(
  file: Blob,
  edit: Selection,
  signal: AbortSignal,
  progress: (percent: number) => void,
) {
  const { input, track, width, height, first, duration } = await openVideo(file);
  const target = new BufferTarget();
  const output = new Output({ format: new WebMOutputFormat(), target });
  const abort = () => input.dispose();
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    if (!validClip(edit, duration)) throw new Error('Invalid selection.');
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, 2 * Math.floor((width * scale) / 2));
    canvas.height = Math.max(2, 2 * Math.floor((height * scale) / 2));
    const context = canvas.getContext('2d', { alpha: false })!;
    const sink = new CanvasSink(track, { width: canvas.width, height: canvas.height, fit: 'contain', poolSize: 2 });
    const source = new CanvasSource(canvas, { codec: 'vp8', bitrate: 3_000_000 });
    output.addVideoTrack(source);
    await output.start();
    const length = edit.end - edit.start;
    const frames = Math.ceil(length * 24 - 1e-6);
    const times = Array.from({ length: frames }, (_, i) => first + edit.start + i / 24);
    let i = 0;
    for await (const frame of sink.canvasesAtTimestamps(times)) {
      signal.throwIfAborted();
      if (!frame) throw new Error('Missing video frame.');
      context.drawImage(frame.canvas, 0, 0);
      if (edit.width && edit.height) {
        context.fillStyle = 'black';
        context.fillRect(
          Math.floor((edit.left * canvas.width) / 100),
          Math.floor((edit.top * canvas.height) / 100),
          Math.ceil((edit.width * canvas.width) / 100) + 1,
          Math.ceil((edit.height * canvas.height) / 100) + 1,
        );
      }
      await source.add(i / 24, Math.min(1 / 24, length - i / 24), { keyFrame: i % 48 === 0 });
      if (++i % 8 === 0) progress(Math.floor((100 * i) / frames));
    }
    if (i !== frames) throw new Error('Incomplete recording.');
    source.close();
    await output.finalize();
    if (!target.buffer || target.buffer.byteLength > gameClipByteLimit) throw new Error('Clip too large.');
    return new Blob([target.buffer], { type: 'video/webm' });
  } catch (error) {
    if (output.state === 'started') await output.cancel().catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    input.dispose();
  }
}
