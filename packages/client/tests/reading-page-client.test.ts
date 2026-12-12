import { expect, expectTypeOf, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';
import { SESSION_HEADER, type ReadingPageResponse } from '@rezics/client';
import type { ClientKernel } from '../src/kernel/http/kernel.ts';

expectTypeOf<ReadingPageResponse>().toEqualTypeOf<
  ClientKernel['~Routes']['v1']['threads'][':id']['reading-page']['get']['response'][200]
>();

const THREAD_ID = '019a1b2c-3d4e-7f00-8a00-000000000001';

test('reading retry retains the selected cursor, request options and refreshed session', async () => {
  const { client, sent } = recordingClient(
    [
      Response.json(
        { code: 'dependency_unavailable' },
        { status: 503, headers: { [SESSION_HEADER]: 'refreshed-session' } },
      ),
      Response.json({}),
    ],
    { session: 'selected-session' },
  );
  const read = () =>
    client.threads({ id: THREAD_ID })['reading-page'].get({
      query: { cursor: 'selected/frontier+with spaces=' },
      headers: { authorization: 'Bearer current-viewer' },
      fetch: { cache: 'no-store' },
    });
  expect((await read()).status).toBe(503);
  const retried = await read();
  expect(retried.status).toBe(200);
  expect(retried.error).toBeNull();
  expect(sent.map((request) => request.headers.get(SESSION_HEADER))).toEqual(['selected-session', 'refreshed-session']);
  expect(sent[0]!.url).toBe(sent[1]!.url);
  for (const request of sent) {
    expect(request.method).toBe('GET');
    const url = new URL(request.url);
    expect(url.pathname).toBe(`/v1/threads/${THREAD_ID}/reading-page`);
    expect(url.searchParams.get('cursor')).toBe('selected/frontier+with spaces=');
    expect(request.headers.get('authorization')).toBe('Bearer current-viewer');
    expect(request.cache).toBe('no-store');
  }
});
