import { AsyncLocalStorage } from 'node:async_hooks';

type Publication = { etag: string; retain: (encoded: string) => void };
type Observation = { request: Request; publication?: Publication; closed?: boolean };
const observations = new AsyncLocalStorage<Observation>();
const maxBodyBytes = 65_536;

/** Register a candidate from the route. Only a successful, normalized GET
 * on this invocation can supply the bytes. Never re-run the route codec. */
export function observePublicBody(request: Request, etag: string, retain: Publication['retain']) {
  const current = observations.getStore();
  if (!current || current.request !== request || current.closed) return;
  if (current.publication) {
    current.closed = true;
    return;
  }
  current.publication = { etag, retain };
}

async function recordBody(request: Request, response: Response, publication: Publication) {
  if (
    request.signal.aborted ||
    response.status !== 200 ||
    !response.body ||
    response.bodyUsed ||
    response.headers.get('etag') !== publication.etag ||
    response.headers.get('cache-control') !== 'no-cache' ||
    response.headers.has('set-cookie') ||
    response.headers.has('content-encoding') ||
    response.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json' ||
    Number(response.headers.get('content-length')) > maxBodyBytes
  )
    return;
  const reader = response.clone().body!.getReader();
  const text = new TextDecoder('utf-8', { fatal: true });
  let encoded = '';
  let size = 0;
  try {
    while (!request.signal.aborted) {
      const { done, value } = await reader.read();
      if (done) {
        if (size && !request.signal.aborted) publication.retain(encoded + text.decode());
        return;
      }
      size += value.byteLength;
      if (size > maxBodyBytes) return;
      encoded += text.decode(value, { stream: true });
    }
  } finally {
    // Cancelling one side of a tee can wait for the client to consume the other.
    void reader.cancel().catch(() => {});
  }
}

export async function withPublicBodyObservation(request: Request, dispatch: () => Promise<Response>) {
  const current: Observation = { request };
  try {
    const response = await observations.run(current, dispatch);
    const publication = current.closed ? undefined : current.publication;
    current.closed = true;
    if (publication) {
      try {
        await recordBody(request, response, publication);
      } catch {
        /* A failed optional capture cannot change the native response. */
      }
    }
    return response;
  } finally {
    current.closed = true;
    delete current.publication;
  }
}
