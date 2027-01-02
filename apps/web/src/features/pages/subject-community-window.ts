import { useAdmittedPageTrail } from '../../search/use-admitted-page-trail';
import { createContext, useContext, useRef } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import type { ThreadReactionsProps } from '../../threads/thread-reactions';
import type { ThreadWatchProps } from '../../threads/thread-watch';
import { ReadingUpdateContext } from '../../shell/reading-continuity';
import type { CommunityKind, CommunityRegion, SubjectCommunity } from './subject-community';
import { communityRegionLinks, communityRegionReturnTo } from './subject-community-navigation';
import { subjectVisitReturn, withSubjectVisitReturn } from './subject-visit-navigation';
import { useSubjectCommunityReading } from './subject-community-lifetime';
import { useStreamHeadingLevel } from './view-heading';
import { useFollowedReviews } from './followed-reviews';
import { RatingControlContext } from './rating-control-context';

export const SubjectCommunityContext = createContext<SubjectCommunity | undefined>(undefined);
export const SubjectCommunityVerificationContext = createContext<VerificationConfig | undefined>(undefined);
export const SubjectCommunityRefreshContext = createContext<(() => Promise<void>) | undefined>(undefined);

/** Native, already scoped input from one composition node. A destination grants no write permission. */
export type CommunityWindowProps = {
  id: string;
  region: CommunityRegion;
  authors: SubjectCommunity['authors'];
  now: string;
  subject: { id: string; label: string };
  locale: string;
  href: string;
  node?: string;
  currentHref?: string;
  preparedTransport?: ThreadReactionsProps['preparedTransport'];
  preparedWatch?: ThreadWatchProps['native'];
};

/** Keep one current observation for rows, private actions, navigation and retry. */
export function useCommunityWindow(
  props: CommunityWindowProps,
  kind: CommunityKind,
  placement: 'overview' | 'page' | 'list',
  previewLimit?: number,
) {
  const { id, node, subject, locale, currentHref, href: destinationHref } = props;
  let { region, authors } = props;
  const paged = placement === 'page';
  const subjectReviews = kind === 'review' && placement !== 'list';
  const community = useContext(SubjectCommunityContext);
  const updatingReading = useContext(ReadingUpdateContext);
  const queryClient = useContext(QueryClientContext);
  const review = kind === 'review';
  // The review window changes independently of the reader's admitted return destination.
  const origin = currentHref && subjectVisitReturn(currentHref.split('#')[0], locale);
  const selection = origin ? new URL(origin, 'https://rezics.invalid').searchParams : undefined;
  const via = selection?.get('via');
  const board = selection?.get('board');
  const destination = via ? withSubjectVisitReturn(destinationHref, via, locale) : destinationHref;
  const href = board
    ? `${destination}${destination.includes('?') ? '&' : '?'}board=${encodeURIComponent(board)}`
    : destination;
  const control = useContext(RatingControlContext);
  const headingLevel = useStreamHeadingLevel(paged ? id : undefined);
  const rowHeadingLevel: 2 | 3 = headingLevel === 1 ? 2 : 3;
  const descriptor = JSON.stringify([
    id,
    node,
    subject.id,
    kind,
    locale,
    href,
    currentHref,
    placement,
    community?.contextId,
    region.state,
    region.request,
    region.state === 'ready' ? region.context : null,
    region.state === 'ready' ? region.contentCursor : null,
    region.state === 'ready' ? region.reactionsAsOf : null,
    region.state === 'ready' ? region.entry : null,
    region.state === 'ready'
      ? region.threads.map(({ id, rowKey, position, postRevisionId, card, nativeCard, actions }) => [
          id,
          rowKey,
          position,
          postRevisionId,
          card,
          nativeCard,
          actions,
        ])
      : null,
  ]);
  const reading = useSubjectCommunityReading({
    // Standalone ReviewList/ThreadList mounts have no observation key; equal descriptors are one visit.
    source: community?.sourceKey ?? descriptor,
    reader: community?.reader ?? null,
    queryKey: community?.queryKey,
    descriptor,
  });
  const source = community?.queryKey && queryClient?.getQueryState<{ kind: string }>(community.queryKey);
  const retainPublicRows =
    !reading.available &&
    updatingReading &&
    community?.reader === null &&
    source?.status === 'success' &&
    source.data?.kind === 'page';
  if (!reading.available && !retainPublicRows) region = { ...region, state: 'unavailable' };
  const publicRegion = region;
  const following = useFollowedReviews(
    subjectReviews &&
      reading.available &&
      !updatingReading &&
      region.state === 'ready' &&
      region.context.subjectId === subject.id
      ? reading.viewer
      : null,
    region.request,
    locale,
    currentHref,
    reading.key,
    reading.isCurrent,
    previewLimit,
  );
  if (following.region) {
    // The mounted Subject request owns every shareable address. The private page owns rows only.
    region = { ...following.region, ...(publicRegion.request ? { request: publicRegion.request } : {}) };
    authors = following.authors ?? null;
  }
  const viewerActionsCurrent = reading.available && (community?.reader == null || reading.privateActionsCurrent());
  if (!viewerActionsCurrent && region.state === 'ready') {
    region = {
      ...region,
      threads: region.threads.map(({ actions: _actions, viewerReaction: _viewerReaction, ...thread }) => thread),
    };
  }
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const router = useRouter({ warn: false });
  const personal = control?.subjectId === subject.id && control.locale === locale ? control : undefined;
  const signedIn = personal ? personal.session === 'signed-in' : reading.signedIn;
  const threads = region.state === 'ready' ? region.threads : [];
  const empty = region.state === 'ready' && threads.length === 0;
  const next = region.state === 'ready' ? region.next : null;
  const visit = currentHref ?? (subjectReviews && !paged ? personal?.returnTo : undefined);
  const returnTo = visit
    ? communityRegionReturnTo({
        currentHref: visit,
        locale,
        id,
        subjectId: subject.id,
        kind,
        paged,
        ...(node ? { node } : {}),
        region: publicRegion,
      })
    : undefined;
  const state = empty ? (next ? 'continuation' : 'empty') : region.state === 'ready' ? 'populated' : region.state;
  const links = communityRegionLinks({ href, paged, ...(node ? { node } : {}), region: publicRegion });
  const cursor = publicRegion.request?.cursor;
  const trail = useAdmittedPageTrail(
    JSON.stringify([locale, subject.id, kind, node, links.page(), publicRegion.request?.place, reading.viewer?.id]),
    cursor,
    publicRegion.state === 'ready' ? publicRegion.next : null,
    !paged
      ? 'reset'
      : updatingReading || publicRegion.state === 'unavailable' || publicRegion.state === 'loading'
        ? 'pending'
        : publicRegion.state === 'ready'
          ? 'ready'
          : 'reset',
  );
  const order = region.request?.sort ?? 'active';
  const occurrences = new Map<string, number>();
  const compact = !paged && previewLimit !== undefined;
  const visibleThreads = compact ? threads.slice(0, previewLimit) : threads;
  const rows = visibleThreads.map((thread) => {
    const occurrence = occurrences.get(thread.id) ?? 0;
    occurrences.set(thread.id, occurrence + 1);
    return { thread, key: thread.rowKey ?? `${thread.id}:${occurrence}` };
  });

  return {
    ...props,
    kind,
    paged,
    subjectReviews,
    review,
    compact,
    state,
    href: subjectReviews && !paged && region.request?.sort ? links.ordered(order) : href,
    selection,
    links,
    cursor,
    trail,
    order,
    returnTo,
    router,
    community,
    reading,
    updatingReading,
    retainPublicRows,
    viewerActionsCurrent,
    signedIn,
    personal,
    section,
    heading,
    headingLevel,
    rowHeadingLevel,
    publicRegion,
    following,
    region,
    authors,
    threads,
    rows,
    empty,
    next,
  };
}

export type CommunityWindow = ReturnType<typeof useCommunityWindow>;

export function useSubjectCommunity(kind: CommunityKind, node?: string) {
  const data = useContext(SubjectCommunityContext);
  const region = node && data?.nodes ? data.nodes[node] : data?.regions[kind];
  return data && region
    ? {
        region,
        authors: data.authors,
        now: data.now,
        reader: data.reader ?? null,
        contextId: data.contextId ?? null,
        sourceKey: data.sourceKey ?? data.now,
      }
    : undefined;
}
