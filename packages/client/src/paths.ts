import type {
  CreateNamespace,
  PathBinding,
  PathClaim,
  PathEdit,
  PathList,
  PathLookup,
  PathNamespace,
  PathPage,
  PathTarget,
  UpdateNamespace,
} from '@rezics/operations/paths';
import type { KernelClient } from './index.ts';

export class PathError extends Error {
  constructor(readonly status: number) {
    super(`Path request failed (${status}).`);
    this.name = 'PathError';
  }
}

function transport(signal?: AbortSignal): RequestInit {
  return { cache: 'no-store', redirect: 'error', ...(signal ? { signal } : {}) };
}

function unwrap<T>(response: { status: number; data: T | null }): T {
  if (response.status !== 200 || !response.data) throw new PathError(response.status === 200 ? 502 : response.status);
  return response.data;
}

function identity({ family, id, zoneId }: PathTarget) {
  return { family, id, ...(zoneId ? { zoneId } : {}) };
}

/** Use one key per intent. Pass the same key on a transport retry. */
export function paths(client: KernelClient) {
  const api = client.paths;
  function write(key?: string) {
    return { headers: { 'idempotency-key': JSON.stringify(key ?? crypto.randomUUID()) }, fetch: transport() };
  }
  async function change(
    input:
      | (PathEdit & { action: 'retire' | 'primary' })
      | (PathEdit & { action: 'rename'; newPath: string })
      | (PathClaim & { action: 'claim' })
      | (CreateNamespace & { action: 'create' })
      | (UpdateNamespace & { action: 'update' }),
    key?: string,
  ) {
    return unwrap(await api.commands.post(input, write(key)));
  }
  async function entry(
    input:
      | (PathEdit & { action: 'primary' })
      | (PathEdit & { action: 'rename'; newPath: string })
      | (PathClaim & { action: 'claim' }),
    key?: string,
  ): Promise<PathBinding> {
    const result = await change(input, key);
    if (!('target' in result)) throw new PathError(502);
    return result;
  }
  async function namespace(
    input: (CreateNamespace & { action: 'create' }) | (UpdateNamespace & { action: 'update' }),
    key?: string,
  ): Promise<PathNamespace> {
    const result = await change(input, key);
    if (!('policy' in result)) throw new PathError(502);
    return result;
  }

  return {
    async resolve({ namespaceId, namespaceKind, path }: PathLookup, signal?: AbortSignal): Promise<PathBinding> {
      const query = {
        path,
        ...(namespaceId !== undefined ? { namespaceId } : {}),
        ...(namespaceKind ? { namespaceKind } : {}),
      };
      return unwrap(await api.resolve.get({ query, fetch: transport(signal) }));
    },
    async get(id: string, signal?: AbortSignal): Promise<PathNamespace> {
      return unwrap(await api.namespace.get({ query: { id }, fetch: transport(signal) }));
    },
    async namespaces(
      query: { ownerId?: string; after?: string } = {},
      signal?: AbortSignal,
    ): Promise<PathPage<PathNamespace>> {
      return unwrap(await api.namespaces.get({ query, fetch: transport(signal) }));
    },
    async list({ target, ...query }: PathList, signal?: AbortSignal): Promise<PathPage<PathBinding>> {
      return unwrap(
        await api.bindings.get({
          query: {
            ...query,
            ...(target
              ? { family: target.family, id: target.id, ...(target.zoneId ? { zoneId: target.zoneId } : {}) }
              : {}),
          },
          fetch: transport(signal),
        }),
      );
    },
    create(input: CreateNamespace, key?: string) {
      return namespace({ ...input, action: 'create' }, key);
    },
    update(input: UpdateNamespace, key?: string) {
      return namespace({ ...input, action: 'update' }, key);
    },
    claim({ namespaceId, path, target }: PathClaim, key?: string) {
      return entry({ action: 'claim', namespaceId, path, target: identity(target) }, key);
    },
    rename({ namespaceId, path, revision, newPath }: PathEdit & { newPath: string }, key?: string) {
      return entry({ action: 'rename', namespaceId, path, revision, newPath }, key);
    },
    setPrimary({ namespaceId, path, revision }: PathEdit, key?: string) {
      return entry({ action: 'primary', namespaceId, path, revision }, key);
    },
    async retire({ namespaceId, path, revision }: PathEdit, key?: string): Promise<{ retired: true }> {
      const result = await change({ action: 'retire', namespaceId, path, revision }, key);
      if (!('retired' in result)) throw new PathError(502);
      return { retired: true };
    },
  };
}
