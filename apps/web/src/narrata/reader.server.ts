import { createChoiceGraphGateway } from '@rezics/narrata/graph/gateway';
import { importPKCS8 } from 'jose';
import * as v from 'valibot';
import { createHostedCatalogueApi, hostedId } from '../books/reader/native-api';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { isLocale } from '../paraglide/runtime';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { narrataArtifact, narrataDigest, narrataEditions, type NarrataBookBinding, type NarrataEdition } from './book';
import { graphDescription, narrataApiPrefix, narrataContentRequest, narrataMapRequest, narrataOpen } from './contract';
import { nativeNarrataContent } from './native-content.server';

const maxBatchBytes = 8 * 1024 * 1024;
const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
const refused = (status: number) => new Response(null, { status, headers });
const json = (data: unknown) => Response.json(data, { headers });

function upstreamOrigin(value: string) {
  const url = new URL(value);
  const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  )
    throw new Error('Invalid Narrata reader origin');
  return url;
}

async function boundedBytes(message: Request | Response, limit: number) {
  const length = message.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit))
    throw new RangeError('Narrata payload is too large');
  if (!message.body) return new Uint8Array();
  const reader = message.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const next = await reader.read();
      if (next.done) break;
      size += next.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new RangeError('Narrata payload is too large');
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function rawJson(bytes: Uint8Array) {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
}

function matchingOpen(result: v.InferOutput<typeof narrataOpen>, edition: NarrataEdition) {
  return (
    result.artifactId === edition.artifactId &&
    result.publicationId === edition.publicationId &&
    result.workId === edition.workId
  );
}

const endpoints = new Map([
  ['open', 'POST'],
  ['load', 'POST'],
  ['persist', 'POST'],
  ['program', 'GET'],
  ['content', 'POST'],
  ['map', 'POST'],
  ['graph', 'GET'],
]);

export async function narrataReaderResponse(request: Request, env: NarrataBookBinding & Partial<SessionEnv>) {
  const url = new URL(request.url);
  const parts = url.pathname.slice(narrataApiPrefix.length).split('/');
  const [catalogueId = '', release = '', action = '', objectId] = parts;
  const locale = url.searchParams.get('locale');
  const artifact = url.searchParams.get('artifact');
  if (
    !url.pathname.startsWith(narrataApiPrefix) ||
    !v.is(hostedId, catalogueId) ||
    !v.is(hostedId, release) ||
    !endpoints.has(action) ||
    !locale ||
    !isLocale(locale) ||
    parts.length > 4 ||
    (objectId !== undefined && ((action !== 'graph' && action !== 'program') || !v.is(narrataDigest, objectId))) ||
    (action === 'program' && !objectId) ||
    (artifact !== null && (!v.is(narrataArtifact, artifact) || !['program', 'graph'].includes(action)))
  )
    return refused(404);
  if (request.method !== endpoints.get(action)) return refused(405);
  const editions = narrataEditions(env.NARRATA_BOOKS);
  const base = editions.find((edition) => edition.catalogueId === catalogueId && edition.release === release);
  const origin = env.NARRATA_READER_ORIGIN;
  const serviceToken = env.NARRATA_READER_TOKEN;
  if (!base || !hasKernelOrigin() || !origin || !serviceToken) return refused(404);

  if (await prepareSession(request, env)) return refused(401);
  const account = sessionSubject(request);
  const authorization = viewerCredential(request);
  if (!account || !authorization || account !== request.headers.get('x-rezics-reader')) return refused(401);
  const api = createHostedCatalogueApi(kernelClient(locale, authorization), authorization, request.signal);
  async function admit(edition: NarrataEdition) {
    const read = await api.catalogue(edition.catalogueId, { kind: 'publication', revisionId: edition.release });
    return read.state === 'ready' &&
      read.value.kind === 'publication' &&
      read.value.sourceRevisionId !== null &&
      read.value.catalogueId === edition.catalogueId &&
      read.value.revisionId === edition.release
      ? read.value
      : null;
  }
  const admitted = await admit(base);
  if (!admitted) return refused(404);
  const editionFor = (id: string | null) => {
    if (!id || id === base.artifactId) return base;
    return editions.find(
      (edition) => edition.catalogueId === catalogueId && edition.workId === base.workId && edition.artifactId === id,
    );
  };

  const media = request.headers.get('content-type')?.split(';')[0];
  if ((action === 'content' || action === 'map') && media !== 'application/json') return refused(415);
  if ((action === 'load' || action === 'persist') && media !== 'application/cbor') return refused(415);
  let bytes: Uint8Array<ArrayBuffer> | undefined;
  try {
    if (action === 'content') bytes = await boundedBytes(request, 96 * 1024);
    if (action === 'map') bytes = await boundedBytes(request, 1024);
    if (action === 'load' || action === 'persist') bytes = await boundedBytes(request, maxBatchBytes);
  } catch (error) {
    return refused(error instanceof RangeError ? 413 : 400);
  }

  let payload: unknown;
  try {
    if (action === 'content' || action === 'map') payload = rawJson(bytes!);
  } catch {
    return refused(400);
  }
  const content = action === 'content' && v.safeParse(narrataContentRequest, payload);
  const map = action === 'map' && v.safeParse(narrataMapRequest, payload);
  if ((content && !content.success) || (map && !map.success)) return refused(400);
  const edition = editionFor(
    content && content.success ? content.output.artifactId : map && map.success ? map.output.artifactId : artifact,
  );
  const native = edition === base ? admitted : edition && (await admit(edition));
  if (!edition || !native) return refused(404);

  if (content && content.success) {
    const { language, items } = content.output;
    const requested = new Map(items.map((item) => [`${item.kind}/${item.key}`, item]));
    const bodies = items.filter(({ kind }) => kind === 'body');
    if (bodies.length > 4) return refused(413);
    const resolver = nativeNarrataContent(api, edition, native.sourceRevisionId, locale, language);
    const pending = new Map([...requested].map(([key, item]) => [key, resolver.item(item.kind, item.key)]));
    return json(await Promise.all(items.map(({ kind, key }) => pending.get(`${kind}/${key}`)!)));
  }
  try {
    const readerRequest = (
      operation: string,
      target: NarrataEdition,
      body?: Uint8Array<ArrayBuffer>,
      type?: string,
    ) => {
      const prefix = '/narrata-reader/v1/' + [target.workId, target.publicationId].map(encodeURIComponent).join('/');
      return fetch(new URL(`${prefix}/${operation}`, upstreamOrigin(origin)), {
        method: action === 'program' ? 'GET' : 'POST',
        signal: request.signal,
        redirect: 'error',
        headers: {
          authorization: `Bearer ${serviceToken}`,
          'x-narrata-account': account,
          ...(type ? { 'content-type': type } : {}),
        },
        ...(body ? { body } : {}),
      });
    };
    const readGraph = async (path: string[]) => {
      if (
        !env.NARRATA_GRAPH_ORIGIN ||
        !env.NARRATA_GRAPH_KEY ||
        !env.NARRATA_GRAPH_ISSUER ||
        !env.NARRATA_GRAPH_AUDIENCE
      )
        return refused(503);
      const gateway = createChoiceGraphGateway({
        upstream: env.NARRATA_GRAPH_ORIGIN,
        signer: {
          key: await importPKCS8(env.NARRATA_GRAPH_KEY, 'ES256'),
          issuer: env.NARRATA_GRAPH_ISSUER,
          audience: env.NARRATA_GRAPH_AUDIENCE,
        },
        authorize: async (_request, access) =>
          access.workId === edition.workId && access.publicationId === edition.publicationId ? account : undefined,
      });
      const graphPath =
        '/choice-graph/v1/' + [edition.workId, edition.publicationId, ...path].map(encodeURIComponent).join('/');
      const response = await gateway(new Request(new URL(graphPath, url), { signal: request.signal }));
      return response?.ok ? response : refused(response?.status === 404 ? 404 : 503);
    };
    if (action === 'graph') {
      const resolver = nativeNarrataContent(api, edition, native.sourceRevisionId, locale, 'en');
      if (!edition.fullGraph || !(await resolver.allChaptersAvailable())) return refused(404);
      const response = await readGraph(objectId ? ['author', objectId] : ['author']);
      if (!response.ok || objectId) return response;
      const description = v.parse(graphDescription, rawJson(await boundedBytes(response, 2 * 1024 * 1024)));
      return description.artifact_id === edition.artifactId
        ? json({ ...description, choicesByNode: edition.choicesByNode })
        : refused(503);
    }
    if (map && map.success) {
      const resolver = nativeNarrataContent(api, edition, native.sourceRevisionId, locale, 'en');
      if (!(await resolver.allChaptersAvailable())) return refused(404);
      const response = await readerRequest('map', edition, bytes, 'application/json');
      if (!response.ok) return refused(response.status === 404 ? 404 : 503);
      const record = v.parse(narrataOpen, rawJson(await boundedBytes(response, 4096)));
      if (!matchingOpen(record, edition)) return refused(503);
      return await readGraph(['reader', record.execution, map.output.cursor]);
    }
    const response = await readerRequest(objectId ? `program/${objectId}` : action, edition, bytes, media);
    if (!response.ok) return refused([400, 404, 409, 413].includes(response.status) ? response.status : 503);
    if (action === 'open') {
      const record = v.parse(narrataOpen, rawJson(await boundedBytes(response, 4096)));
      return matchingOpen(record, edition) ? json({ ...record, fullGraph: edition.fullGraph }) : refused(503);
    }
    if (response.headers.get('content-type')?.split(';')[0] !== 'application/cbor') return refused(503);
    return new Response(response.body, { headers: { ...headers, 'content-type': 'application/cbor' } });
  } catch {
    return refused(503);
  }
}
