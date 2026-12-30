import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { entries, transfer, type Transfer } from '../src/music/submission';

test('recover a lost version acknowledgment without creating a second recording or changing the proposed facts', async () => {
  const batch = {
    locale: 'en',
    source: 'Studio',
    license: 'CC0-1.0' as const,
    attribution: 'Artist',
    evidence: 'https://example.org/license',
  };
  const draft = {
    file: new File(['file'], 'dusk.wav'),
    title: 'Dusk',
    description: 'An empty chapel',
    tags: [],
    loop: true,
    bpm: 72.5,
    start: '0',
    end: '48000',
    recordingId: '',
    versionId: '',
  };
  const subjects = entries(draft, batch);
  const recording = Bun.randomUUIDv7(),
    asset = Bun.randomUUIDv7();
  for (const item of [subjects.recording(), subjects.asset(), subjects.version(asset, recording)]) {
    expect(checkSubjectInput(item, bundledRelease).violations).toEqual([]);
  }
  const keys = { recording: crypto.randomUUID(), asset: crypto.randomUUID(), version: crypto.randomUUID() };
  let job: Transfer = { draft, key: crypto.randomUUID(), keys };
  const called: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    await expect(
      transfer(
        async () => {
          throw new Error('unexpected audio write');
        },
        async (item, key) => {
          called.push(key);
          if (key === keys.recording) return recording;
          if (key === keys.asset) return asset;
          expect(item).toEqual(subjects.version(asset, recording));
          throw new Error('interrupted');
        },
        job,
        batch,
        new AbortController().signal,
        (next) => {
          job = next;
        },
      ),
    ).rejects.toThrow('interrupted');
  }
  expect(called).toEqual([keys.recording, keys.asset, keys.version, keys.version]);
});
