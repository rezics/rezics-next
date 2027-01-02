import {
  EVENT_LIMITS,
  isEventSearchPage,
  parseEventCriteria,
  type EventSearchPage,
  type EventSearchRequest,
} from '@rezics/filter';
import type { SearchText } from '@rezics/search-text';
import type { KernelClient } from './index.ts';
import { decodeKernelFailure, type KernelFailure } from './problem.ts';

export type {
  EventCard,
  EventCriteria,
  EventSearchPage,
  EventInstant,
  EventDate,
  EventRelationFilter,
} from '@rezics/filter';
export type EventSearchInput = Omit<EventSearchRequest<SearchText>, 'representation'>;

export class EventSearchError extends Error {
  constructor(readonly failure: KernelFailure) {
    super(failure.kind === 'problem' ? failure.problem.code : 'Event search unavailable');
    this.name = 'EventSearchError';
  }
}

/** Perform one bounded read. Keep the criteria, language and collection unchanged when following next. */
export async function searchEvents(
  client: KernelClient,
  input: EventSearchInput,
  signal?: AbortSignal,
): Promise<EventSearchPage> {
  const events = parseEventCriteria(input.events);
  const { limit = EVENT_LIMITS.defaultPage, cursor } = input;
  const response = await client.subjects.$search.post(
    { ...input, events, representation: 'events-v1' },
    { fetch: { cache: 'no-store', redirect: 'manual', ...(signal && { signal }) } },
  );
  signal?.throwIfAborted();
  if (response.error || !response.data) throw new EventSearchError(decodeKernelFailure(response));
  const page: unknown = response.data;
  if (!isEventSearchPage(page, events, limit, cursor) || response.status !== 200) {
    throw new EventSearchError({ kind: 'malformed', status: response.status, retryAfter: null });
  }
  return page;
}
