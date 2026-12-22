import { readAuthConsentConfig } from '../access/auth-consent.ts';
import type { CommittedSessionRevocationWorkflow } from '../access/session-revocation-work.ts';

/** The ordinary worker already uses this private origin for current consent.
 * Deliver only the committed continuation on its fixed sibling path. */
export function privateWorkAuth(
  env: Readonly<Record<string, string | undefined>>,
  send: (url: URL, init: RequestInit) => Promise<Response> = fetch,
): { sessionRevocation?: CommittedSessionRevocationWorkflow } {
  const config = readAuthConsentConfig(env);
  if (!config) return {};
  const endpoint = new URL('/internal/v1/session-revocations:resume', config.url);
  return {
    sessionRevocation: {
      async resumeCommittedSessionRevocation({ accountId, operationKey }) {
        const requestId = crypto.randomUUID();
        const response = await send(endpoint, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
          cache: 'no-store',
          headers: {
            'content-type': 'application/json',
            'CF-Access-Client-Id': config.serviceTokenId,
            'CF-Access-Client-Secret': config.serviceTokenSecret,
            'x-rezics-delivery': requestId,
          },
          body: JSON.stringify({ accountId, operationKey }),
        });
        await response.body?.cancel().catch(() => {});
        if (response.status !== 204 || response.headers.get('x-rezics-delivery') !== requestId)
          throw new Error('Committed Auth session revocation was not acknowledged');
      },
    },
  };
}
