import { expect, test } from 'bun:test';
import { recordingClient } from './recording-client.ts';

test('custom methods preserve the instance ID and digest when rewriting the action suffix', async () => {
  const { client, sent } = recordingClient();
  const id = '019a1b2c-3d4e-7f00-8a00-000000000001';
  const hash = '0'.repeat(64);
  const options = { headers: { 'idempotency-key': '"complete"' } };
  await client
    .media({ id })
    .$complete.post({ containerId: id, reservationRequestId: id, byteCount: 1, sha256: hash }, options);
  await client.definitions
    .releases({ digest: `sha256:${hash}` })
    .$activate.post({ expected_head: null }, { headers: { 'idempotency-key': '"activate"' } });
  expect(sent.map(({ method, url }) => [method, new URL(url).pathname.replace('sha256%3A', 'sha256:')])).toEqual([
    ['POST', `/v1/media/${id}:complete`],
    ['POST', `/v1/definitions/releases/sha256:${hash}:activate`],
  ]);
});
