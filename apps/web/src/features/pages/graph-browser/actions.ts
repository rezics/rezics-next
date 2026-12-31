import { candidateFailure, expectedCandidateReader } from '../visit-host-port';
import { hasUuidShape } from '../reading-values';
import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { fetchGuideRelease } from '../../catalogue/definition-guide';
import {
  coordinates,
  validEdges,
  validProperty,
  verifySelection,
  type EvidenceRead,
  type EvidenceRequest,
} from './evidence';
import {
  GRAPH_LIMIT,
  GRAPH_PROPERTY_CAP,
  graphQueryOf,
  readSubjectGraphPage,
  type GraphRead,
  type GraphSelection,
  type GraphTruncation,
} from './index';

function address(value: unknown) {
  if (!value || typeof value !== 'object') throw new Error('Invalid graph address');
  const input = value as Record<string, unknown>;
  if (
    typeof input.id !== 'string' ||
    !hasUuidShape(input.id) ||
    typeof input.locale !== 'string' ||
    input.locale.length > 35
  )
    throw new Error('Invalid graph address');
  const query = graphQueryOf({
    property:
      typeof input.property === 'string' || Array.isArray(input.property)
        ? (input.property as string | string[])
        : undefined,
    direction: typeof input.direction === 'string' ? input.direction : undefined,
    depth: typeof input.depth === 'number' || typeof input.depth === 'string' ? input.depth : undefined,
  });
  const node = typeof input.node === 'string' && hasUuidShape(input.node) ? input.node : undefined;
  const edge =
    typeof input.edge === 'string' &&
    hasUuidShape(input.edge) &&
    typeof input.from === 'string' &&
    hasUuidShape(input.from) &&
    typeof input.to === 'string' &&
    hasUuidShape(input.to) &&
    typeof input.edgeProperty === 'string'
      ? {
          kind: 'edge' as const,
          statement: input.edge,
          from: input.from,
          to: input.to,
          property: input.edgeProperty,
        }
      : undefined;
  const expansion =
    input.expansion && typeof input.expansion === 'object' ? (input.expansion as GraphTruncation) : undefined;
  if (
    expansion &&
    (!hasUuidShape(expansion.node) ||
      typeof expansion.property !== 'string' ||
      (expansion.direction !== 'out' && expansion.direction !== 'in') ||
      typeof expansion.cursor !== 'string' ||
      expansion.cursor.length > 8192)
  )
    throw new Error('Invalid graph expansion');
  return {
    expectedReader: input.expectedReader === null ? null : expectedCandidateReader(input),
    id: input.id,
    locale: input.locale,
    ...(query ?? {}),
    ...(node ? { node } : {}),
    ...(edge ? { edge } : {}),
    ...(expansion ? { expansion } : {}),
    session: typeof input.session === 'string' && input.session.length <= 16384 ? input.session : undefined,
  };
}

export const exploreContext = createServerOnlyFn(
  async (locale: string, expectedReader: string | null, signal?: AbortSignal) => {
    const { env } = await import('cloudflare:workers');
    const { prepareSession, sessionSubject, viewerCredential } = await import('../../../session/request');
    const { kernelClient } = await import('../../../kernel/client');
    setResponseHeader('cache-control', 'private, no-store');
    signal?.throwIfAborted();
    const request = getRequest();
    await prepareSession(request, env as import('../../../session/client').SessionEnv);
    signal?.throwIfAborted();
    const reader = sessionSubject(request);
    const authorization = viewerCredential(request) ?? undefined;
    if (expectedReader === null ? !!reader || !!authorization : reader !== expectedReader || !authorization)
      return null;
    signal?.throwIfAborted();
    return { client: kernelClient(locale), authorization };
  },
);

export const readSubjectGraphBrowser = createServerFn({ method: 'POST', strict: false })
  .validator(address)
  .handler(async ({ data }): Promise<GraphRead> => {
    const signal = getRequest().signal;
    signal.throwIfAborted();
    const prepared = await exploreContext(data.locale, data.expectedReader, signal);
    signal.throwIfAborted();
    if (!prepared) return { ok: false, reason: 'denied' };
    const headers = data.expectedReader && prepared.authorization ? { authorization: prepared.authorization } : {};
    let release;
    try {
      release = await fetchGuideRelease(prepared.client, undefined, headers, signal);
    } catch {
      signal.throwIfAborted();
      return { ok: false, reason: 'unavailable' };
    }
    signal.throwIfAborted();
    const selection: GraphSelection | undefined = data.edge
      ? data.edge
      : data.node
        ? { kind: 'node', id: data.node }
        : undefined;
    return readSubjectGraphPage(prepared.client, prepared.authorization, release, data.id, data.locale, {
      signal,
      property: data.property,
      direction: data.direction,
      depth: data.depth,
      selection,
      expansion: data.expansion,
      session: data.session,
    });
  });

export const graphPageLimit = GRAPH_LIMIT;

function evidenceAddress(input: EvidenceRequest & { id: string; locale: string; expectedReader: string | null }) {
  if (
    !Array.isArray(input?.property) ||
    !input.property.length ||
    input.property.length > GRAPH_PROPERTY_CAP ||
    !input.property.every(validProperty) ||
    new Set(input.property).size !== input.property.length ||
    !['both', 'in', 'out'].includes(input.direction) ||
    (input.depth !== 1 && input.depth !== 2) ||
    !validEdges(input.edges) ||
    input.edges.some((edge) => !input.property.includes(edge.property))
  )
    throw new Error('Invalid graph evidence');
  const { id, locale, expectedReader, expansion } = address(input);
  if (
    input.expansion !== undefined &&
    (!expansion ||
      typeof expansion.node !== 'string' ||
      !input.property.includes(expansion.property) ||
      !expansion.cursor)
  )
    throw new Error('Invalid graph branch');
  return {
    id,
    locale,
    expectedReader,
    request: {
      property: input.property,
      direction: input.direction,
      depth: input.depth,
      edges: input.edges.map(coordinates),
      ...(expansion && {
        expansion: {
          node: expansion.node,
          property: expansion.property,
          direction: expansion.direction,
          cursor: expansion.cursor,
        },
      }),
    },
  };
}

/** A continuation belongs to the original visitor. Public statement reads must never inherit that authority. */
export const readGraphEvidence = createServerFn({ method: 'POST', strict: false })
  .validator(evidenceAddress)
  .handler(async ({ data: { id, locale, expectedReader, request } }): Promise<EvidenceRead> => {
    const signal = getRequest().signal;
    try {
      const prepared = await exploreContext(locale, expectedReader, signal);
      if (!prepared) return { ok: false, reason: 'denied' };
      const { client, authorization } = prepared;
      const release = await fetchGuideRelease(client, undefined, {}, signal);
      const read = await readSubjectGraphPage(client, authorization, release, id, locale, { ...request, signal });
      if (!read.ok) return read;
      return await verifySelection(
        read,
        request,
        async (source, active) => {
          if (!authorization && source === id) return read.public;
          const result = await client.subjects({ id: source }).get({ fetch: { signal: active } });
          if (result.status === 200 && result.data) return result.data;
          return result.status === 404 || result.status === 308
            ? { ok: false, reason: 'stale' }
            : candidateFailure(result.status);
        },
        signal,
      );
    } catch {
      signal.throwIfAborted();
      return { ok: false, reason: 'unavailable' };
    }
  });
