import type { GeoTypeListRead, PageRead, PageReadPlan, TypeListGeoMatch } from '@rezics/composition';
import type { FilterDocument } from '@rezics/filter';
import type { GeoClusterPage, GeoScopedClusterRequest } from '@rezics/geo-contract';
import type { AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { geoSearchPreparationNext } from '../search/index.ts';
import type { readRelease } from '../semantic/definitions.ts';
import { readSubjectSummaries, type SubjectSummary } from '../semantic/summaries.ts';
import { zoneUnavailable, type ZoneSourceDependencies, type ZoneSources } from './membership.ts';

function isGeoTypeList(read: PageRead): read is GeoTypeListRead {
  return read.kind === 'search' && read.body.geo !== undefined;
}

/** Find the configured geographic native list without reading any source. */
export function zoneGeoTypeList(plan: PageReadPlan): [key: string, descriptor: GeoTypeListRead] | undefined {
  for (const [key, read] of Object.entries(plan.reads)) if (isGeoTypeList(read)) return [key, read];
}

export function zoneNativeListCount(plan: PageReadPlan): number {
  return Object.values(plan.reads).filter((read) => read.kind === 'search' || read.kind === 'members').length;
}

/** Scope restrictions are a disjunction and the authored TypeList adds a conjunct. */
function exactGeoFilter(sources: ZoneSources, filter: FilterDocument): FilterDocument {
  if (!sources.scopes.length || sources.mounts.length) return zoneUnavailable();
  const scopes = sources.scopes.map((saved) => ({ saved }));
  return {
    and: [scopes.length === 1 ? scopes[0]! : { or: scopes }, ...('and' in filter ? filter.and : [filter])],
  };
}

type ZoneGeoList = {
  subjects: {
    id: string;
    type: string;
    labels: Record<string, string>;
    summary: SubjectSummary;
    geo: TypeListGeoMatch;
  }[];
  next: string | null;
};

/** Search owns matching, page completeness and clusters. Zone supplies its exact source and current route. */
export async function readZoneGeoList(
  dependencies: ZoneSourceDependencies,
  input: {
    actor: Actor;
    at: AuthoritativeTime;
    deadline: number;
    sources: ZoneSources;
    release: NonNullable<Awaited<ReturnType<typeof readRelease>>>;
    descriptor: GeoTypeListRead;
    consumer: string;
    cursor?: string;
    geoClusters?: GeoScopedClusterRequest;
    languages?: readonly string[];
    revalidate(): Promise<void>;
  },
): Promise<ZoneGeoList | GeoClusterPage | { status: 'preparing'; next: string }> {
  const { access, clock, routeKey, search } = dependencies;
  if (!search) return zoneUnavailable();
  const { descriptor, actor, deadline, at, release, languages, cursor, geoClusters } = input;
  const request = {
    ...descriptor.body,
    filter: exactGeoFilter(input.sources, descriptor.body.filter),
    ...(cursor ? { cursor } : {}),
    ...(languages ? { languages: [...languages] } : {}),
  };
  let result: ZoneGeoList | GeoClusterPage | undefined;
  try {
    await search.search(
      actor.kind === 'account' ? `account:${actor.accountId}` : 'anonymous',
      request,
      clock().getTime(),
      { digest: input.sources.releaseDigest, release },
      {
        deadline,
        scope: { actor, access, nativeT: at, deadline, routeKey },
        geoConsumer: input.consumer,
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
          const summaries = await readSubjectSummaries(
            { ...dependencies, actor, deadline },
            page.subjects.map(({ id }) => id),
            languages ? { languages } : {},
          );
          const subjects = page.subjects.map(({ id, type, labels, geo }) => {
            const summary = summaries.get(id);
            if (!summary || summary.type !== type || !geo) return zoneUnavailable();
            return { id, type, labels, summary, geo };
          });
          await input.revalidate();
          result = { subjects, next: page.next };
        },
      },
    );
  } catch (error) {
    const preparing = geoSearchPreparationNext(error);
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
