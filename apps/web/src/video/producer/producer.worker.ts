import { registerAacEncoder } from '@mediabunny/aac-encoder';
import type { VideoTrack } from '@rezics/definitions/video';
import { CanvasSink } from 'mediabunny';
import { convert } from './media';
import { inventory, sidecars } from './objects';
import { videoPlan } from './profile';
import { inspectSource, openSource, type VideoSource } from './source';
import type { ProducedPart, WorkerCommand, WorkerUpdate } from './types';

function send(update: WorkerUpdate, transfer: Transferable[] = []) {
  globalThis.postMessage(update, { transfer });
}

// The worker hands off one finalized object at a time. Acknowledgement frees the muxer to
// continue while the page waits for its bounded set of immutable writes to be confirmed.
let admitted: (() => void) | undefined;
function enqueue({ part, bytes }: ProducedPart) {
  return new Promise<void>((resolve, reject) => {
    if (admitted) return reject(new Error('Concurrent media handoff.'));
    admitted = resolve;
    send({ type: 'part', part, bytes }, [bytes]);
  });
}

function capture(source: VideoSource) {
  const sinks = new Map<number, CanvasSink>();
  return async (track: VideoTrack, ms: number) => {
    let sink = sinks.get(track.id);
    if (!sink) {
      sink = new CanvasSink(source.video, { width: track.width!, height: track.height!, fit: 'contain', poolSize: 1 });
      sinks.set(track.id, sink);
    }
    const frame = await sink.getCanvas(source.first + ms / 1000);
    if (!(frame?.canvas instanceof OffscreenCanvas)) throw new Error('Cannot extract the selected frame.');
    const jpeg = await frame.canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    if (jpeg.type !== 'image/jpeg') throw new Error('This browser cannot produce JPEG posters.');
    return jpeg.arrayBuffer();
  };
}

async function run(task: Exclude<WorkerCommand, { type: 'admitted' }>) {
  const input = openSource(task.file);
  try {
    const source = await inspectSource(input, task.file);
    if (task.type === 'inspect') return send({ type: 'inspect', result: source.inspection });
    const { file, choices } = task;
    const plan = videoPlan(file, source.inspection, choices);
    function enableAac() {
      const url = new URL(task.aacUrl, globalThis.location.href);
      if (url.origin !== globalThis.location.origin) throw new Error('Invalid AAC encoder origin.');
      Reflect.set(globalThis, Symbol.for('@mediabunny/aac-encoder:workerUrl'), url.href);
      registerAacEncoder();
    }
    if (task.type === 'plan') {
      await sidecars(file, choices, plan, capture(source));
      await convert(source, choices, plan, { trial: true, enableAac });
      return send({ type: 'plan', result: plan });
    }
    // A chapter edit can change the plan after inspection. Media and retention must still match.
    if (
      task.plan.durationMs !== plan.durationMs ||
      plan.tracks.length !== task.plan.tracks.length ||
      plan.tracks.some((track, i) =>
        Object.entries(track).some(([key, value]) => task.plan.tracks[i]?.[key as keyof VideoTrack] !== value),
      )
    ) {
      throw new Error('The selected file or tracks no longer match this submission.');
    }
    const objects = inventory(plan, enqueue);
    await sidecars(file, choices, plan, capture(source), objects.emit);
    let lastUpdate = -Infinity;
    await convert(source, choices, plan, {
      enableAac,
      emit: objects.emit,
      onProgress(conversion) {
        const now = performance.now();
        if (now - lastUpdate < 150 || conversion >= 1) return;
        lastUpdate = now;
        send({ type: 'progress', conversion });
      },
    });
    send({ type: 'produce', result: objects.finish() });
  } finally {
    input.dispose();
  }
}

globalThis.addEventListener('message', ({ data }: MessageEvent<WorkerCommand>) => {
  if (data.type === 'admitted') {
    admitted?.();
    admitted = undefined;
    return;
  }
  void run(data).catch((error) =>
    send({
      type: 'error',
      message: error instanceof Error ? error.message.slice(0, 320) : 'Video conversion failed.',
    }),
  );
});
