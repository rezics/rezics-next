import { paths, PathError } from '@rezics/client';
import { pickZoneName, isZoneRoute } from '@rezics/composition';
import { getLocale, locales } from '../paraglide/runtime.js';
import type { PathChoice } from './selection';
import { targetProjection } from './projection';
import {
  PATH_FAMILIES,
  PATH_GRANT_LIMIT,
  PATH_MAX_BYTES,
  PATH_POLICIES,
  ROOT_NAMESPACE_ID,
  type PathTarget,
} from '@rezics/operations/paths';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, type SessionEnv } from '../kernel/client';
import { directKernelFetch } from '../kernel/direct-fetch';
import { readPageAuthors } from '../identity/read';
import { readWithin } from '../kernel/read-deadline';
import type { AccountIdentity as AccountChoice } from '../accounts/reference';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { prepareExpectedReader } from '../session/expected-reader';
import { selectedTarget, type PathSearch } from './address';

const uuid = v.pipe(v.string(), v.uuid());
const field = (max: number) => v.pipe(v.string(), v.nonEmpty(), v.maxLength(max));
const path = field(PATH_MAX_BYTES);
const page = v.exactOptional(field(4096));
const family = v.picklist(PATH_FAMILIES);
const namespaceId = v.exactOptional(uuid);
const searchFields = v.object({
  namespaceId,
  owners: v.exactOptional(v.literal('yes')),
  ownerId: v.exactOptional(uuid),
  family: v.exactOptional(family),
  targetId: v.exactOptional(field(256)),
  zoneId: v.exactOptional(uuid),
  prefix: v.exactOptional(path),
  after: page,
  rootsAfter: page,
});
export function readPathSearch(input: unknown): PathSearch {
  const search = v.parse(searchFields, input);
  if (!!search.targetId !== !!search.family || !!search.zoneId !== (search.family === 'zone-page'))
    throw new Error('Invalid Path target');
  return search;
}

async function reader() {
  const request = getRequest();
  setResponseHeader('cache-control', 'private, no-store');
  await prepareSession(request, env as Partial<SessionEnv>);
  const viewer = sessionSubject(request);
  const csrfToken = requestCsrfToken(request);
  const authorization = viewer ? (viewerCredential(request) ?? undefined) : undefined;
  const client = kernelClient(undefined, authorization, directKernelFetch);
  return { api: paths(client), client, authorization, viewer, csrfToken, signal: request.signal };
}

const status = (error: unknown) => (error instanceof PathError ? error.status : 503);

// Public names are optional. Never drop an existing grant because its label could not be read.
async function pathAccounts(client: ReturnType<typeof kernelClient>, ids: string[], signal: AbortSignal) {
  const accounts: Record<string, AccountChoice> = {};
  if (ids.length) {
    const rows = await readWithin((current) => readPageAuthors(client, ids, current), signal, 2000).catch(() => null);
    signal.throwIfAborted();
    for (const id of ids) {
      const account = rows?.[id];
      if (account?.state === 'active') {
        const { kind, displayName, handle } = account;
        accounts[id] = { id, kind, displayName, handle };
      }
    }
  }
  return accounts;
}

export const readPaths = createServerFn({ method: 'GET' })
  .validator((value: PathSearch) => readPathSearch(value))
  .handler(async ({ data }) => {
    try {
      const { api, client, authorization, viewer, csrfToken, signal } = await reader();
      if (!viewer || !authorization || !csrfToken) return { kind: 'failed' as const, status: 401 };
      const { ownerId, namespaceId, prefix, after, rootsAfter } = data;
      if (data.owners) {
        const { status, data: inventory } = await client.me.managedAccounts.get({
          query: after ? { organizationsCursor: after } : {},
          fetch: { signal },
        });
        if (
          status !== 200 ||
          !inventory ||
          inventory.viewer.account.id !== viewer ||
          inventory.organizations.state !== 'ready'
        )
          return { kind: 'failed' as const, status: 503 };
        const { items, next } = inventory.organizations;
        const organizations = items
          .filter((item) => item.role === 'owner' && item.navigation?.state === 'admitted')
          .map((item) => item.account);
        return { kind: 'organizations' as const, viewer, csrfToken, organizations, next };
      }
      const target = selectedTarget(data);
      async function selected(rows: { target: PathTarget }[] = []) {
        if (!target) return null;
        const current = rows.find(
          ({ target: item }) => item.family === target.family && item.id === target.id && item.zoneId === target.zoneId,
        )?.target;
        return current ?? (await targetProjection(client, target, getLocale(), signal));
      }
      const next = after ? { after } : {};
      const roots = (candidate: PathTarget) =>
        api
          .list(
            {
              namespaceId: ROOT_NAMESPACE_ID,
              target: candidate,
              ...(rootsAfter ? { after: rootsAfter } : {}),
            },
            signal,
          )
          .catch(() => null);
      if (namespaceId) {
        const namespace = await api.get(namespaceId, signal);
        const ids = namespace.ownerId === viewer ? [] : [namespace.ownerId];
        if (namespace.role === 'owner') ids.push(...namespace.grants.map((grant) => grant.accountId));
        const [bindings, entrances, accounts] = await Promise.all([
          api.list({ namespaceId, ...(prefix ? { prefix } : {}), ...(target ? { target } : {}), ...next }, signal),
          roots({ family: 'namespace', id: namespaceId }),
          pathAccounts(client, ids, signal),
        ]);
        return {
          kind: 'namespace' as const,
          viewer,
          csrfToken,
          namespace,
          bindings,
          entrances,
          accounts,
          selected: await selected(bindings.items),
        };
      }
      const [namespaces, entrances] = await Promise.all([
        api.namespaces({ ...(ownerId ? { ownerId } : {}), ...next }, signal),
        target?.family === 'zone' ? roots(target) : null,
      ]);
      const accounts = await pathAccounts(client, ownerId ? [ownerId] : [], signal);
      return {
        kind: 'inventory' as const,
        viewer,
        csrfToken,
        namespaces,
        entrances,
        accounts,
        selected: await selected(entrances?.items),
      };
    } catch (error) {
      return { kind: 'failed' as const, status: status(error) };
    }
  });
export type PathWorkspace = Exclude<Awaited<ReturnType<typeof readPaths>>, { kind: 'failed' }>;

const number = v.pipe(v.number(), v.integer(), v.minValue(1));
const properties = { title: field(120), visibility: v.picklist(['private', 'public']) };
const edit = { namespaceId: uuid, path, revision: number };
const command = v.variant('action', [
  v.strictObject({
    action: v.literal('create'),
    ownerId: v.exactOptional(uuid),
    policy: v.picklist(PATH_POLICIES),
    ...properties,
  }),
  v.strictObject({
    action: v.literal('update'),
    id: uuid,
    version: number,
    ...properties,
    grants: v.pipe(
      v.array(v.strictObject({ accountId: uuid, role: v.picklist(['reader', 'editor']) })),
      v.maxLength(PATH_GRANT_LIMIT),
    ),
  }),
  v.strictObject({
    action: v.literal('claim'),
    namespaceId: uuid,
    path,
    target: v.strictObject({
      family,
      id: field(256),
      zoneId: v.exactOptional(uuid),
    }),
  }),
  v.strictObject({ action: v.literal('rename'), ...edit, newPath: path }),
  v.strictObject({ action: v.literal('primary'), ...edit }),
  v.strictObject({ action: v.literal('retire'), ...edit }),
]);
export type PathCommand = v.InferOutput<typeof command>;
const mutation = v.strictObject({ expectedReader: field(128), expectedCredential: field(256), key: uuid, command });

export const changePath = createServerFn({ method: 'POST' })
  .validator((value: v.InferInput<typeof mutation>) => v.parse(mutation, value))
  .handler(async ({ data }) => {
    const request = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
    if (!authorization || request.headers.get('x-csrf-token') !== data.expectedCredential)
      return { kind: 'failed' as const, status: 403 };
    try {
      const api = paths(kernelClient(undefined, authorization, directKernelFetch));
      const { command: input, key } = data;
      switch (input.action) {
        case 'create':
          return { kind: 'created' as const, id: (await api.create(input, key)).id };
        case 'update':
          await api.update(input, key);
          break;
        case 'claim':
          await api.claim(input, key);
          break;
        case 'rename':
          await api.rename(input, key);
          break;
        case 'primary':
          await api.setPrimary(input, key);
          break;
        case 'retire':
          await api.retire(input, key);
          break;
      }
      return { kind: 'saved' as const };
    } catch (error) {
      return { kind: 'failed' as const, status: status(error) };
    }
  });

const lookup = v.strictObject({ namespaceId, path: field(PATH_MAX_BYTES + 72), after: page });
export const resolvePath = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof lookup>) => v.parse(lookup, input))
  .handler(async ({ data }) => {
    try {
      const { api, client, signal, viewer } = await reader();
      const { after, ...address } = data;
      const binding = await api.resolve(address, signal);
      const { target } = binding;
      const source = { viewer: viewer ?? null, binding };
      if (target.family === 'namespace') {
        const [namespace, bindings] = await Promise.all([
          api.get(target.id, signal),
          api.list({ namespaceId: target.id, ...(after ? { after } : {}) }, signal),
        ]);
        return { ...source, kind: 'namespace' as const, title: namespace.title, bindings };
      }
      if (target.family === 'launcher-package') {
        const pkg = client.launcher.packages({ packageId: target.id });
        const fetch = { signal };
        const [project, releases] = await Promise.all([
          pkg.get({ fetch }),
          pkg.releases.get({ query: after ? { cursor: after } : {}, fetch }),
        ]);
        if (project.status !== 200 || project.data?.id !== target.id) throw new PathError(project.status);
        if (releases.status !== 200 || !releases.data) throw new PathError(releases.status);
        return {
          ...source,
          kind: 'package' as const,
          project: project.data,
          releases: releases.data.items
            .filter((item) => item.packageId === target.id)
            .map(({ id, version }) => ({ id, version })),
          next: releases.data.nextCursor,
        };
      }
      if (target.family === 'plugin') {
        const namespace = await readWithin((bounded) => api.get(binding.namespaceId, bounded), signal, 2000).catch(
          () => null,
        );
        signal.throwIfAborted();
        return {
          ...source,
          kind: 'plugin' as const,
          namespace: namespace?.id === binding.namespaceId ? namespace.title : null,
        };
      }
      return { ...source, kind: 'resource' as const };
    } catch (error) {
      if ([400, 401, 403, 404, 410, 422].includes(status(error))) return null;
      throw error;
    }
  });

const picker = { viewer: uuid, locale: v.picklist(locales) };
const directory = v.picklist(['zone', 'zone-page', 'namespace']);
const directoryInput = v.strictObject({ ...picker, family: directory, cursor: page });
export const readPathDirectory = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof directoryInput>) => v.parse(directoryInput, input))
  .handler(async ({ data }): Promise<{ items: PathChoice[]; next: string | null } | null> => {
    const { api, client, signal, viewer, authorization } = await reader();
    if (!authorization || viewer !== data.viewer) return null;
    return readWithin(
      async (bounded) => {
        if (data.family === 'namespace') {
          const result = await api.namespaces(data.cursor ? { after: data.cursor } : {}, bounded);
          return {
            items: result.items.map(({ id, title, visibility, policy }) => ({
              id,
              title,
              detail: null,
              visibility,
              policy,
            })),
            next: result.next,
          };
        }
        const { status, data: page } = await client.zones.get({
          query: { limit: '20', deleted: 'false', ...(data.cursor ? { cursor: data.cursor } : {}) },
          fetch: { signal: bounded },
        });
        if (status !== 200 || !page) return null;
        return {
          items: page.zones
            .filter((zone) => zone.ownerId === viewer && zone.deletedAt === null)
            .map((zone) => ({
              id: zone.id,
              title: pickZoneName(zone, data.locale).text,
              detail:
                zone.navigation
                  .filter(({ route }) => route)
                  .slice(0, 2)
                  .map(({ route }) => '/' + route)
                  .join(' · ') || null,
            })),
          next: page.next,
        };
      },
      signal,
      3000,
    );
  });

const choiceInput = v.strictObject({
  ...picker,
  family: directory,
  query: v.union([
    v.strictObject({ id: uuid, route: v.exactOptional(v.pipe(v.string(), v.check(isZoneRoute))) }),
    v.strictObject({ namespaceId, path: field(PATH_MAX_BYTES + 72) }),
  ]),
});

/** Resolve exactly one public address. A page always retains its supplying Zone. */
export const findPathChoice = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof choiceInput>) => v.parse(choiceInput, input))
  .handler(async ({ data }): Promise<PathChoice | null> => {
    const { api, client, signal, viewer, authorization } = await reader();
    if (!authorization || viewer !== data.viewer) return null;
    return readWithin(
      async (bounded) => {
        const { query, family } = data;
        let id: string;
        if ('path' in query || query.route) {
          const { target } = await api.resolve(
            'path' in query ? query : { namespaceId: query.id, namespaceKind: 'zone', path: query.route! },
            bounded,
          );
          if (family === 'zone-page' && target.family === 'zone-page' && target.zoneId && target.route !== undefined) {
            if ('id' in query && target.zoneId !== query.id) return null;
            return {
              id: target.zoneId,
              title: target.title || '',
              detail: '/' + target.route,
              page: { id: target.id, route: target.route },
            };
          } else if (target.family === (family === 'zone-page' ? 'zone' : family)) id = target.id;
          else return null;
        } else id = query.id;
        if (family === 'namespace') {
          const ns = await api.get(id, bounded);
          if (ns.id !== id) return null;
          return { id, title: ns.title, visibility: ns.visibility, policy: ns.policy, detail: null };
        }
        const target = await targetProjection(client, { family: 'zone', id }, data.locale, bounded);
        if (!target) return null;
        return {
          id,
          title: target.title || '',
          detail: null,
          ...('route' in query && query.route === '' ? { home: true } : {}),
        };
      },
      signal,
      4000,
    );
  });

const pagesInput = v.strictObject({ viewer: uuid, id: uuid });
/** A page ID is scoped to its own Zone. Only return routes from the admitted configuration. */
export const readZonePathPages = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof pagesInput>) => v.parse(pagesInput, input))
  .handler(async ({ data }) => {
    const { client, signal, viewer, authorization } = await reader();
    if (!authorization || viewer !== data.viewer) return null;
    const { status, data: result } = await readWithin(
      (bounded) => client.zones({ id: data.id }).configuration.get({ fetch: { signal: bounded } }),
      signal,
      3000,
    );
    if (status !== 200 || !result || result.zone.id !== data.id || result.zone.deletedAt !== null) return null;
    const visible = new Set(result.zone.navigation.map(({ route }) => route));
    return result.configuration.pages.filter(({ route }) => visible.has(route)).map(({ id, route }) => ({ id, route }));
  });

const identityInput = v.strictObject({
  ...picker,
  family: v.picklist(['thread', 'post', 'launcher-package', 'conversation']),
  id: field(256),
});
export const readPathIdentity = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof identityInput>) => v.parse(identityInput, input))
  .handler(async ({ data }) => {
    const { client, signal, viewer, authorization } = await reader();
    if (!authorization || viewer !== data.viewer) return null;
    return targetProjection(client, { family: data.family, id: data.id }, data.locale, signal);
  });
