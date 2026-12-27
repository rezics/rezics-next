import { QueryClient, QueryClientContext, queryOptions, useQuery } from '@tanstack/react-query';
import { useContext, useEffect, useRef, useState } from 'react';
import { useOperation } from '../kernel/exposure';
import { personalRead } from '../session/reading-policy';
import { getLocale } from '../paraglide/runtime.js';
import {
  assertHistoryCurrent,
  useHistoryAddress,
  useHistoryCurrentOrigin,
  type HistoryOrigin,
} from './activity/history-current-origin';
import { readCurrentFollowState, readFollowState, setFollow } from './follow-actions';
import { FollowSignIn } from './follow-sign-in';
import { FollowControl, type FollowControlProps } from './follow-control';
import type { FollowState } from './follow-records';
import { createFollowIntent, type FollowIntentOwner } from './mine-following-intent';
import { refreshFollowing } from './mine-following-refresh';

type FollowLifetime = {
  key: string;
  isCurrent: () => boolean;
  accepted?: boolean;
  mismatch?: boolean;
  data?: FollowState;
  epoch?: number | undefined;
};

/** The two-argument compatibility query remains a pure state read. Production supplies current admission. */
export const followStateQuery = (subject: string | null, targetId: string, lifetime?: FollowLifetime) =>
  queryOptions({
    ...personalRead,
    queryKey: ['follow-state', subject, targetId, ...(lifetime ? [lifetime.key] : [])],
    queryFn: async ({ signal }): Promise<FollowState> => {
      signal.throwIfAborted();
      if (lifetime) {
        assertHistoryCurrent(() => !!subject && lifetime.isCurrent(), signal);
        lifetime.accepted = false;
        let page;
        try {
          page = await readCurrentFollowState({ data: { targetId } });
          assertHistoryCurrent(lifetime.isCurrent, signal);
        } catch (error) {
          assertHistoryCurrent(lifetime.isCurrent, signal);
          throw error;
        }
        lifetime.mismatch = page.subject !== subject || page.targetId !== targetId;
        if (lifetime.mismatch)
          return page.subject === null && page.edge.state !== 'ready' ? page.edge : { state: 'unavailable' };
        lifetime.accepted = true;
        lifetime.data = page.edge;
        return page.edge;
      }
      const state = await readFollowState({ data: { targetId } });
      signal.throwIfAborted();
      return state;
    },
    // Admission checks compare the exact response object, including an unchanged edge on review.
    ...(lifetime ? { gcTime: 0, staleTime: Infinity, structuralSharing: false, refetchOnMount: false as const } : {}),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
const previewClient = new QueryClient();

const followOperations = ['follow.get', 'follow.put', 'follow.delete'] as const;

/** Supplied edges retain their parent's authority; unsupplied targets use one current BASIC edge read. */
export function FollowTargetControl({
  targetId,
  labelContext,
  panelTarget,
  chooseAudience,
  dismissPanel,
  allowPublic = true,
  following,
  idempotencyKey,
  menuTitle,
  renderAction,
  onFollowingChange,
  onRemoved,
  onRefollowed,
  onRemovalUnsettledChange,
  onReview,
  disabled = false,
  origin: parent,
  intentOwner: retainedIntent,
}: {
  targetId: string;
  labelContext?: string;
  panelTarget?: string;
  chooseAudience?: boolean;
  dismissPanel?: (() => void) | undefined;
  allowPublic?: boolean;
  following?: boolean | null;
  idempotencyKey?: string;
  menuTitle?: string;
  renderAction?: FollowControlProps['renderAction'];
  onFollowingChange?: (following: boolean) => void;
  onRemoved?: () => void;
  /** A confirmed removal on the current Following page can start a new, private follow. */
  onRefollowed?: () => void;
  /** Reports a current removal until success or the existing explicit recovery settles it. */
  onRemovalUnsettledChange?: (targetId: string, unsettled: boolean) => void;
  /** Supplied rows review only through their existing current list reader. */
  onReview?: (() => Promise<FollowState | null>) | undefined;
  /** Retained rows can show recovery while their list read is unavailable. */
  disabled?: boolean;
  /** Supplied owner rows retain their actual reader and mounted address. */
  origin?: HistoryOrigin;
  /** Following's visit retains the row command owner across list-result presentation changes. */
  intentOwner?: FollowIntentOwner;
}) {
  const canFollow = useOperation('follow.put');
  const canRemove = useOperation('follow.delete');
  const canRead = useOperation('follow.get');
  const address = useHistoryAddress(null, undefined, getLocale());
  const origin = useHistoryCurrentOrigin(JSON.stringify([address.key, targetId]), followOperations, null, parent, [
    canRead,
    canFollow,
    canRemove,
  ]);
  const viewer = origin.subject;
  const identity = origin.boundary.id;
  const localIntent = useRef<{ identity: string; targetId: string; owner: FollowIntentOwner } | null>(null);
  if (
    !retainedIntent &&
    (!localIntent.current || localIntent.current.identity !== identity || localIntent.current.targetId !== targetId)
  )
    localIntent.current = { identity, targetId, owner: createFollowIntent() };
  const intentOwner = retainedIntent ?? localIntent.current!.owner;
  const [readGeneration, setReadGeneration] = useState(0);
  const readRef = useRef<FollowLifetime | null>(null);
  const readKey = JSON.stringify([origin.lifetime(0), readGeneration, following === undefined]);
  if (readRef.current?.key !== readKey || readRef.current.epoch !== origin.epoch(0)) {
    const previous = readRef.current;
    const lifetime: FollowLifetime = {
      ...(previous?.key === readKey ? previous : {}),
      key: readKey,
      epoch: origin.epoch(0),
      isCurrent: () => readRef.current === lifetime && address.isCurrent() && origin.current(0),
    };
    readRef.current = lifetime;
  }
  const readLifetime = readRef.current;
  const queryClient = useContext(QueryClientContext) ?? previewClient;
  const options = followStateQuery(viewer, targetId, readLifetime);
  const read = useQuery(
    {
      ...options,
      enabled:
        personalRead.enabled &&
        origin.authoritative &&
        following === undefined &&
        !!viewer &&
        origin.allowed[0] === true &&
        address.isCurrent(),
    },
    queryClient,
  );
  const observed =
    read.data?.state === 'ready' && readLifetime.accepted && readLifetime.data === read.data
      ? read.data.following
      : undefined;
  useEffect(() => {
    if (observed !== undefined && readLifetime.isCurrent()) onFollowingChange?.(observed);
  }, [observed, readLifetime, onFollowingChange]);
  if (origin.session.state === 'signed-out' && !onRemoved && !onRefollowed && !menuTitle)
    return <FollowSignIn renderAction={renderAction} />;
  if (viewer === null || (!origin.retained[1] && !origin.retained[2]) || (renderAction && !canFollow && !canRemove))
    return renderAction?.({ following: false, entry: null }) ?? null;
  const initial: FollowState =
    following !== undefined
      ? following === null
        ? { state: 'unavailable' }
        : { state: 'ready', following }
      : !canRead || !origin.allowed[0]
        ? { state: 'forbidden' }
        : read.isPending
          ? { state: 'pending' }
          : read.isError
            ? { state: 'unavailable' }
            : read.data?.state === 'signed-out'
              ? { state: 'unavailable' }
              : (read.data ?? { state: 'unavailable' });
  const acceptedRead = () =>
    readLifetime.accepted === true &&
    queryClient.getQueryState(options.queryKey)?.status === 'success' &&
    queryClient.getQueryData(options.queryKey) === readLifetime.data;
  const isCurrent = (next: boolean) =>
    address.isCurrent() && origin.current(next ? 1 : 2) && (following !== undefined || !next || acceptedRead());
  const Wrapper = renderAction ? 'div' : 'span';
  return (
    <Wrapper hidden={!canFollow && !canRemove}>
      <FollowControl
        key={identity}
        targetId={targetId}
        dismissPanel={dismissPanel}
        chooseAudience={chooseAudience}
        refollow={!!onRefollowed}
        allowPublic={allowPublic && !onRefollowed}
        {...(labelContext ? { labelContext } : {})}
        {...(panelTarget ? { panelTarget } : {})}
        initial={initial}
        readLifetime={following === undefined ? readLifetime.key : identity}
        isCurrent={isCurrent}
        canFollow={origin.retained[1] === true && !onRemoved}
        canRemove={origin.retained[2] === true && !onRefollowed}
        ready={!disabled && !!origin.session.csrfToken && (origin.allowed[1] === true || origin.allowed[2] === true)}
        {...(idempotencyKey ? { idempotencyKey } : {})}
        intentOwner={intentOwner}
        {...(menuTitle ? { menuTitle } : {})}
        {...(renderAction ? { renderAction } : {})}
        {...(onRemovalUnsettledChange
          ? {
              onRemovalUnsettledChange: (unsettled: boolean) => {
                if (isCurrent(!!onRefollowed)) onRemovalUnsettledChange(targetId, unsettled);
              },
            }
          : {})}
        {...(following !== undefined
          ? onReview
            ? { onReview }
            : {}
          : canRead && origin.allowed[0]
            ? {
                onReview: async () => {
                  if (!readLifetime.isCurrent()) return null;
                  const result = await read.refetch();
                  return readLifetime.isCurrent() && !result.isError && acceptedRead() ? (result.data ?? null) : null;
                },
              }
            : {})}
        {...(following === undefined && canRead && origin.allowed[0]
          ? {
              onRetry: () => {
                if (readLifetime.isCurrent()) setReadGeneration((generation) => generation + 1);
              },
            }
          : {})}
        write={(input) => {
          if (!isCurrent(input.following)) return Promise.resolve({ ok: false, reason: 'unavailable' });
          return (
            intentOwner.dispatch(
              input,
              viewer,
              () => origin.credential(input.following ? 1 : 2),
              (command, credential) => setFollow({ data: command, headers: { 'X-CSRF-Token': credential } }),
            ) ?? Promise.resolve({ ok: false, reason: 'unavailable' })
          );
        }}
        onAccepted={(next, input) => {
          if (!isCurrent(input.following)) return false;
          // A write retains its originating read. Read retirement alone does not cancel an admitted DELETE.
          // The command itself supplies the own-edge result when GET failed. A
          // replacement read or revoked read admission still cannot inherit it.
          const reconcile = following !== undefined || (readLifetime.isCurrent() && !readLifetime.mismatch);
          if (readLifetime?.isCurrent()) {
            void queryClient.cancelQueries({ queryKey: options.queryKey, exact: true });
            if (!isCurrent(input.following)) return false;
            const data = queryClient.setQueryData<FollowState>(options.queryKey, (): FollowState =>
              reconcile ? { state: 'ready', following: next } : { state: 'unavailable' },
            );
            // Retain the cache identity so our own successful write does not revoke its reader.
            if (data) {
              readLifetime.data = data;
              readLifetime.accepted = reconcile;
            }
          }
          if (reconcile && isCurrent(input.following)) {
            // Each mounted reader keeps its own authority. Refresh the other placements for this same edge.
            void queryClient.invalidateQueries({
              queryKey: followStateQuery(viewer, targetId).queryKey,
              predicate: (query) => query.queryKey.length === 4 && query.queryKey[3] !== readLifetime.key,
            });
            queryClient.setQueryData<FollowState>(followStateQuery(viewer, targetId).queryKey, (): FollowState => ({
              state: 'ready',
              following: next,
            }));
          }
          if (next && isCurrent(input.following)) onRefollowed?.();
          if (!next && isCurrent(input.following)) onRemoved?.();
          if (viewer && isCurrent(input.following))
            refreshFollowing(queryClient, viewer, !!onRemoved || !!onRefollowed);
          return reconcile;
        }}
      />
    </Wrapper>
  );
}
