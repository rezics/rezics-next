import { createKernelClient, createLibraryReader, LibraryRequestError } from '@rezics/client';
import type { LibraryReader, LibraryScope } from '@rezics/library-contract';
import type { CloudContext } from './cloud-context';
import { syncOrigin } from './sync-store';

type ResourceConnection = Pick<CloudContext, 'catalogUrl' | 'currentAccount' | 'authorize'> & {
  fetcher?: typeof fetch;
};

export function createResourceCloud(ctx: ResourceConnection, accountId: string, signal?: AbortSignal): LibraryReader {
  const owner = ctx.currentAccount();
  if (!owner || owner.accountId !== accountId || owner.signal.aborted || signal?.aborted)
    throw new LibraryRequestError(401);
  const boundary = owner.signal;
  const origin = syncOrigin(ctx.catalogUrl);
  const expired = new AbortController();
  const lifetime = AbortSignal.any([boundary, expired.signal, ...(signal ? [signal] : [])]);
  let session: string | undefined;

  function check() {
    const current = ctx.currentAccount();
    if (lifetime.aborted || current?.accountId !== accountId || current.signal !== boundary)
      throw new LibraryRequestError(401);
  }

  async function run<T>(
    scope: LibraryScope,
    permission: 'library_resource:read' | 'library_resource:write',
    send: (reader: LibraryReader) => Promise<T>,
  ) {
    if (scope === 'local') throw new LibraryRequestError(400);
    check();
    const access = await ctx.authorize([permission]);
    check();
    if (access.accountId !== accountId || access.signal.aborted) throw new LibraryRequestError(401);
    const active = AbortSignal.any([lifetime, access.signal]);
    const client = createKernelClient(origin, {
      fetch: access.signedFetch(ctx.fetcher),
      ...(session !== undefined && { session }),
      onSession(next) {
        if (!active.aborted) session = next;
      },
    });
    try {
      const value = await send(createLibraryReader(client, accountId, active));
      check();
      active.throwIfAborted();
      if (JSON.stringify(value).includes(access.token)) throw new LibraryRequestError(502);
      return value;
    } catch (error) {
      // A device rejection ends this reader, including any other responses still in transit.
      // A team refusal (403) applies only to the requested operation.
      if (active.aborted || (error instanceof LibraryRequestError && error.status === 401)) {
        expired.abort();
        throw new LibraryRequestError(401);
      }
      if (error instanceof LibraryRequestError) throw error;
      check();
      throw new LibraryRequestError(503);
    }
  }

  return {
    find(query) {
      const input = { ...query };
      return run(input.scope, 'library_resource:read', (reader) => reader.find(input));
    },
    get: (scope, id) => run(scope, 'library_resource:read', (reader) => reader.get(scope, id)),
    save(change) {
      const input = structuredClone(change);
      return run(input.scope, 'library_resource:write', (reader) => reader.save(input));
    },
  };
}
