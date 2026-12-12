import { expect, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';
import type { DiaryPage } from '../src/kernel/library/diary-model.ts';

test('typed diary client preserves continuation and uses the native cancellation and addressed detail methods', async () => {
  const payload: DiaryPage = {
    occurrences: [],
    next: null,
    continuation: null,
    expiresAt: null,
    order: 'recorded_started_desc_id_desc',
  };
  const { client, sent } = recordingClient([Response.json(payload), Response.json({}), Response.json({})]);
  const result = await client.libraryDiary.get({ query: { limit: 2, cursor: 'sealed-token' } });
  const typed: DiaryPage | null = result.data;
  expect(typed).toEqual(payload);
  await client.libraryDiary.$cancel.post({ continuation: 'sealed-token' });
  await client
    .progressSessions({ sessionId: '019a1b2c-3d4e-7f00-8a00-000000000001' })
    .get({ query: { presentation: 'FULL', view: 'FULL' } });
  expect(new URL(sent[0]!.url).searchParams.get('cursor')).toBe('sealed-token');
  expect(sent[1]!.method).toBe('POST');
  expect(sent[1]!.url).toBe('https://kernel.test/v1/libraryDiary:cancel');
  expect(await sent[1]!.json()).toEqual({ continuation: 'sealed-token' });
  expect(sent[2]!.url).toContain('/v1/progressSessions/019a1b2c-3d4e-7f00-8a00-000000000001?');
});
