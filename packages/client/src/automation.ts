import { isPublisherKeyId, PUBLISHER_CLIENT_ID, PUBLISHER_SCOPES } from '@rezics/auth-contract';
import { accountKeyIssuerOrigin, assertion, CredentialInputError, readAccountKey } from './account-key.ts';

export type PublishingTokenOptions = {
  accountKeyPath: string;
  account: string;
  authOrigin: string;
  issuerOrigin?: string;
  fetch?: typeof fetch;
  signal?: AbortSignal;
};

function origin(value: string): string {
  const url = new URL(value);
  if (
    url.origin !== value ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new CredentialInputError();
  return url.origin;
}

class PublisherSignInError extends Error {
  constructor(readonly status: number) {
    super('Publishing account authentication failed');
  }
}

async function tokenBody(response: Response): Promise<{ accessToken: string; expires: number }> {
  const reader = response.body?.getReader();
  if (!reader) throw new PublisherSignInError(response.status);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) break;
      bytes += next.value.byteLength;
      if (bytes > 64 * 1024) throw new PublisherSignInError(response.status);
      chunks.push(next.value);
    }
    const reply = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
    if (
      !reply ||
      reply.token_type !== 'Bearer' ||
      typeof reply.access_token !== 'string' ||
      !/^[A-Za-z0-9._~-]+$/.test(reply.access_token) ||
      !Number.isSafeInteger(reply.expires_in) ||
      reply.expires_in <= 0
    )
      throw new PublisherSignInError(response.status);
    return { accessToken: reply.access_token, expires: reply.expires_in };
  } catch {
    throw new PublisherSignInError(response.status);
  } finally {
    await reader.cancel().catch(() => {});
  }
}

/** Cache only in process. All callers share one renewal. An expired Auth
 * session reauthenticates with the bot's own key, never a contributor token. */
export async function createPublishingTokenProvider(
  options: PublishingTokenOptions,
): Promise<(fresh?: boolean) => Promise<string>> {
  const auth = origin(options.authOrigin);
  const issuer = origin(accountKeyIssuerOrigin(auth, process.env, options.issuerOrigin));
  const account = options.account;
  const signal = options.signal;
  const upstream = options.fetch ?? globalThis.fetch;
  const key = await readAccountKey(options.accountKeyPath);
  if (
    !isPublisherKeyId(key.kid) ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(account)
  )
    throw new CredentialInputError();
  let cookie: string | undefined;
  let token: string | undefined;
  let renewAt = 0;
  let renewing: Promise<string> | undefined;
  const request = async (path: '/token' | '/signin/key', body: unknown) => {
    const timeout = AbortSignal.timeout(15_000);
    const response = await upstream(
      new Request(auth + path, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: {
          'content-type': 'application/json',
          origin: issuer,
          ...(path === '/token' && cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
    if (path === '/signin/key' || !response.ok) await response.body?.cancel().catch(() => {});
    if (!response.ok) throw new PublisherSignInError(response.status);
    return response;
  };
  const renew = async () => {
    const started = Date.now();
    const issue = async () => tokenBody(await request('/token', {}));
    let value: Awaited<ReturnType<typeof issue>> | undefined;
    if (cookie) {
      try {
        value = await issue();
      } catch (error) {
        if (!(error instanceof PublisherSignInError) || error.status !== 401) throw error;
        cookie = undefined;
      }
    }
    if (!value) {
      const reply = await request('/signin/key', {
        account_id: account,
        client_id: PUBLISHER_CLIENT_ID,
        scope: PUBLISHER_SCOPES,
        assertion: await assertion(account, issuer, key, started),
      });
      const first = reply.headers.get('set-cookie')?.split(';', 1)[0]?.trim();
      if (!first || first.length > 4096 || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+=[\x21-\x3a\x3c-\x7e]+$/.test(first))
        throw new PublisherSignInError(reply.status);
      cookie = first;
      value = await issue();
    }
    signal?.throwIfAborted();
    token = value.accessToken;
    renewAt = started + Math.min(240_000, value.expires * 800);
    return token;
  };
  return async (fresh = false) => {
    signal?.throwIfAborted();
    if (!fresh && token && Date.now() < renewAt) return token;
    renewing ??= renew().finally(() => {
      renewing = undefined;
    });
    return renewing;
  };
}
