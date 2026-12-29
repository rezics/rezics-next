import { expect, test } from 'bun:test';
import { VIDEO_MAX_PART_BYTES, type VideoPlan } from '@rezics/definitions/video';
import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';
import { convert } from './media';
import { submitVideoBatch } from './native';
import { inventory } from './objects';
import { ladder, readCaptions, videoPlan } from './profile';
import { inspectSource, openSource } from './source';
import { transferQueue } from './transfer';
import type { ProducedPart } from './types';

function object(index: number, byteCount = 1): ProducedPart {
  return { part: { trackId: 1, index, byteCount, sha256: '0'.repeat(64) }, bytes: new ArrayBuffer(byteCount) };
}

const pair: VideoPlan = {
  durationMs: 4000,
  tracks: [
    { id: 1, kind: 'video', width: 1280, height: 720 },
    { id: 2, kind: 'video', width: 640, height: 360 },
  ],
};

test('overlapping playlist finalizers keep each acknowledgement and wait for both admissions before finish', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const order: string[] = [];
  const objects = inventory(pair, async ({ part }) => {
    const key = part.trackId + '-' + part.index;
    order.push('start ' + key);
    if (key === '1-0') {
      started.resolve();
      await release.promise;
    }
    order.push('end ' + key);
  });
  const first = objects.emit(1, 0, new ArrayBuffer(1));
  await started.promise;
  const second = objects.emit(2, 0, new ArrayBuffer(1));
  release.resolve();
  await Promise.all([first, second]);
  const a = objects.emit(1, 1, new ArrayBuffer(1));
  const b = objects.emit(2, 1, new ArrayBuffer(1));
  const result = await objects.finish();
  expect(order).toEqual([
    'start 1-0',
    'end 1-0',
    'start 2-0',
    'end 2-0',
    'start 1-1',
    'end 1-1',
    'start 2-1',
    'end 2-1',
  ]);
  await Promise.all([a, b]);
  expect(result.counts).toEqual([
    { trackId: 1, count: 1 },
    { trackId: 2, count: 1 },
  ]);
});

test('a rejected handoff stops the waiting playlist and finish with the original error', async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const attempted: number[] = [];
  const objects = inventory(pair, async ({ part }) => {
    attempted.push(part.trackId);
    if (part.trackId === 1) {
      started.resolve();
      await release.promise;
    }
  });
  const first = objects.emit(1, 0, new ArrayBuffer(1));
  await started.promise;
  const second = objects.emit(2, 0, new ArrayBuffer(1));
  const outcomes = Promise.allSettled([first, second, objects.finish()]);
  const reason = new Error('Admission denied');
  release.reject(reason);
  for (const result of await outcomes) {
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') expect(result.reason).toBe(reason);
  }
  expect(attempted).toEqual([1]);
});

test('a full byte window blocks the second object, then two writes block a third until confirmation', async () => {
  const writes: number[] = [];
  const gates = Array.from({ length: 4 }, () => Promise.withResolvers<void>());
  const queue = transferQueue({
    signal: new AbortController().signal,
    async upload(part) {
      writes.push(part.index);
      await gates[part.index]!.promise;
    },
  });
  await queue.admit(object(0, VIDEO_MAX_PART_BYTES));
  const second = queue.admit(object(1));
  await Promise.resolve();
  expect(writes).toEqual([0]);
  gates[0]!.resolve();
  await second;
  await queue.admit(object(2));
  const fourth = queue.admit(object(3));
  await Promise.resolve();
  expect(writes).toEqual([0, 1, 2]);
  gates[2]!.resolve();
  await fourth;
  const snapshot = queue.snapshot({ counts: [{ trackId: 1, count: 3 }] });
  expect(snapshot.confirmedParts).toBe(2);
  expect(snapshot.pending.map((item) => item.part.index)).toEqual([1, 3]);
  gates[1]!.resolve();
  const drain = queue.drain();
  gates[3]!.reject(new Error('Lost final response'));
  await expect(drain).rejects.toThrow('Lost final response');
});

test('abort releases blocked admission and drain even while the transport is still closing', async () => {
  const controller = new AbortController();
  const closing = Promise.withResolvers<void>();
  const writes: AbortSignal[] = [];
  const queue = transferQueue({
    signal: controller.signal,
    async upload(_, __, signal) {
      writes.push(signal);
      await closing.promise;
    },
  });
  await queue.admit(object(1, VIDEO_MAX_PART_BYTES));
  const outcomes = Promise.allSettled([queue.admit(object(2)), queue.drain()]);
  const reason = new Error('Cancelled');
  controller.abort(reason);
  for (const result of await outcomes) {
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') expect(result.reason).toBe(reason);
  }
  closing.resolve();
  expect(writes).toHaveLength(1);
  expect(writes[0]?.aborted).toBe(true);
  expect(queue.snapshot({ counts: [] }).confirmedParts).toBe(0);
});

test('portrait ladders never upscale and captions cannot run beyond the cut', async () => {
  expect(ladder({ width: 320, height: 568 })).toEqual([320]);
  const file = new Blob(['WEBVTT\n\n00:00.000 --> 00:02.500\nEnding']);
  expect((await readCaptions(file, 2500)).byteLength).toBe(file.size);
  await expect(readCaptions(file, 2499)).rejects.toThrow('outside');
  const cue = '00:00.000 --> 00:02.500\nEnding';
  // A loose blank-line split previously accepted these before the full upload failed.
  await expect(readCaptions(new Blob(['WEBVTT\n \n', cue]), 2500)).rejects.toThrow('header');
  await expect(readCaptions(new Blob(['WEBVTT\n\nREGION\n', cue]), 2500)).rejects.toThrow('cue');
  await expect(readCaptions(new Blob(['WEBVTT\n\n', cue, '\u000b']), 2500)).rejects.toThrow('control');
});

// One synthetic 64 × 48 teal IDR (x264 baseline, Annex B, no SEI) and a mono AAC-LC silence frame.
// An audio-first source catches accidental use of input IDs or output ordinals as package IDs.
async function preparedFile(durations = [1, 1, 1, 1, 1], frames?: number) {
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const audio = new EncodedAudioPacketSource('aac');
  const video = new EncodedVideoPacketSource('avc');
  output.addAudioTrack(audio, { languageCode: 'eng' });
  output.addVideoTrack(video);
  await output.start();
  const idr = Buffer.from(
    '000000016742c00ad9047b011000000300100000030020f12264800000000168cb83cb20000001658884057c4628000aa0c700011b88e0002adb2727275d75d75d75d780',
    'hex',
  );
  const frame = 1024 / 48000;
  let n = 0;
  let time = 0;
  for (const [i, duration] of durations.entries()) {
    await video.add(new EncodedPacket(idr, 'key', time, duration), {
      decoderConfig: { codec: 'avc1.42c00a', codedWidth: 64, codedHeight: 48 },
    });
    time += duration;
    const until = frames !== undefined && i === durations.length - 1 ? frames : Math.ceil(time / frame);
    while (n < until) {
      await audio.add(new EncodedPacket(new Uint8Array([1, 24, 32, 7]), 'key', n++ * frame, frame), {
        decoderConfig: {
          codec: 'mp4a.40.2',
          numberOfChannels: 1,
          sampleRate: 48000,
          description: new Uint8Array([17, 136]),
        },
      });
    }
  }
  await output.finalize();
  return new Blob([target.buffer!]);
}

test('headless remux keeps a selected AAC track and emits init and both media objects without client playlists', async () => {
  const file = await preparedFile();
  const input = openSource(file);
  try {
    const source = await inspectSource(input, file, true);
    const choices = { heights: [48], audioIds: [1] };
    const plan = videoPlan(file, source, choices);
    expect(plan.tracks[0]).toMatchObject({ kind: 'muxed', language: 'en' });
    const parts: ProducedPart[] = [];
    const objects = inventory(plan, async (item) => {
      parts.push(item);
    });
    await convert(source, choices, plan, { copyOnly: true, emit: objects.emit });
    expect(parts.map(({ part }) => [part.trackId, part.index])).toEqual([
      [1, 0],
      [1, 1],
      [1, 2],
    ]);
    const init = new TextDecoder().decode(parts[0]!.bytes);
    expect(init).toContain('avcC');
    expect(init).toContain('mp4a');
    expect(new TextDecoder().decode(parts[2]!.bytes)).toContain('moof');
  } finally {
    input.dispose();
  }
});

test('padding across a cut never creates an incomplete muxed fragment', async () => {
  for (const [durations, frames, videoParts, audioParts] of [
    [[1, 1, 1, 1], 189, 1, 2], // 4.032 seconds of AAC against 4 seconds of picture
    [[4, 4], 376, 2, 3], // final AAC packet starts exactly at the second cut
    [[4, 0.005], 188, 2, 1], // a short video tail starts after the last AAC packet
  ] as const) {
    const file = await preparedFile([...durations], frames);
    const input = openSource(file);
    try {
      const source = await inspectSource(input, file, true);
      const choices = { heights: [48], audioIds: [1] };
      const plan = videoPlan(file, source, choices);
      expect(plan.tracks.map((t) => t.kind)).toEqual(['video', 'audio', 'poster']);
      const parts = new Map<number, number[]>();
      await convert(source, choices, plan, {
        copyOnly: true,
        async emit(id, index) {
          const list = parts.get(id) ?? [];
          list.push(index);
          parts.set(id, list);
        },
      });
      expect(parts.get(1)).toEqual(Array.from({ length: videoParts + 1 }, (_, i) => i));
      expect(parts.get(2)).toEqual(Array.from({ length: audioParts + 1 }, (_, i) => i));
    } finally {
      input.dispose();
    }
  }
});

test('a long tail or a half-second non-final segment disqualifies copy before upload', async () => {
  for (const durations of [
    [1, 1, 1, 1, 12],
    [0.5, 4, 4, 1],
  ]) {
    const file = await preparedFile(durations);
    const input = openSource(file);
    try {
      await expect(inspectSource(input, file, true)).rejects.toThrow('requires video transcoding');
    } finally {
      input.dispose();
    }
  }
});

test('automatic batch sealing requires a work before opening an otherwise writable draft', async () => {
  const draft = { id: 'submission', revision: 2 };
  const job = { draft, file: new Blob(), poster: new Blob(), audioIds: [] };
  const unexpected = async () => {
    throw new Error('Unexpected write');
  };
  function run(subjectId?: string) {
    return submitVideoBatch(
      {
        read: async () => ({
          ...draft,
          ...(subjectId ? { subjectId } : {}),
          state: 'draft',
          actions: ['start'],
          title: 'Cut',
          context: 'main',
          rights: { evidence: 'Original', languages: [], territories: [], allowEmbed: false, retainMaster: false },
          packageRevisionId: 'package',
          timelineId: 'timeline',
          review: 'pending',
          createdAt: '',
          updatedAt: '',
          reservedParts: 0,
          confirmedParts: 0,
          confirmedBytes: 0,
          verifiedParts: 0,
          suspended: false,
          workSuspended: false,
          workRevision: 1,
          publications: [],
        }),
        start: unexpected,
        upload: unexpected,
        seal: unexpected,
      },
      [job],
      new AbortController().signal,
    ).next();
  }
  await expect(run()).rejects.toThrow('Link the draft to a work');
  await expect(run('work')).rejects.toThrow('source is empty');
});
