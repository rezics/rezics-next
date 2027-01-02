import type { EventTimelineRead } from '@rezics/composition';
import { eventCriteriaFor, isEventSearchPage, type EventSelection } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { admitEventSearch, type EventSearchContext } from '../search/index.ts';
import {
  createZoneMembership,
  observeZoneMembers,
  zoneUnavailable,
  zoneWork,
  type ZoneSourceDependencies,
} from './membership.ts';
import type { ZoneNativeListInput } from './native-list.ts';

/** A timeline chooses one source family. Removing a mount or the last scope cannot widen the query. */
async function savedScopes(
  dependencies: ZoneSourceDependencies,
  { actor, at, deadline, sources }: ZoneNativeListInput,
): Promise<NonNullable<EventSearchContext['eventMembership']>> {
  if (!sources.scopes.length) return zoneUnavailable();
  const scope = await createZoneMembership(dependencies, {
    actor,
    at,
    deadline,
    sources: { ...sources, mounts: [] },
    work: zoneWork(deadline),
    batchSavedScopes: true,
  });
  return {
    basis: scope.basis,
    async match(ids, closing) {
      const contains = await observeZoneMembers(scope, ids, closing);
      const results: (boolean | 'not_proven')[] = [];
      for (const id of ids) results.push((await contains(id)).value);
      return results;
    },
  };
}

/** The native Search reader owns chronological order, relation evidence and story visibility. */
export async function readZoneEvents(
  dependencies: ZoneSourceDependencies,
  input: ZoneNativeListInput,
  descriptor: EventTimelineRead,
  selection: EventSelection,
) {
  const { actor, deadline, at, release, languages, cursor, sources } = input;
  const { access, clock, routeKey, search } = dependencies;
  if (!search?.events || input.geoClusters) return zoneUnavailable();
  // Scope preparation touches an independent producer before Search opens the timeline.
  if (descriptor.source === 'scope') await admitEventSearch(dependencies, { actor, deadline });
  if (descriptor.source === 'collection' && sources.mounts.length !== 1) return zoneUnavailable();
  const events = eventCriteriaFor(descriptor.scope, selection);
  const eventMembership = descriptor.source === 'scope' ? await savedScopes(dependencies, input) : undefined;
  try {
    const result = await search.events(
      actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous',
      {
        representation: 'events-v1',
        events,
        limit: descriptor.limit,
        ...(descriptor.source === 'collection' ? { filter: { collection: { id: sources.mounts[0]! } } } : {}),
        ...(selection.text ? { text: selection.text } : {}),
        ...(languages ? { languages: [...languages] } : {}),
        ...(cursor ? { cursor } : {}),
      },
      clock().getTime(),
      { digest: sources.releaseDigest, release },
      {
        deadline,
        scope: { actor, access, nativeT: at, deadline, routeKey },
        zoneConsumer: input.consumer,
        ...(eventMembership ? { eventMembership } : {}),
        authorizeEvents: () => input.revalidate(),
      },
    );
    if (!isEventSearchPage(result, events, descriptor.limit, cursor)) return zoneUnavailable();
    if (result.state === 'preparing') return { status: 'preparing' as const, next: result.next };
    return result;
  } catch (error) {
    if (error instanceof ProblemError) {
      if (error.code === 'search_restart_required') {
        if (cursor) throw new ProblemError('stale_cursor');
        return zoneUnavailable();
      }
      if (error.code === 'invalid_request' && error.errors?.some(({ pointer }) => pointer === '/cursor'))
        throw new ProblemError('invalid_cursor');
      if (error.code === 'index_not_ready') return zoneUnavailable();
      if (error.code === 'unsupported_query' || error.code === 'invalid_request')
        throw new ProblemError('invalid_request', {
          errors: [{ pointer: '/selection/events', code: 'invalid_format' }],
        });
    }
    throw error;
  }
}
