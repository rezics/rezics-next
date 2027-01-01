import type { EventTimelineRead, GeoTypeListRead, PageRead, PageReadPlan, TypeListGeoMatch } from '@rezics/composition';
import type { EventSearchPage, EventSelection, FilterDocument } from '@rezics/filter';
import type { GeoClusterPage, GeoScopedClusterRequest } from '@rezics/geo-contract';
import type { AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { geoSearchPreparationNext } from '../search/index.ts';
import { readRelease } from '../semantic/definitions.ts';
import {
  readSubjectSummaries,
  readSubjectSummaryObservation,
  type SubjectSummary,
  type SummarySources,
} from '../semantic/summaries.ts';
import { zoneUnavailable, type ZoneSourceDependencies, type ZoneSources } from './membership.ts';
import { coveredGameList, gameListType } from './game-scope.ts';
import { readZoneEvents } from './event-timeline.ts';

type SearchList = Extract<PageRead, { kind: 'search' }>;

function isGeoTypeList(read: PageRead): read is GeoTypeListRead {
  return read.kind === 'search' && read.body.geo !== undefined;
}

/** Find the configured geographic native list without reading any source. */
export function zoneGeoTypeList(plan: PageReadPlan): [key: string, descriptor: GeoTypeListRead] | undefined {
  for (const [key, read] of Object.entries(plan.reads)) if (isGeoTypeList(read)) return [key, read];
}

export function zoneEventTimeline(plan: PageReadPlan): [key: string, descriptor: EventTimelineRead] | undefined {
  for (const [key, read] of Object.entries(plan.reads)) if (read.kind === 'eventTimeline') return [key, read];
}

export async function zoneGameTypeList(dependencies: ZoneSourceDependencies, plan: PageReadPlan, sources: ZoneSources) {
  if (sources.mounts.length || !sources.scopes.length || zoneNativeListCount(plan) !== 1) return;
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind !== 'search' || read.body.geo || read.body.sort !== 'name' || !gameListType(read.body.filter))
      continue;
    const release = await readRelease(dependencies.pool, sources.releaseDigest);
    if (!release) return zoneUnavailable();
    const filter = coveredGameList(sources, read.body.filter, release);
    if (filter) return { list: [key, read] as [string, SearchList], game: { filter, release } };
  }
}

export function zoneNativeListCount(plan: PageReadPlan): number {
  return Object.values(plan.reads).filter(
    (read) => read.kind === 'search' || read.kind === 'members' || read.kind === 'eventTimeline',
  ).length;
}

/** Scope restrictions are a disjunction and the authored TypeList adds a conjunct. */
function exactGeoFilter(sources: ZoneSources, filter: FilterDocument): FilterDocument {
  if (!sources.scopes.length || sources.mounts.length) return zoneUnavailable();
  const scopes = sources.scopes.map((saved) => ({ saved }));
  return {
    and: [scopes.length === 1 ? scopes[0]! : { or: scopes }, ...('and' in filter ? filter.and : [filter])],
  };
}

type ZoneNativeList = {
  subjects: {
    id: string;
    type: string;
    labels: Record<string, string>;
    summary: SubjectSummary;
    geo?: TypeListGeoMatch;
  }[];
  next: string | null;
};

export type ZoneNativeListInput = {
  actor: Actor;
  at: AuthoritativeTime;
  deadline: number;
  sources: ZoneSources;
  release: NonNullable<Awaited<ReturnType<typeof readRelease>>>;
  descriptor: SearchList | EventTimelineRead;
  events?: EventSelection;
  gameFilter?: FilterDocument;
  consumer: string;
  cursor?: string;
  geoClusters?: GeoScopedClusterRequest;
  languages?: readonly string[];
  revalidate(sources?: SummarySources): Promise<void>;
};

/** Search owns matching, page completeness and continuation. The consumer binds its otherwise
 * identical selection to this Zone, revision, route, profile and descriptor. */
export async function readZoneNativeList(
  dependencies: ZoneSourceDependencies,
  input: ZoneNativeListInput,
): Promise<
  ZoneNativeList | GeoClusterPage | Extract<EventSearchPage, { state: 'ready' }> | { status: 'preparing'; next: string }
> {
  const { access, clock, routeKey, search } = dependencies;
  if (!search) return zoneUnavailable();
  const { descriptor, actor, deadline, at, release, languages, cursor, geoClusters } = input;
  if (descriptor.kind === 'eventTimeline') return readZoneEvents(dependencies, input, descriptor, input.events ?? {});
  const geographic = isGeoTypeList(descriptor);
  if (!geographic && (geoClusters || !input.gameFilter)) return zoneUnavailable();
  const request = {
    ...descriptor.body,
    filter: geographic ? exactGeoFilter(input.sources, descriptor.body.filter) : input.gameFilter,
    ...(cursor ? { cursor } : {}),
    ...(languages ? { languages: [...languages] } : {}),
  };
  let result: ZoneNativeList | GeoClusterPage | undefined;
  try {
    await search.search(
      actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous',
      request,
      clock().getTime(),
      { digest: input.sources.releaseDigest, release },
      {
        deadline,
        scope: { actor, access, nativeT: at, deadline, routeKey },
        ...(geographic ? { geoConsumer: input.consumer } : { zoneConsumer: input.consumer }),
        ...(geoClusters
          ? {
              geoClusters: {
                request: geoClusters,
                complete(page: GeoClusterPage) {
                  result = page;
                },
              },
            }
          : {}),
        async complete(page) {
          if (geoClusters) return input.revalidate();
          const ids = page.subjects.map(({ id }) => id);
          if (!geographic && (ids.length > descriptor.body.limit || new Set(ids).size !== ids.length))
            return zoneUnavailable();
          if (!ids.length) {
            // The checked release window may contain no matching games and still have a successor.
            await input.revalidate();
            result = { subjects: [], next: page.next };
            return;
          }
          const reader = { ...dependencies, actor, deadline };
          const options = languages ? { languages } : {};
          const observation = geographic
            ? undefined
            : await readSubjectSummaryObservation(reader, ids, { ...options, exactSubjectCurrentness: true });
          const summaries = observation?.summaries ?? (await readSubjectSummaries(reader, ids, options));
          const subjects = page.subjects.map(({ id, type, labels, geo }) => {
            const summary = summaries.get(id);
            if (!summary || summary.type !== type || (geographic ? !geo : summary.id !== id)) return zoneUnavailable();
            return { id, type, labels, summary, ...(geographic && geo ? { geo } : {}) };
          });
          await input.revalidate(observation?.components);
          if (observation && !(await observation.current())) return zoneUnavailable();
          result = { subjects, next: page.next };
        },
      },
    );
  } catch (error) {
    const preparing = geographic && geoSearchPreparationNext(error);
    if (preparing && !geoClusters) {
      await input.revalidate();
      return { status: 'preparing', next: preparing };
    }
    if (error instanceof ProblemError) {
      if (error.code === 'search_restart_required') {
        if (geoClusters?.cursor ?? cursor) throw new ProblemError('stale_cursor');
        if (geoClusters) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
        return zoneUnavailable();
      }
      if (error.code === 'invalid_request' && error.errors?.some(({ pointer }) => pointer === '/cursor'))
        throw new ProblemError('invalid_cursor');
      if (!geoClusters && (error.code === 'index_not_ready' || error.code === 'unsupported_query'))
        return zoneUnavailable();
    }
    throw error;
  }
  return result ?? zoneUnavailable();
}
