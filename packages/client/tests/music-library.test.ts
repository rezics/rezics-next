import { expect, test } from 'bun:test';
import {
  MUSIC_CHUNK_BYTES,
  type MusicRequest,
  type MusicResponse,
  type MusicSubmission,
} from '@rezics/operations/music';
import { literalSubjectPlan } from '@rezics/operations/subject-choice';
import { strFromU8, unzipSync } from 'fflate';
import { downloadRecording, musicDigest, readRecording, sendRecording, type MusicCall } from '../src/music-library.ts';
import { chooseSubjects, choiceRequest } from '../src/subject-choice.ts';

const file = new Uint8Array(MUSIC_CHUNK_BYTES + 7);
const release: MusicSubmission = {
  id: Bun.randomUUIDv7(),
  versionId: Bun.randomUUIDv7(),
  recordingId: Bun.randomUUIDv7(),
  mediaType: 'audio/wav',
  title: 'Dusk',
  attribution: 'A. Composer',
  source: 'Field recording',
  license: 'CC-BY-4.0',
  sha256: await musicDigest(file),
  byteCount: file.length,
  sampleRate: 48000,
  duration: 2,
  channels: 2,
  state: 'published',
  nextIndex: 2,
  bpm: 78,
  loopMode: 'loop',
  loopStartFrame: 10,
  loopEndFrame: 48000,
};
const signal = new AbortController().signal;
function stub(handler: (operation: keyof MusicRequest, input: MusicRequest[keyof MusicRequest]) => unknown): MusicCall {
  return async <K extends keyof MusicRequest>(op: K, input: MusicRequest[K]) => handler(op, input) as MusicResponse[K];
}

test('search the recording introduction but enforce every playback requirement on its one resolved release', async () => {
  const selection = {
    scope: 'music' as const,
    language: 'en',
    plan: literalSubjectPlan('Dusk, loopable, 75-80 bpm, CC-BY-4.0'),
  };
  const search = async () => ({
    hits: [
      {
        subjectId: release.recordingId,
        type: 'schema:MusicRecording',
        title: 'Dusk',
        excerpt: 'Chapel',
        matchedBy: 'about' as const,
        language: 'en',
      },
    ],
    nextCursor: 'continue',
  });
  const resolve = (item: MusicSubmission) =>
    chooseSubjects(
      {
        search,
        music: stub((op, body) => {
          expect(op).toBe('resolve');
          expect(body).toEqual({ recordingIds: [release.recordingId] });
          return { items: [item] };
        }),
      },
      selection,
    );
  expect((await resolve(release)).hits[0]?.release?.versionId).toBe(release.versionId);
  for (const change of [{ bpm: 90 }, { loopMode: 'once' as const }, { license: 'CC0-1.0' as const }]) {
    expect(await resolve({ ...release, ...change })).toEqual({ hits: [], nextCursor: 'continue' });
  }
  expect(() => choiceRequest({ ...selection, plan: literalSubjectPlan('no vocals') }, undefined, {})).toThrow();
});

test('a resumed upload starts on the acknowledged chunk and never substitutes a different file', async () => {
  const row = { ...release, state: 'uploading' as const, nextIndex: 1 };
  const called: string[] = [];
  const send = stub((op, input) => {
    called.push(op);
    if (op === 'upload')
      expect(input).toEqual({ id: row.id, index: 1, base64: file.subarray(MUSIC_CHUNK_BYTES).toBase64() });
    return { ...row, state: op === 'upload' ? 'uploading' : 'pending', nextIndex: 2 };
  });
  const other = file.slice();
  other[0] = 1;
  await expect(sendRecording(send, row, new Blob([other]), signal)).rejects.toThrow();
  expect(called).toEqual([]);
  expect((await sendRecording(send, row, new Blob([file]), signal)).state).toBe('pending');
  expect(called).toEqual(['upload', 'submit']);
});

test('reject corrupted reads even with matching headers and disclose only the public release in the archive', async () => {
  const chunk = (corrupt = false) =>
    stub((op, input) => {
      if (op !== 'read' || !('index' in input)) throw new Error('unexpected request');
      const { index } = input;
      const bytes = file.slice(index * MUSIC_CHUNK_BYTES, (index + 1) * MUSIC_CHUNK_BYTES);
      if (corrupt) bytes[0] = 1;
      return { index, base64: bytes.toBase64(), sha256: release.sha256 };
    });
  await expect(readRecording(chunk(true), release, signal)).rejects.toThrow();
  const zip = unzipSync(await downloadRecording(chunk(), release, signal));
  expect(await musicDigest(new Blob([new Uint8Array(zip['track.wav']!)]))).toBe(release.sha256);
  expect(strFromU8(zip['CREDITS.txt']!)).toContain(release.attribution);
  const metadata = JSON.parse(strFromU8(zip['rezics.json']!));
  expect(metadata).toMatchObject({ versionId: release.versionId, loopEndFrame: 48000, sha256: release.sha256 });
  expect(metadata).not.toHaveProperty('state');
  expect(metadata).not.toHaveProperty('nextIndex');
});
