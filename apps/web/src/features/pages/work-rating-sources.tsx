import { QueryClientContext, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';
import { browserObservation } from '../../reader/lifetime/index';
import { useSession } from '../../session/query';
import { OverviewContext } from './overview-context';
import type { ReadingDomain } from './reading-overview';
import type { Figure, RatingQuestion } from './subject-ratings';
import { readWorkRatingSources } from './work-rating-sources-actions';

export type WorkRatingSource = {
  id: string;
  name: string;
  question: RatingQuestion;
  figure: Figure;
  /** A disclosed question can target the exact Work or the release selected on its own page. */
  answerTarget?: string;
  /** Only an invitation bound to a configured question must recheck that assignment. */
  assigned?: true;
};
export type WorkRatingSources = {
  subjectId: string;
  contextual?: WorkRatingSource;
  place?: Pick<WorkRatingSource, 'id' | 'name'>;
  prompt?: WorkRatingSource;
};
export type WorkRatingVisit = {
  subjectId: string;
  domain: ReadingDomain | 'asset';
  locale: string;
  realm?: string | undefined;
};

export const WorkRatingSourcesContext = createContext<WorkRatingSources | undefined>(undefined);

export function useWorkRatingSources({ subjectId }: WorkRatingVisit): WorkRatingSources | undefined {
  const sources = useContext(WorkRatingSourcesContext);
  return sources?.subjectId === subjectId ? sources : undefined;
}

export function WorkRatingSourcesProvider({ children, ...visit }: WorkRatingVisit & { children: ReactNode }) {
  const client = useContext(QueryClientContext);
  const supplied = useContext(WorkRatingSourcesContext);
  if (!client || supplied) return children;
  return <LiveSources {...visit}>{children}</LiveSources>;
}

function LiveSources({ children, ...visit }: WorkRatingVisit & { children: ReactNode }) {
  const page = useContext(OverviewContext);
  const session = useSession();
  const owner = browserObservation(useQueryClient());
  const current = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const identity = current.state === 'signed-in' ? current.observation : null;
  const ready = identity
    ? session.state === 'signed-in' && session.subject === identity.subject
    : session.state === 'signed-out' && current.state === 'signed-out';
  const expectedReader = identity?.subject ?? null;
  const { subjectId, locale, domain, realm } = visit;
  // Global can only offer a Work prompt. A Realm can still supply its own figure and review link.
  const globalSeriesOrEdition =
    domain === 'book' &&
    page?.subject === subjectId &&
    !realm &&
    !page.realm &&
    page.context?.population.kind !== 'realm' &&
    (page.subjectType === 'schema:BookSeries' || page.subjectType === 'bf:Instance');
  const enabled = ready && !globalSeriesOrEdition && typeof window !== 'undefined';
  // One draw per visit. Re-rendering, opening a dialog or refreshing a vote must not roll a new prompt.
  const [draw] = useState(() => Math.random());
  const query = useQuery({
    queryKey: [
      'work-rating-sources',
      expectedReader,
      subjectId,
      identity?.id ?? null,
      locale,
      domain,
      realm ?? null,
      draw,
    ],
    enabled,
    queryFn: ({ signal }) => readWorkRatingSources({ data: { ...visit, expectedReader, draw }, signal }),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const sources = enabled && query.isSuccess && query.data?.subjectId === subjectId ? query.data : undefined;
  return <WorkRatingSourcesContext.Provider value={sources}>{children}</WorkRatingSourcesContext.Provider>;
}
