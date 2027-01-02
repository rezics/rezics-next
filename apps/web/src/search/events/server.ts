import { EventSearchError, searchEvents, type EventSearchInput } from '@rezics/client/event-search';
import type { KernelClient } from '@rezics/client';
import { eventCriteriaFor, eventTypeIds, type EventSearchPage } from '@rezics/filter';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { readWithin } from '../../kernel/read-deadline';
import { parseRetryAfterDeadline } from '../../kernel/retry-after';
import { requestLanguages } from '../../kernel/languages';
import { locales } from '../../paraglide/runtime.js';
import { conditionMetadata, type ConditionMetadata } from '../condition-editor-model';
import { searchReadTimeout } from '../search-read-timeout';
import { eventAddress, eventAddressLimit } from './address';

type EventFailure = 'invalid' | 'not-ready' | 'unavailable' | 'restart' | 'denied' | 'session';
export type EventRead =
  | { state: 'accepted'; page: EventSearchPage; metadata?: ConditionMetadata }
  | { state: EventFailure; retryAt?: number; metadata?: ConditionMetadata };

async function metadataForEvents(): Promise<ConditionMetadata | undefined> {
  const { readRelease } = await import('../../subject/definitions');
  const release = await readRelease();
  const types = eventTypeIds(release);
  if (!types.size) return;
  const fields = new Set([...types].flatMap((id) => release.types[id]?.facets ?? []));
  const metadata = conditionMetadata(release);
  // Relation operands need the target type graph. They do not need unrelated fields or saved conditions.
  return {
    ...(metadata.digest && { digest: metadata.digest }),
    types: Object.fromEntries(
      Object.entries(metadata.types).map(([id, type]) => [
        id,
        { bases: type.bases ?? [], labels: type.labels ?? {}, ...(types.has(id) && { facets: type.facets ?? [] }) },
      ]),
    ),
    properties: Object.fromEntries(Object.entries(metadata.properties).filter(([key]) => fields.has(key))),
  };
}

function failure(error: EventSearchError): EventRead {
  const { status, retryAfter } = error.failure;
  const code = error.failure.kind === 'problem' ? error.failure.problem.code : '';
  const retryAt = parseRetryAfterDeadline(retryAfter, Date.now());
  const state: EventFailure =
    code === 'index_not_ready' || code === 'semantic_not_ready'
      ? 'not-ready'
      : status === 409
        ? 'restart'
        : status === 401
          ? 'session'
          : status === 403 || status === 404
            ? 'denied'
            : status === 400 || status === 422
              ? 'invalid'
              : 'unavailable';
  return { state, ...(retryAt !== undefined && { retryAt }) };
}

/** Match the Zone reader's four-continuation budget. A pending receipt cannot count as a page. */
async function readWindow(
  client: KernelClient,
  input: EventSearchInput,
  signal: AbortSignal,
): Promise<EventSearchPage> {
  const visited = new Set(input.cursor ? [input.cursor] : []);
  let page = await searchEvents(client, input, signal);
  for (let follow = 0; page.state === 'preparing' && follow < 4; follow++) {
    if (visited.has(page.next)) throw new EventSearchError({ kind: 'malformed', status: 200, retryAfter: null });
    visited.add(page.next);
    signal.throwIfAborted();
    page = await searchEvents(client, { ...input, cursor: page.next }, signal);
  }
  if (page.next && visited.has(page.next))
    throw new EventSearchError({ kind: 'malformed', status: 200, retryAfter: null });
  return page;
}

/** Always bind the exact browser reader. A failed private read never falls back to a guest request. */
export const readEvents = createServerFn({ method: 'POST' })
  .validator(
    v.parser(
      v.strictObject({
        locale: v.picklist(locales),
        owner: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
        query: v.pipe(v.string(), v.maxLength(eventAddressLimit)),
      }),
    ),
  )
  .handler(async ({ data }): Promise<EventRead> => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    const address = eventAddress(data.query);
    if (!address) return { state: 'invalid' };
    const { kernelClient } = await import('../../kernel/client');
    const { readScopedSearchReader } = await import('../search-reader');
    const { scope, collectionId, selection, cursor } = address;
    return readWithin(
      async (signal): Promise<EventRead> => {
        const viewer = await readScopedSearchReader(request);
        if (!viewer || viewer.owner !== data.owner) return { state: 'session' };
        const metadata = metadataForEvents().catch(() => undefined);
        try {
          const [page, fields] = await Promise.all([
            readWindow(
              kernelClient(data.locale, viewer.authorization),
              {
                events: eventCriteriaFor(scope, selection),
                languages: requestLanguages(data.locale),
                ...(selection.text && { text: selection.text }),
                ...(collectionId && { filter: { collection: { id: collectionId } } }),
                ...(cursor && { cursor }),
              },
              signal,
            ),
            metadata,
          ]);
          return { state: 'accepted', page, ...(fields && { metadata: fields }) };
        } catch (error) {
          if (!(error instanceof EventSearchError)) throw error;
          const result = failure(error);
          const fields = result.state === 'session' ? undefined : await metadata;
          return { ...result, ...(fields && { metadata: fields }) };
        }
      },
      request.signal,
      searchReadTimeout,
    );
  });
