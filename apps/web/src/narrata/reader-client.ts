import { checkDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import { createNativeContentAdapter, type NativeBlock, type NativeContentResult } from '@rezics/narrata/content/native';
import {
  AuthenticatedLibrary,
  createOnlineSession,
  createReader,
  WriteRejected,
  type ResolveItem,
} from '@rezics/narrata/reader';
import * as v from 'valibot';
import type { Locale } from '../paraglide/runtime';
import { narrataArtifact, narrataDigest, type NarrataLanguage } from './book';
import { narrataApiPrefix, narrataGraphGrant, narrataOpen, narrataProvider } from './contract';

const contentSchema = v.array(
  v.variant('status', [
    v.object({ status: v.literal('unavailable') }),
    v.object({
      status: v.literal('document'),
      revision: v.string(),
      document: v.custom<DocumentSnapshot>(checkDocument),
    }),
    v.object({
      status: v.literal('ok'),
      revision: v.string(),
      payload: v.object({ text: v.string() }),
      href: v.optional(v.pipe(v.string(), v.regex(/^\/[a-zA-Z-]+\/books\/[^/]+\/read\?/))),
    }),
  ]),
);
export type ResolvedNarrataContent = v.InferOutput<typeof contentSchema>[number];

export function narrataReaderClient(
  catalogueId: string,
  release: string,
  locale: Locale,
  viewer: { subject: string; csrfToken: string },
  signal: AbortSignal,
) {
  const base = narrataApiPrefix + catalogueId + '/' + release + '/';
  const identity = { 'x-rezics-reader': viewer.subject, 'x-csrf-token': viewer.csrfToken };
  type Scope = { artifact?: string; language?: NarrataLanguage };
  function request(path: string, body?: BodyInit, type?: string, scope?: Scope) {
    const query = new URLSearchParams({ locale, ...scope });
    return fetch(base + path + '?' + query, {
      method: body === undefined && path !== 'open' ? 'GET' : 'POST',
      ...(body === undefined ? {} : { body }),
      signal,
      cache: 'no-store',
      redirect: 'error',
      headers: { ...identity, ...(type ? { 'content-type': type } : {}) },
    });
  }
  async function loadJson(path: string, body?: unknown, scope?: Scope): Promise<unknown> {
    const response = await request(
      path,
      body === undefined ? undefined : JSON.stringify(body),
      'application/json',
      scope,
    );
    if (!response.ok) throw new Error('Narrata request failed');
    return response.json();
  }
  async function loadBytes(path: string, body?: Uint8Array, scope?: Scope) {
    const response = await request(
      path,
      body === undefined ? undefined : Uint8Array.from(body),
      'application/cbor',
      scope,
    );
    if (path === 'persist' && response.status === 413) throw new WriteRejected('quota');
    if (path === 'persist' && (response.status === 401 || response.status === 404))
      throw new WriteRejected('unavailable');
    if (!response.ok) throw new Error('Narrata object unavailable');
    return new Uint8Array(await response.arrayBuffer());
  }
  return {
    open: async () => v.parse(narrataOpen, await loadJson('open')),
    graph: (artifact: string, language: NarrataLanguage) => loadJson('graph', undefined, { artifact, language }),
    graphObject: (artifact: string, object: string, language: NarrataLanguage) =>
      loadBytes('graph/' + v.parse(narrataDigest, object), undefined, { artifact, language }),
    confirmedMap: (artifactId: string, cursor: string, language: NarrataLanguage) =>
      request('map', JSON.stringify({ artifactId, cursor }), 'application/json', { language }),
    async content(artifactId: string, language: NarrataLanguage, items: readonly ResolveItem[]) {
      const references = items.map((item) => {
        const content = item.content;
        return 'unit' in content
          ? { kind: 'body', provider: content.unit.provider, key: content.unit.key }
          : { kind: 'label', provider: content.provider, key: content.key };
      });
      const keyOf = ({ kind, key }: (typeof references)[number]) => kind + '/' + key;
      const approved = new Map(
        references.filter(({ provider }) => provider === narrataProvider).map((item) => [keyOf(item), item]),
      );
      const bodies = [...approved.values()].filter(({ kind }) => kind === 'body');
      const labels = [...approved.values()].filter(({ kind }) => kind === 'label');
      const results = new Map<string, ResolvedNarrataContent>();
      async function resolve(items: typeof references) {
        if (!items.length) return;
        const resolved = v.parse(contentSchema, await loadJson('content', { artifactId, language, items }));
        if (resolved.length !== items.length) throw new Error('Narrata content reply did not match request');
        items.forEach((item, index) => results.set(keyOf(item), resolved[index]!));
      }
      for (let index = 0; index < bodies.length; index += 4) await resolve(bodies.slice(index, index + 4));
      for (let index = 0; index < labels.length; index += 256) await resolve(labels.slice(index, index + 256));
      return references.map((item) =>
        item.provider === narrataProvider ? results.get(keyOf(item))! : { status: 'unavailable' as const },
      );
    },
    async manifest(artifact: string) {
      const id = v.parse(narrataArtifact, artifact).slice('artifact:'.length);
      const response = await request('program/' + id, undefined, 'application/cbor', { artifact });
      if (!response.ok) throw new Error('Narrata artifact unavailable');
      return {
        manifest: new Uint8Array(await response.arrayBuffer()),
        fullGraph: response.headers.get(narrataGraphGrant) === '1',
      };
    },
    program(artifact: string, id: string) {
      return loadBytes('program/' + v.parse(narrataDigest, id.slice(id.indexOf(':') + 1)), undefined, { artifact });
    },
    load: (bytes: Uint8Array) => loadBytes('load', bytes),
    persist: (bytes: Uint8Array) => loadBytes('persist', bytes),
  };
}

export type NarrataReaderClient = ReturnType<typeof narrataReaderClient>;

function nativeChapter(revision: string, document: DocumentSnapshot): NativeContentResult<DocumentNode> {
  const blocks: NativeBlock<DocumentNode>[] = [];
  for (const node of document.doc.content ?? []) {
    const id = node.attrs?.id;
    if (typeof id !== 'string') return { status: 'incompatible', reason: 'Missing chapter anchor' };
    if (node.type === 'extensionBlock' && node.attrs?.definition === 'narrata-choice' && node.attrs.version === '1') {
      const payload = node.attrs.payload;
      const point = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload.choicePointId : null;
      if (typeof point !== 'string') return { status: 'incompatible', reason: 'Invalid chapter choice marker' };
      blocks.push({ id, choicePoint: point });
    } else blocks.push({ id, value: node, text: '' });
  }
  return { status: 'document', document: { revision, blocks } };
}

export async function openNarrataReader(api: NarrataReaderClient, initialLanguage: NarrataLanguage) {
  const opened = await api.open();
  const library = new AuthenticatedLibrary({
    storeId: Uint8Array.from(opened.library),
    store: { load: api.load, persist: api.persist },
    release: () => undefined,
    remove: async () => {
      throw new Error('Reader library removal is unavailable');
    },
    clearContent: () => native.clear(),
  });
  const fullGraphArtifacts = new Set<string>();
  const session = createOnlineSession({
    library,
    execution: opened.execution,
    currentArtifact: async () => opened.artifactId,
    async loadArtifact(value) {
      const artifact = v.parse(narrataArtifact, value);
      const namesId = artifact === opened.artifactId ? opened.namesId : null;
      const [{ manifest, fullGraph }, names] = await Promise.all([
        api.manifest(artifact),
        namesId ? api.program(artifact, namesId) : undefined,
      ]);
      if (fullGraph) fullGraphArtifacts.add(artifact);
      else fullGraphArtifacts.delete(artifact);
      return {
        manifest,
        ...(names ? { names } : {}),
        fetchChunk: (id) => api.program(artifact, id),
      };
    },
  });
  const native = createNativeContentAdapter<DocumentNode>({
    async resolve(request) {
      const artifact = request.context.realization ?? session.getSnapshot().progress?.view.artifact_id;
      if (!artifact || !v.is(narrataArtifact, artifact)) return request.items.map(() => ({ status: 'unavailable' }));
      const language =
        request.context.languages?.[0] === 'zh-Hans'
          ? 'zh-Hans'
          : request.context.languages?.[0] === 'en'
            ? 'en'
            : initialLanguage;
      return (await api.content(artifact, language, request.items)).map((result) =>
        result.status === 'document' ? nativeChapter(result.revision, result.document) : result,
      );
    },
  });
  try {
    await session.start();
    const controller = createReader(session, native, {
      online: session,
      context: { languages: [initialLanguage] },
      contextForArtifact: (artifact, context) => ({ ...context, realization: artifact }),
    });
    return {
      opened,
      hasFullGraph: (artifact: string) => fullGraphArtifacts.has(artifact),
      controller,
      native,
      async close() {
        controller.dispose();
        await session.close();
      },
    };
  } catch (error) {
    await session.close();
    throw error;
  }
}
