import type { SavePage } from '@rezics/narrata';
import { expect } from 'bun:test';
import type { Page } from 'playwright';

/** Let the private browser send the real PUT through its own HTTPS connection.
 * Drop its response after the Website has read back the committed page. */
export async function interruptSave(page: Page, endpoint: string, choose: () => Promise<void>) {
  const client = await page.context().newCDPSession(page);
  try {
    const result = Promise.withResolvers<{ committed: SavePage; body: string }>();
    client.on('Fetch.requestPaused', async ({ request, requestId, responseStatusCode }) => {
      try {
        if (request.method !== 'PUT') {
          await client.send('Fetch.continueRequest', { requestId });
          return;
        }
        if (responseStatusCode !== 200 || !request.postData)
          throw new Error('Expected a successful Website save before interruption, received ' + responseStatusCode);
        const response = await client.send('Fetch.getResponseBody', { requestId });
        const bytes = response.base64Encoded ? Buffer.from(response.body, 'base64').toString() : response.body;
        const committed = JSON.parse(bytes) as SavePage;
        await client.send('Fetch.failRequest', { requestId, errorReason: 'Failed' });
        result.resolve({ committed, body: request.postData });
      } catch (error) {
        result.reject(error);
      }
    });
    await client.send('Fetch.enable', {
      patterns: [{ urlPattern: new URL(endpoint, page.url()).href + '*', requestStage: 'Response' }],
    });
    const [receipt] = await Promise.all([
      result.promise,
      choose(),
      page.getByRole('button', { name: 'Retry and verify save', exact: true }).waitFor(),
    ]);
    expect(receipt.committed.writable).toBe(true);
    return receipt;
  } finally {
    await client.detach();
  }
}
