import { prepareReaderSession } from '../session/request';
import type { SessionEnv } from '../session/client';

const privateHeaders = {
  'cache-control': 'private, no-store, no-transform',
  'x-robots-tag': 'noindex, nofollow',
  'x-content-type-options': 'nosniff',
};
const reject = (status: number) => new Response(null, { status, headers: privateHeaders });

/** A fixed same-origin Website bridge. Never forward a browser-selected destination, bearer or cookie. */
export async function presenceResponse(request: Request, env: Partial<SessionEnv> & { KERNEL_ORIGIN?: string }) {
  const match = /^\/api\/presence\/(preferences|heartbeat|leave|snapshot|stream)$/.exec(new URL(request.url).pathname);
  const viewer = request.headers.get('X-Presence-Viewer');
  if (!match || request.method !== 'POST') return reject(404);
  if (!viewer || request.headers.has('authorization') || !request.headers.get('X-CSRF-Token')) return reject(403);
  if (!env.KERNEL_ORIGIN) return reject(503);
  if (!request.body || request.headers.get('content-type') !== 'application/json') return reject(400);
  const session = await prepareReaderSession(request, env, viewer);
  if (session.kind !== 'ready') return reject(session.kind === 'denied' ? 403 : 503);
  const operation = match[1]!;
  const bytes = new Uint8Array(12288);
  const reader = request.body.getReader();
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        await reader.cancel();
        return reject(413);
      }
      bytes.set(value, length);
      length += value.length;
    }
    const prefs = operation === 'preferences';
    const read = prefs && new TextDecoder().decode(bytes.subarray(0, length)) === 'null';
    const response = await fetch(new URL('/v1/presence/' + operation, env.KERNEL_ORIGIN), {
      method: read ? 'GET' : prefs ? 'PUT' : 'POST',
      headers: { authorization: session.authorization, 'content-type': 'application/json' },
      ...(read ? {} : { body: bytes.slice(0, length) }),
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(operation === 'stream' ? 75000 : 7000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      return reject(response.status);
    }
    return new Response(response.body, {
      headers: { ...privateHeaders, 'content-type': operation === 'stream' ? 'text/event-stream' : 'application/json' },
    });
  } catch {
    return reject(503);
  } finally {
    reader.releaseLock();
  }
}
