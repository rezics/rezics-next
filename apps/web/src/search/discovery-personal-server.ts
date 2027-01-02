import type { KernelClient } from '@rezics/client';
import { isBookShelf } from '../features/feed/home-work-library/catalogue';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { locales } from '../paraglide/runtime.js';
import { validExpectedReader, prepareExpectedReader, type ExpectedReader } from '../session/expected-reader';
import { discoveryKey, readDiscoveryMutationPage, type DiscoveryRequest, type DiscoveryState } from './discovery';
import {
  boundDiscoveryPrivateBytes,
  discoveryCapabilities,
  discoveryMetadataFetch,
  type DiscoveryCapabilityPage,
} from './discovery-personal-capabilities';

export type DiscoveryBoundRequest = ExpectedReader & { request: DiscoveryRequest; locale: string };
export type DiscoveryBoundPage = { state: DiscoveryState; capabilities: DiscoveryCapabilityPage | null };
function validate(input: DiscoveryBoundRequest): DiscoveryBoundRequest {
  if (
    !input ||
    !validExpectedReader(input) ||
    !locales.some((locale) => locale === input.locale) ||
    input.request?.representation !== 'discovery-v1' ||
    new TextEncoder().encode(JSON.stringify(input.request)).byteLength > 65536
  )
    throw new Error('Invalid personal Search page');
  return structuredClone(input);
}
type ShelfResources = Parameters<KernelClient['viewerActions']['post']>[0]['resources'];
type ShelfAdvice = NonNullable<Awaited<ReturnType<KernelClient['viewerActions']['post']>>['data']>['resources'];
type ReadShelfAdvice = (authorization: string, resources: ShelfResources) => Promise<ShelfAdvice | undefined>;

/** Keep the Discovery page's own Entry snapshot. A visible Book or a vote does not admit a shelf choice. */
async function admittedBookEntries(
  source: DiscoveryState,
  capabilities: DiscoveryCapabilityPage | null,
  authorization: string,
  read: ReadShelfAdvice | undefined,
): Promise<DiscoveryState> {
  if (source.status !== 'ready' || source.page.viewerFacts?.state !== 'current') return source;
  const facts = source.page.viewerFacts;
  const books = new Map(
    source.page.hits.filter((hit) => isBookShelf(hit.key.kind)).map((hit) => [discoveryKey(hit), hit]),
  );
  if (!books.size) return source;
  const selected = facts.rows.flatMap((row) => {
    const hit = books.get(row.rowKey);
    if (
      !hit ||
      hit.summary.kind !== 'subject' ||
      !hit.summary.value.creativeWork ||
      hit.key.id !== row.subjectId ||
      hit.key.id !== row.resolvedSubjectId ||
      hit.summary.value.id !== hit.key.id ||
      hit.summary.value.type !== hit.key.kind ||
      row.entry.state === 'unavailable'
    )
      return [];
    const capability = capabilities?.entries[hit.key.kind];
    return capability?.state === 'ready' && capability.save && capability.states.length
      ? [{ key: row.rowKey, resource: { id: row.subjectId, type: hit.key.kind } }]
      : [];
  });
  const resources = selected.map((row) => row.resource);
  const advice = resources.length && read ? await read(authorization, resources).catch(() => undefined) : undefined;
  const admitted = new Set<string>();
  for (const [index, { key, resource }] of selected.entries()) {
    const grant = advice?.[index];
    if (!grant || grant.id !== resource.id || grant.type !== resource.type || !('viewerActions' in grant)) continue;
    if (
      grant.viewerActions.some(
        ({ action, operations }) => action === 'library_entry:read' && operations.includes('library_entry.get'),
      ) &&
      grant.viewerActions.some(
        ({ action, operations }) => action === 'library_entry:update' && operations.includes('library_entry.put'),
      )
    )
      admitted.add(key);
  }
  const rows = facts.rows.map((row) =>
    !books.has(row.rowKey) || admitted.has(row.rowKey)
      ? row
      : { ...row, entry: { state: 'unavailable', reason: 'scope' } as const },
  );
  return { ...source, page: { ...source.page, viewerFacts: { ...facts, rows } } };
}

/** One read and one final admission, including empty/final pages. No retry, even for Top rated. */
export async function readBoundDiscoveryPage(
  input: DiscoveryBoundRequest,
  ports: {
    authorize: () => Promise<string | null>;
    read: (authorization: string) => Promise<DiscoveryState>;
    readShelfAdvice?: ReadShelfAdvice;
    prepareCapabilities: (authorization: string) => Promise<(state: DiscoveryState) => DiscoveryCapabilityPage | null>;
  },
): Promise<DiscoveryBoundPage> {
  validate(input);
  const authorization = await ports.authorize();
  if (!authorization) return { state: { status: 'restart' }, capabilities: null };
  const project = await ports.prepareCapabilities(authorization);
  if ((await ports.authorize()) !== authorization) return { state: { status: 'restart' }, capabilities: null };
  const source = await ports.read(authorization);
  const capabilities = project(source);
  const state = await admittedBookEntries(source, capabilities, authorization, ports.readShelfAdvice);
  if ((await ports.authorize()) !== authorization) return { state: { status: 'restart' }, capabilities: null };
  if (boundDiscoveryPrivateBytes(state, capabilities) > 65536 && state.status === 'ready')
    return {
      state: {
        status: 'ready',
        page: {
          ...state.page,
          collectionFollows: { state: 'unavailable', reason: 'native' },
          accountFollows: { state: 'unavailable', reason: 'native' },
          ...(state.page.realmEntries
            ? {
                realmEntries: {
                  ...state.page.realmEntries,
                  rows: state.page.realmEntries.rows.map((row) => ({
                    ...row,
                    follow: { state: 'unavailable' as const },
                  })),
                },
              }
            : {}),
          viewerFacts: { state: 'unavailable', reason: 'response_limit', retryable: false },
        },
      },
      capabilities: null,
    };
  return { state, capabilities };
}
export const readDiscoveryPersonalPage = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<DiscoveryBoundPage> => {
    setResponseHeader('cache-control', 'private, no-store');
    try {
      const { env } = await import('cloudflare:workers');
      const { kernelClient } = await import('../kernel/client');
      const { readReleaseForCaller } = await import('../subject/definitions');
      const request = getRequest();
      const client = kernelClient(data.locale);
      const metadata = kernelClient(data.locale, undefined, discoveryMetadataFetch(request.signal));
      return await readBoundDiscoveryPage(data, {
        authorize: () => prepareExpectedReader(request, env, data),
        read: (authorization) =>
          readDiscoveryMutationPage(
            data.request,
            (body, signal) =>
              client.subjects.$search.post(body, { headers: { authorization }, fetch: { signal, cache: 'no-store' } }),
            request.signal,
          ),
        readShelfAdvice: async (authorization, resources) => {
          const result = await metadata.viewerActions.post(
            { resources },
            { headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' } },
          );
          if (!result.error && result.status === 200) return result.data?.resources;
          return undefined;
        },
        prepareCapabilities: async (authorization) => {
          const [release, admitted] = await Promise.all([
            readReleaseForCaller({ client: metadata, headers: { authorization } }).catch(() => undefined),
            metadata.platform.exposure
              .get({ headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store' } })
              .then((response) => (!response.error ? response.data?.admitted : undefined))
              .catch(() => undefined),
          ]);
          return (state) =>
            state.status === 'ready' ? discoveryCapabilities(state.page, release, admitted, data.locale) : null;
        },
      });
    } catch (error) {
      if (getRequest().signal.aborted) throw error;
      return { state: { status: 'unavailable' }, capabilities: null };
    }
  });
