import { parseReaderPosition, READ_POSITION_LIMIT_BYTES, type ReaderPosition } from '@rezics/progress';
import { AgentError } from './runtime.ts';

export type AudiobookshelfBinding = { origin: string; userId: string; libraryItemId: string };

const accountLimit = 4 * 1024 * 1024;
const validId = (value: unknown) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

function captureBinding(binding: AudiobookshelfBinding): AudiobookshelfBinding | null {
  try {
    const { origin, userId, libraryItemId } = binding;
    if (typeof origin !== 'string' || origin.length > 2048 || !validId(userId) || !validId(libraryItemId)) return null;
    const url = new URL(origin);
    if (
      url.origin !== origin ||
      (url.protocol !== 'https:' &&
        !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
    )
      return null;
    return { origin, userId, libraryItemId };
  } catch {
    return null;
  }
}

export function validateAudiobookshelfBinding(binding: AudiobookshelfBinding): boolean {
  return captureBinding(binding) !== null;
}

/** Count decoded bytes even for compressed or chunked replies. Discard error and oversized bodies. */
async function readText(response: Response, url: string, limit: number, signal: AbortSignal): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    if (
      response.status !== 200 ||
      response.redirected ||
      (response.url && response.url !== url) ||
      Number(response.headers.get('content-length')) > limit
    )
      throw new Error();
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let text = '';
    let bytes = 0;
    while (true) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) return text + decoder.decode();
      bytes += value.byteLength;
      if (bytes > limit) throw new Error();
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}

// /api/me can include a token, library history and bookmarks. Nothing from this body crosses the account check.
function matchesUser(text: string, userId: string): boolean {
  const user = JSON.parse(text);
  return user?.id === userId && user.isActive !== false && user.isLocked !== true;
}

/** Trusted host only. Both reads belong to the captured account, origin and one library item. */
export async function readAudiobookshelf(
  binding: AudiobookshelfBinding,
  token: string,
  signal: AbortSignal,
  transport: typeof fetch = globalThis.fetch,
): Promise<{ position: ReaderPosition; updatedAt: number }> {
  const source = captureBinding(binding);
  if (!source || typeof token !== 'string' || token.length > 8192 || !/^[A-Za-z0-9._~+/-]+=*$/.test(token))
    throw new AgentError('Check the Audiobookshelf connection settings.');

  try {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
    async function get(url: string, limit: number) {
      deadline.throwIfAborted();
      const response = await transport(url, {
        method: 'GET',
        headers: { accept: 'application/json', authorization: 'Bearer ' + token },
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        signal: deadline,
      });
      return readText(response, url, limit, deadline);
    }

    const me = source.origin + '/api/me';
    if (!matchesUser(await get(me, accountLimit), source.userId)) throw new Error();
    const position = parseReaderPosition(
      await get(me + '/progress/' + source.libraryItemId, READ_POSITION_LIMIT_BYTES),
    );
    deadline.throwIfAborted();
    if (position?.source !== 'Audiobookshelf' || position.reference !== source.libraryItemId || !position.updatedAt)
      throw new Error();
    const updatedAt = Date.parse(position.updatedAt);
    if (!(updatedAt > 0)) throw new Error();
    return { position, updatedAt };
  } catch {
    // Transport exceptions, abort reasons and JSON diagnostics can all contain private data.
    throw new AgentError('Audiobookshelf account or progress unavailable.');
  }
}
