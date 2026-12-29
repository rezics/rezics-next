import { expect, test } from 'bun:test';
import { VIDEO_MAX_PART_BYTES } from '@rezics/definitions/video';
import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  EncodedVideoPacketSource,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';
import { convert } from './media';
import { inventory } from './objects';
import { ladder, readCaptions, videoPlan } from './profile';
import { inspectSource, openSource } from './source';
import { transferQueue } from './transfer';
import type { ProducedPart } from './types';

function object(index: number, byteCount = 1): ProducedPart {
  return { part: { trackId: 1, index, byteCount, sha256: '0'.repeat(64) }, bytes: new ArrayBuffer(byteCount) };
}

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

test('aborting an active transfer stops the writer and never reports its result as a confirmation', async () => {
  const controller = new AbortController();
  const queue = transferQueue({
    signal: controller.signal,
    upload: (_, __, signal) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      }),
  });
  await queue.admit(object(1));
  const drain = queue.drain();
  controller.abort(new Error('Cancelled'));
  await expect(drain).rejects.toThrow('Cancelled');
  expect(queue.snapshot({ counts: [] }).confirmedParts).toBe(0);
});

test('portrait ladders never upscale and captions cannot run beyond the cut', async () => {
  expect(ladder({ width: 320, height: 568 })).toEqual([320]);
  const file = new Blob(['WEBVTT\n\n00:00.000 --> 00:02.500\nEnding']);
  expect((await readCaptions(file, 2500)).byteLength).toBe(file.size);
  await expect(readCaptions(file, 2499)).rejects.toThrow('outside');
});

// One synthetic 64 × 48 teal IDR (x264 baseline, Annex B, no SEI) and a mono AAC-LC silence frame.
// An audio-first source catches accidental use of input IDs or output ordinals as package IDs.
async function preparedFile(lastDuration = 1) {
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
  for (let i = 0; i < 5; i++) {
    await video.add(new EncodedPacket(idr, 'key', i, i === 4 ? lastDuration : 1), {
      decoderConfig: { codec: 'avc1.42c00a', codedWidth: 64, codedHeight: 48 },
    });
    while (n * frame < i + 1) {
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
    const plan = videoPlan(file, source.inspection, choices);
    expect(plan.tracks[0]).toMatchObject({ kind: 'muxed', language: 'eng' });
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

test('a long final GOP disqualifies packet copy even when all previous keyframes are close', async () => {
  const file = await preparedFile(12);
  const input = openSource(file);
  try {
    await expect(inspectSource(input, file, true)).rejects.toThrow('requires video transcoding');
  } finally {
    input.dispose();
  }
});
