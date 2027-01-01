import { parseLanguagePreferences } from '@rezics/definitions/language';
import { compileChapter, isSavePage, isSaveReceipt, saveLimits, type SaveReceipt } from '@rezics/narrata';
import * as v from 'valibot';
import { bookLanguagePreferenceSchema } from '../books/reader/address';
import { createHostedCatalogueApi, hostedId } from '../books/reader/native-api';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { isLocale } from '../paraglide/runtime';
import { readBoundedJson } from '../security/bounded-body';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { languageCursor, narrataApiPrefix, saveRequest, ReaderFailure } from './contract';
import { nativeNarrataContent } from './native-content.server';
import { earlierSaves } from './saved-editions';
import { describeSaves } from './saved-editions.server';

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex',
};
const refused = (status: number) => new Response(null, { status, headers });
const json = (data: unknown) => Response.json(data, { headers });
const failure = (status: number) =>
  refused([400, 401, 403, 404, 409, 410, 413, 422, 429].includes(status) ? status : 503);

export async function narrataReaderResponse(request: Request, env: Partial<SessionEnv>) {
  try {
    return await read(request, env);
  } catch (error) {
    if (error instanceof ReaderFailure && error.kind === 'unavailable') return refused(503);
    throw error;
  }
}

async function read(request: Request, env: Partial<SessionEnv>) {
  const url = new URL(request.url);
  const parts = url.pathname.slice(narrataApiPrefix.length).split('/');
  const [catalogueId = '', release = ''] = parts;
  const listing = parts.length === 1 && catalogueId === 'saves';
  const action = listing ? 'list' : (parts[2] ?? '');
  const locale = url.searchParams.get('locale');
  if (
    !url.pathname.startsWith(narrataApiPrefix) ||
    !locale ||
    !isLocale(locale) ||
    (!listing &&
      (parts.length !== 3 ||
        !v.is(hostedId, catalogueId) ||
        !v.is(hostedId, release) ||
        !['chapter', 'program', 'languages', 'progress', 'hints', 'trash', 'progress-state'].includes(action)))
  )
    return refused(404);
  const write = (action === 'progress' || action === 'trash') && request.method === 'PUT';
  if (!write && (request.method !== 'GET' || action === 'trash')) return refused(405);
  if (
    write &&
    (request.headers.get('origin') !== url.origin ||
      !request.headers.get('x-csrf-token') ||
      request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json')
  )
    return refused(403);
  if (request.headers.has('authorization') || (await prepareSession(request, env))) return refused(401);
  const accountId = sessionSubject(request);
  const authorization = viewerCredential(request);
  if (
    (accountId ?? null) !== request.headers.get('x-rezics-reader') ||
    ((listing || action === 'progress' || action === 'hints' || action === 'trash' || action === 'progress-state') &&
      (!accountId || !authorization))
  )
    return refused(401);
  if (!hasKernelOrigin()) return refused(503);
  const client = kernelClient(locale, authorization ?? undefined);
  const api = createHostedCatalogueApi(client, authorization, request.signal);
  // Use the same Worker-supported mode as the chapter reader. A redirect is never a successful save or read.
  const fetch = { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const;
  if (listing) {
    if (!accountId) return refused(401);
    const before = url.searchParams.get('before');
    const preview = url.searchParams.get('preview') === '1';
    if (before !== null && (preview || !v.is(earlierSaves, before))) return refused(400);
    const result = await client.accounts({ accountId }).gamebooks.get({ query: before ? { before } : {}, fetch });
    if (result.status !== 200) return failure(result.status);
    return json(await describeSaves(api, result.data, preview));
  }
  // Even after withdrawal the reader can move their own private edition to Trash. This path discloses no publication.
  if (action === 'progress-state') {
    if (!accountId) return refused(401);
    const result = await client
      .accounts({ accountId })
      .gamebooks({ catalogueId })
      .saves({ releaseId: release })
      .get({ query: { step: 0 }, fetch });
    if (result.status !== 200) return failure(result.status);
    if (!isSavePage(result.data, 0)) return refused(502);
    // A deletion check needs no story text, path, bookmarks or publication metadata.
    const { generation, revision, writable } = result.data;
    return json({ generation, revision, writable });
  }
  if (action === 'trash') {
    if (!accountId) return refused(401);
    let raw: unknown;
    try {
      raw = await readBoundedJson(request, 1024);
    } catch (error) {
      return refused(error instanceof RangeError ? 413 : 400);
    }
    const command = v.safeParse(saveRequest, raw);
    if (!command.success || command.output.input.change.kind !== 'trash') return refused(400);
    const { input, key } = command.output;
    const result = await client
      .accounts({ accountId })
      .gamebooks({ catalogueId })
      .saves({ releaseId: release })
      .put(input, { headers: { 'idempotency-key': JSON.stringify(key) }, fetch });
    if (result.status !== 200) return failure(result.status);
    if (!isSaveReceipt(result.data) || result.data.revision !== 0 || result.data.generation <= input.generation)
      return refused(502);
    return json(result.data);
  }
  const read = await api.catalogue(catalogueId, { kind: 'publication', revisionId: release });
  if (read.state !== 'ready') return refused(read.state === 'unavailable' || read.state === 'changed' ? 503 : 404);
  const publication = read.value;
  if (
    publication.kind !== 'publication' ||
    publication.catalogueId !== catalogueId ||
    publication.revisionId !== release ||
    !publication.sourceRevisionId ||
    !publication.gamebookEntryId
  )
    return refused(404);

  if (action === 'progress' || action === 'hints') {
    if (!accountId) return refused(401);
    const target = client.accounts({ accountId }).gamebooks({ catalogueId }).saves({ releaseId: release });
    if (action === 'hints') {
      const keys = url.searchParams.get('keys');
      const generation = url.searchParams.get('generation');
      const revision = url.searchParams.get('revision');
      if (
        !keys ||
        keys.length > 2048 ||
        !generation ||
        !revision ||
        ![generation, revision].every((v) => /^(0|[1-9]\d{0,9})$/.test(v))
      )
        return refused(400);
      const result = await target.hints.get({
        query: { keys, generation: Number(generation), revision: Number(revision) },
        fetch,
      });
      return result.status === 200 ? json(result.data) : failure(result.status);
    }
    const value = url.searchParams.get('step');
    if (value !== null && (write || !/^(0|[1-9]\d{0,4})$/.test(value) || Number(value) > saveLimits.visits))
      return refused(400);
    const step = value === null ? undefined : Number(value);
    let receipt: SaveReceipt | undefined;
    if (write) {
      let raw: unknown;
      try {
        raw = await readBoundedJson(request, saveLimits.trialBytes + 1024);
      } catch (error) {
        return refused(error instanceof RangeError ? 413 : 400);
      }
      const command = v.safeParse(saveRequest, raw);
      if (!command.success) return refused(400);
      const { input, key } = command.output;
      if (input.change.kind === 'trash') return refused(400);
      const result = await target.put(input, { headers: { 'idempotency-key': JSON.stringify(key) }, fetch });
      if (result.status !== 200) return failure(result.status);
      if (
        !isSaveReceipt(result.data) ||
        result.data.generation !== input.generation ||
        result.data.revision !== input.expectedRevision + 1
      )
        return refused(502);
      receipt = result.data;
    }
    // Retain the Kernel client's session token across this read. A replay receipt alone can be stale.
    const result = await target.get({ query: step === undefined ? {} : { step }, fetch });
    if (result.status !== 200) return receipt ? refused(502) : failure(result.status);
    if (!isSavePage(result.data, step)) return refused(502);
    const page = result.data;
    if (receipt && (page.generation !== receipt.generation || page.revision !== receipt.revision))
      return Response.json({ applied: true }, { status: 409, headers });
    if (step === undefined && page.lastRelease && page.lastRelease !== release) {
      const previous = await api.catalogue(catalogueId, { kind: 'publication', revisionId: page.lastRelease });
      if (
        previous.state !== 'ready' ||
        previous.value.catalogueId !== catalogueId ||
        previous.value.kind !== 'publication' ||
        previous.value.revisionId !== page.lastRelease ||
        !previous.value.sourceRevisionId ||
        !previous.value.gamebookEntryId
      )
        return json({ ...page, lastRelease: null });
    }
    return json(page);
  }

  const native = nativeNarrataContent(api, { catalogueId, release }, publication.sourceRevisionId, locale);
  const occurrenceId = url.searchParams.get('occurrence');
  if (!v.is(hostedId, occurrenceId)) return refused(400);
  if (action === 'languages') {
    const cursor = url.searchParams.get('cursor');
    if (cursor !== null && !v.is(languageCursor, cursor)) return refused(400);
    const page = await native.languages(occurrenceId, cursor ?? undefined);
    return page ? json(page) : refused(404);
  }
  const preferred = url.searchParams.get('preferred');
  const preference = v.safeParse(bookLanguagePreferenceSchema, {
    language: url.searchParams.get('language'),
    preferredLanguages: preferred === null ? [] : parseLanguagePreferences(preferred),
  });
  if (!preference.success) return refused(400);
  const chapter = await native.chapter(occurrenceId, preference.output);
  if (!chapter) return refused(404);
  if (action === 'program') {
    const { document, ...header } = chapter;
    return json({ ...header, choices: compileChapter(document).choices });
  }
  return json(chapter);
}
