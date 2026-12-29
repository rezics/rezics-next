import type { FeedPage } from '@rezics/client';
import { useMemo } from 'react';
import { FollowControl, type FollowState } from './follow-control';
import { setFollow } from './follow-actions';
import { refreshFollowing } from './mine-following-refresh';
import { useReaderCurrentOrigin, type ReaderOrigin, type useReaderAddress } from '../session/reader';
import { sessionQuery } from '../session/query';
import type { Locale } from '../paraglide/runtime.js';

const operations = ['follow.put', 'follow.delete'] as const;
type FeedItem = FeedPage['feedItems'][number];
type Row = Extract<FeedPage['viewerFollows'], { state: 'current' }>['rows'][number];
type HomeFollowEdge = Pick<Row, 'targetType' | 'following'> & Row['actions'];

type ReviewedEdge = Extract<FollowState, { state: 'ready' }> | null;

type HomeFollowPage = {
  page: FeedPage | undefined;
  targetType: (item: FeedItem) => Row['targetType'] | undefined;
  title: (item: FeedItem, locale: string) => string;
  address: ReturnType<typeof useReaderAddress>;
  lease: ReaderOrigin;
  reader: string;
  matchesViewer: (session: ReturnType<typeof useReaderCurrentOrigin>['session']) => boolean;
  pageCurrent: () => boolean;
  locale: string;
  retry: () => void;
  review: (current: () => boolean, resolve: (page: FeedPage) => ReviewedEdge) => Promise<ReviewedEdge>;
};

/** Accept only a complete batch for the exact disclosed page. The wire may arrive before client republication. */
function ownFollows(
  page: FeedPage | undefined,
  targetType: HomeFollowPage['targetType'],
): ReadonlyMap<string, HomeFollowEdge> | undefined {
  if (!page || !('viewerFollows' in page)) return;
  const value = page.viewerFollows;
  if (!value || typeof value !== 'object' || !('state' in value) || value.state !== 'current' || !('rows' in value))
    return;
  const targets = new Map<string, Row['targetType']>();
  for (const item of page.feedItems) {
    const type = targetType(item);
    if (!type) continue;
    if (targets.has(item.key.id)) return;
    targets.set(item.key.id, type);
  }
  if (!Array.isArray(value.rows) || value.rows.length !== targets.size) return;
  const own = new Map<string, HomeFollowEdge>();
  for (const row of value.rows) {
    if (
      !row ||
      (row.targetType !== 'realm' && row.targetType !== 'collection') ||
      targets.get(row.targetId) !== row.targetType ||
      own.has(row.targetId) ||
      typeof row.following !== 'boolean' ||
      typeof row.actions?.follow !== 'boolean' ||
      typeof row.actions?.unfollow !== 'boolean'
    )
      return;
    own.set(row.targetId, {
      targetType: row.targetType,
      following: row.following,
      follow: row.actions.follow,
      unfollow: row.actions.unfollow,
    });
  }
  return own;
}

/** One admission per Home response. Only its own edge advice can enable a direction. */
export function useHomeFollow({
  page,
  targetType,
  title,
  address,
  lease,
  reader,
  matchesViewer,
  pageCurrent,
  locale,
  retry,
  review,
}: HomeFollowPage) {
  const origin = useReaderCurrentOrigin(address.key, operations, null, lease);
  const rows = useMemo(() => ownFollows(page, targetType), [page, targetType]);
  const session = origin.client.getQueryState(sessionQuery.queryKey);
  const bound =
    origin.subject === reader &&
    origin.authoritative &&
    session?.fetchStatus === 'idle' &&
    !session.isInvalidated &&
    matchesViewer(origin.session);
  const current = () => {
    const session = origin.client.getQueryState(sessionQuery.queryKey);
    return (
      bound &&
      pageCurrent() &&
      lease.isCurrent() &&
      address.isCurrent() &&
      origin.boundary.mounted &&
      origin.boundary.active &&
      session?.status === 'success' &&
      session.fetchStatus === 'idle' &&
      !session.isInvalidated &&
      !!session.data &&
      matchesViewer(session.data)
    );
  };

  return (item: FeedItem) => {
    const type = targetType(item);
    if (!type || !bound || !page?.viewerFollows) return null;
    const targetId = item.key.id;
    const edge = rows?.get(targetId);
    const canFollow = origin.allowed[0] === true && edge?.follow === true;
    const canRemove = origin.allowed[1] === true && edge?.unfollow === true;
    if (edge && !edge.following && !canFollow) return null;
    const isCurrent = (following: boolean) =>
      (following ? canFollow : canRemove) && current() && origin.current(following ? 0 : 1);
    return (
      <FollowControl
        key={origin.boundary.id}
        locale={locale as Locale}
        labelContext={title(item, locale)}
        targetId={targetId}
        initial={edge ? { state: 'ready', following: edge.following } : { state: 'unavailable' }}
        canFollow={canFollow}
        canRemove={canRemove}
        ready={bound}
        readLifetime={origin.boundary.id}
        isCurrent={isCurrent}
        unavailableOnUnknownWrite
        {...(!edge
          ? {
              onRetry: () => {
                if (current()) retry();
              },
            }
          : {})}
        onReview={() =>
          review(current, (page) => {
            const reviewed = ownFollows(page, targetType)?.get(targetId);
            return reviewed?.targetType === type ? { state: 'ready', following: reviewed.following } : null;
          })
        }
        write={(command) => {
          const token = isCurrent(command.following) && origin.credential(command.following ? 0 : 1);
          return token
            ? setFollow({ data: { ...command, expectedReader: reader }, headers: { 'X-CSRF-Token': token } })
            : Promise.resolve({ ok: false, reason: 'unavailable' });
        }}
        onAccepted={(_following, command) => {
          if (!isCurrent(command.following)) return false;
          refreshFollowing(origin.client, reader, false);
          return true;
        }}
      />
    );
  };
}
