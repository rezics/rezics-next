import {
  AUTH_READING_PREVIEW_CLIENT_ID,
  AUTH_READING_PREVIEW_SCOPES,
  isConnectBookId,
  isInteractiveAuthenticationMethods,
  validConnectReadingPreview,
  type AuthSessionPort,
  type TrustedAccessPorts,
} from '@rezics/auth-contract';
import { requireAccessDeadline } from './unavailable.ts';

export type ConnectLibrary = { handle(request: Request): Promise<Response> | Response };

// Installed only by the trusted Account deployment when the Website is present.
// Use the same admitted bearer and fixed Library request as the in-process host.
export function remoteConnectLibrary(
  origin: string,
  audience: string,
  send: (request: Request) => Promise<Response> = fetch,
): ConnectLibrary {
  const endpoint = new URL(origin);
  if (endpoint.origin !== origin || endpoint.protocol !== 'https:' || origin !== audience)
    throw new Error('Invalid Library origin');
  return {
    async handle(request) {
      const url = new URL(request.url);
      const prefix = '/v1/libraryEntries/';
      if (
        request.method !== 'GET' ||
        url.origin !== 'https://kernel.internal' ||
        !url.pathname.startsWith(prefix) ||
        !isConnectBookId(url.pathname.slice(prefix.length)) ||
        url.search !== '?view=FULL' ||
        !request.headers.has('authorization')
      )
        throw new Error('Invalid Library preview request');
      const response = await send(
        new Request(origin + url.pathname + url.search, {
          headers: { authorization: request.headers.get('authorization')! },
          cache: 'no-store',
          signal: request.signal,
          redirect: 'error',
        }),
      );
      if (response.status !== 200) return response;
      if (
        !response.body ||
        response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json'
      ) {
        await response.body?.cancel();
        throw new Error('Invalid Library preview response');
      }
      let remaining = 1_048_576;
      return new Response(
        response.body.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, stream) {
              remaining -= chunk.byteLength;
              if (remaining < 0) throw new Error('Oversized Library preview response');
              stream.enqueue(chunk);
            },
          }),
        ),
      );
    },
  };
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** One request through the configured Library route. Neither caller input
 * nor the requesting application's callback can select a host, path or headers. */
export function connectReadingPreview(
  kernel: ConnectLibrary,
  accessTokenForProof: AuthSessionPort['internal']['accessTokenForProof'],
): NonNullable<TrustedAccessPorts['readConnectReadingPreview']> {
  return async ({ human, subjectId, deadline }) => {
    if (
      !isConnectBookId(subjectId) ||
      human.client_id !== AUTH_READING_PREVIEW_CLIENT_ID ||
      !isInteractiveAuthenticationMethods(human.amr) ||
      human.scope.length !== AUTH_READING_PREVIEW_SCOPES.length ||
      !AUTH_READING_PREVIEW_SCOPES.every((scope) => human.scope.includes(scope))
    )
      return null;
    requireAccessDeadline(deadline);
    const bearer = await accessTokenForProof(human);
    requireAccessDeadline(deadline);
    const response = await kernel.handle(
      new Request('https://kernel.internal/v1/libraryEntries/' + subjectId + '?view=FULL', {
        headers: { authorization: 'Bearer ' + bearer },
        signal: AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        redirect: 'error',
      }),
    );
    if (response.status !== 200) {
      await response.body?.cancel();
      return null;
    }
    const data: unknown = await response.json();
    requireAccessDeadline(deadline);
    if (!object(data) || !object(data.libraryEntry)) return null;
    const { subject, state, subjectId: entrySubject } = data.libraryEntry;
    if (entrySubject !== subjectId || !object(subject) || subject.id !== subjectId) return null;
    const preview = {
      subject_id: subjectId,
      subject_type: subject.type,
      title: object(subject.label) ? subject.label.value : subject.label,
      state,
    };
    return validConnectReadingPreview(preview) ? preview : null;
  };
}
