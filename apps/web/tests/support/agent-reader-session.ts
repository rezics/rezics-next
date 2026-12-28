import type { SessionEnv } from '../../src/session/client';

export const alice = 'reader-a';
export const bob = 'reader-b';
const ids = new Map([
  [alice, 'a'.repeat(43)],
  [bob, 'b'.repeat(43)],
]);
const readers = new Map([...ids].map(([reader, id]) => [id, reader]));

export function requestFor(reader: string | null, signal?: AbortSignal): Request {
  const id = reader ? ids.get(reader) : undefined;
  const init: RequestInit = {};
  if (id) init.headers = { cookie: `__Host-rezics_session=${id}` };
  if (signal) init.signal = signal;
  return new Request('https://rezics.test/en/_server/agent-reader', init);
}

export function agentReaderSession() {
  function gate() {
    return { entered: Promise.withResolvers<void>(), release: Promise.withResolvers<void>() };
  }
  let nextPreparationGate: ReturnType<typeof gate> | undefined;
  let preparing: ReturnType<typeof gate> | undefined;
  const env = {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://api.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'website',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        signedIn: async () => {
          const subject = readers.get(id);
          return subject ? { signedIn: true, subject, csrfToken: 'csrf' } : { signedIn: false, csrfToken: null };
        },
        credential: async () => {
          const pending = nextPreparationGate;
          if (pending) {
            nextPreparationGate = undefined;
            preparing = pending;
            pending.entered.resolve();
            try {
              await pending.release.promise;
            } finally {
              preparing = undefined;
            }
          }
          const subject = readers.get(id);
          return subject
            ? { status: 'active' as const, subject, accessToken: `${subject}-access-token`, csrfToken: null }
            : { status: 'absent' as const };
        },
      }),
    },
  } as unknown as Partial<SessionEnv>;

  return {
    env,
    delayNextPreparation() {
      nextPreparationGate = gate();
      return nextPreparationGate;
    },
    releasePreparation() {
      preparing?.release.resolve();
      nextPreparationGate?.release.resolve();
      nextPreparationGate = undefined;
    },
  };
}
