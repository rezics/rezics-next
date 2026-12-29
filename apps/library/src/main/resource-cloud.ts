import { createKernelClient, createLibraryReader, LibraryRequestError, type KernelClient } from '@rezics/client';
import {
  isLibraryScope,
  type LibraryDesktopApi,
  type LibraryReader,
  type LibraryScope,
  type LibraryTeams,
} from '@rezics/library-contract';
import type { CloudContext } from './cloud-context';
import { continuation } from './resource-requests';
import { syncOrigin } from './sync-store';

type ResourceConnection = Pick<CloudContext, 'catalogUrl' | 'currentAccount' | 'authorize'> & {
  fetcher?: typeof fetch;
};

type ResourcePermission = 'library_resource:read' | 'library_resource:write';

async function readTeams(
  client: KernelClient,
  accountId: string,
  active: AbortSignal,
  cursor?: string,
): Promise<LibraryTeams> {
  const signal = AbortSignal.any([active, AbortSignal.timeout(15_000)]);
  signal.throwIfAborted();
  const { data, status } = await client.me.managedAccounts.get({
    query: cursor === undefined ? {} : { organizationsCursor: cursor },
    fetch: { signal, cache: 'no-store', redirect: 'error' },
  });
  signal.throwIfAborted();
  if (status !== 200) throw new LibraryRequestError(status);
  if (
    data?.viewer?.state !== 'current' ||
    data.viewer.account?.kind !== 'actor' ||
    data.account?.kind !== 'actor' ||
    !data.organizations
  )
    throw new LibraryRequestError(502);
  if (data.viewer.account.id !== accountId || data.account.id !== accountId) throw new LibraryRequestError(401);
  if (data.organizations.state !== 'ready') throw new LibraryRequestError(503);
  const { items, next } = data.organizations;
  if (
    !Array.isArray(items) ||
    items.length > 20 ||
    next === undefined ||
    next === cursor ||
    (next !== null && !continuation(next))
  )
    throw new LibraryRequestError(502);

  // A filtered page can be empty. Keep its continuation, never the private operator or viewer records.
  const teams: LibraryTeams['items'] = [];
  for (const item of items) {
    if (item?.navigation?.state !== 'admitted') continue;
    const { account, role } = item;
    if (
      account?.kind !== 'organization' ||
      typeof account.id !== 'string' ||
      !isLibraryScope(`organization:${account.id}`) ||
      (role !== 'owner' && role !== 'member') ||
      (account.displayName !== null && typeof account.displayName !== 'string') ||
      (account.handle !== null && typeof account.handle !== 'string')
    )
      throw new LibraryRequestError(502);
    const { id, displayName, handle } = account;
    teams.push({ id, displayName, handle, owner: role === 'owner' });
  }
  return { items: teams, next };
}

export function createResourceCloud(
  ctx: ResourceConnection,
  accountId: string,
  signal?: AbortSignal,
): LibraryReader & Pick<LibraryDesktopApi, 'teams'> {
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

  async function withClient<T>(
    permission: ResourcePermission | 'account:read',
    send: (client: KernelClient, active: AbortSignal) => Promise<T>,
  ) {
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
      const value = await send(client, active);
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

  async function run<T>(
    scope: LibraryScope,
    permission: ResourcePermission,
    send: (reader: LibraryReader) => Promise<T>,
  ) {
    if (scope === 'local') throw new LibraryRequestError(400);
    return withClient(permission, (client, active) => send(createLibraryReader(client, accountId, active)));
  }

  return {
    async teams(cursor) {
      if (!continuation(cursor)) throw new LibraryRequestError(400);
      return withClient('account:read', (client, active) => readTeams(client, accountId, active, cursor));
    },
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
