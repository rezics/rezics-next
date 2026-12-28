import { expect } from 'bun:test';
import { nativeOperator } from '../../content/support/native-system.ts';

export async function openReadingProgress(system: Parameters<typeof nativeOperator>[0]) {
  const response = await system.kernel.handle(
    new Request('https://content.test/v1/platform/exposure/reading_progress:open', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${nativeOperator(system).bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
      },
    }),
  );
  expect(response.status, await response.text()).toBe(200);
}
