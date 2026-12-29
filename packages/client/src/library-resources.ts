import {
  isLibraryId,
  isLibraryPage,
  isLibraryQuery,
  isLibraryReceipt,
  isLibraryResource,
  isLibraryScope,
  isLibraryWrite,
  matchesLibraryQuery,
  type LibraryReader,
} from '@rezics/library-contract';
import type { KernelClient } from './index.ts';

export class LibraryRequestError extends Error {
  constructor(readonly status: number) {
    super(`Library resource request failed (${status}).`);
    this.name = 'LibraryRequestError';
  }
}

/** Bind one authenticated viewer to personal and organization resources for this session. */
export function createLibraryReader(client: KernelClient, accountId: string, signal?: AbortSignal): LibraryReader {
  if (typeof accountId !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(accountId))
    throw new LibraryRequestError(400);
  const resources = client.accounts({ accountId })['library-resources'];

  async function request(send: (init: RequestInit) => Promise<{ status: number; data: unknown }>) {
    const timeout = AbortSignal.timeout(15_000);
    const active = signal ? AbortSignal.any([signal, timeout]) : timeout;
    active.throwIfAborted();
    const result = await send({ signal: active, cache: 'no-store', redirect: 'error' }).catch((error) => {
      active.throwIfAborted();
      // A JSON parser's message can include private response text.
      if (error instanceof SyntaxError) throw new LibraryRequestError(502);
      throw error;
    });
    // A transport can finish parsing an already received body after sign-out.
    active.throwIfAborted();
    if (result.status !== 200) throw new LibraryRequestError(result.status);
    return result.data;
  }

  return {
    async find(input) {
      if (!isLibraryQuery(input) || input.scope === 'local') throw new LibraryRequestError(400);
      const query = { ...input };
      const data = await request((fetch) => resources.get({ query, fetch }));
      if (
        !isLibraryPage(data) ||
        data.items.length > (query.limit ?? 24) ||
        data.next === query.cursor ||
        data.items.some(
          (item, index) => !matchesLibraryQuery(item, query) || (index > 0 && data.items[index - 1]!.id >= item.id),
        )
      )
        throw new LibraryRequestError(502);
      return data;
    },

    async get(scope, id) {
      if (!isLibraryScope(scope) || scope === 'local' || !isLibraryId(id)) throw new LibraryRequestError(400);
      const data = await request((fetch) => resources({ id }).get({ query: { scope }, fetch }));
      if (!data || typeof data !== 'object' || !('resource' in data) || Object.keys(data).length !== 1)
        throw new LibraryRequestError(502);
      const { resource } = data;
      if (resource !== null && (!isLibraryResource(resource) || resource.id !== id)) throw new LibraryRequestError(502);
      return resource;
    },

    async save(change) {
      if (!isLibraryWrite(change) || change.scope === 'local') throw new LibraryRequestError(400);
      const { id, scope, expectedRevision, commandId, draft } = structuredClone(change);
      const data = await request((fetch) =>
        resources({ id }).put(
          { scope, expectedRevision, draft },
          { headers: { 'idempotency-key': JSON.stringify(commandId) }, fetch },
        ),
      );
      if (!isLibraryReceipt(data) || data.id !== id || data.revision !== expectedRevision + 1)
        throw new LibraryRequestError(502);
      return data;
    },
  };
}
