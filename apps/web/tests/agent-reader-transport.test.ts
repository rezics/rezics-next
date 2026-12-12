import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import preferenceRecording from '../src/kernel/recorded/settings-preferences.json';
import { loadSettingsPage } from '../src/settings/preferences';
import { agentReaderSession, alice, requestFor } from './support/agent-reader-session.ts';

test('Agent preference transport stops after preparation retirement and forwards cancellation to native GET', async () => {
  const { env, delayNextPreparation } = agentReaderSession();
  const sent = Promise.withResolvers<Request>();
  const reply = Promise.withResolvers<Response>();
  let requestCount = 0;
  let admitted = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requestCount++;
      if (!admitted) throw new Error('Retired preference read reached the client');
      sent.resolve(request);
      return reply.promise;
    }) as typeof fetch,
  });
  const read = (signal: AbortSignal) => {
    const request = requestFor(alice, signal);
    return loadSettingsPage(client, request, env, { signal: request.signal });
  };
  const preparation = delayNextPreparation();
  const abandoned = new AbortController();
  const oldRead = read(abandoned.signal);
  await Promise.race([
    preparation.entered.promise,
    oldRead.then(() => {
      throw new Error('Preference read bypassed session preparation');
    }),
  ]);
  abandoned.abort();
  preparation.release.resolve();
  await expect(oldRead).rejects.toMatchObject({ name: 'AbortError' });
  expect(requestCount).toBe(0);
  admitted = true;

  const current = new AbortController();
  const freshRead = read(current.signal);
  try {
    const request = await Promise.race([
      sent.promise,
      freshRead.then(() => {
        throw new Error('Preference read did not reach the client');
      }),
    ]);
    expect(request.method).toBe('GET');
    expect(new URL(request.url).pathname).toBe(`/v1/accounts/${alice}/preferences`);
    expect(request.headers.get('authorization')).toBe(`Bearer ${alice}-access-token`);
    expect(request.signal.aborted).toBe(false);
    current.abort();
    expect(request.signal.aborted).toBe(true);
  } finally {
    reply.resolve(Response.json(preferenceRecording));
  }
  await expect(freshRead).rejects.toMatchObject({ name: 'AbortError' });
  expect(requestCount).toBe(1);
});
