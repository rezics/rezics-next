import { expect, test } from 'bun:test';
import { packGameClip, unpackGameClip } from './game-clip.ts';

test('a Studio handoff keeps the exact local guide reference out of the video bytes', async () => {
  const notes = {
    game: 'Harbor',
    version: '夜航',
    subjectId: '',
    packageId: 'harbor',
    releaseId: 'night',
    guideStep: 'Step 4 · Catch the ferry',
    spoiler: true,
  };
  // Payload boundary only. Studio inspects the codec, tracks and duration separately.
  const media = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3]);
  const file = packGameClip(notes, new Blob([media]));
  const { metadata, video } = await unpackGameClip(file);
  expect(metadata).toEqual(notes);
  expect(new Uint8Array(await video.arrayBuffer())).toEqual(media);
  await expect(unpackGameClip(file.slice(0, file.size - 4))).rejects.toThrow();
  expect(() => packGameClip({ ...notes, releaseId: '' }, video)).toThrow();
  const withLocalPath = { ...notes, path: 'private-folder' };
  expect(() => packGameClip(withLocalPath, video)).toThrow();
});
