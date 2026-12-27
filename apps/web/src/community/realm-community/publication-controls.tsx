import { useMemo } from 'react';
import {
  BoardPinBadge,
  BoardPinThreadControls,
  useBoardPinPage,
  useBoardPinVisit,
} from '../../threads/board-pins/controller';
import { BoardWatchControl, type BoardWatchControlProps } from '../../threads/board-watch/control';
import type { BoardWatchNative } from '../../threads/board-watch/contract';
import type { BoardPinProducer } from '../../threads/board-pins/contract';
import { SlowModePortProvider, SlowModeSetting, type SlowModePort } from '../../threads/slow-mode';

const watch: BoardWatchNative = {
  async read(input) {
    const { realmPublicationControl } = await import('./publication-controls-server');
    if (input.isCurrent?.() === false) return { kind: 'access-lost' };
    const result = await realmPublicationControl({
      data: { operation: 'read-watch', placeId: input.boardId, viewerId: input.accountId },
      headers: { 'X-CSRF-Token': input.csrfToken },
    });
    return result.operation === 'read-watch' ? result.value : { kind: 'unavailable' };
  },
  async set(input) {
    const { realmPublicationControl } = await import('./publication-controls-server');
    if (input.isCurrent?.() === false) return { kind: 'refused', reason: 'access-lost' };
    const result = await realmPublicationControl({
      data: {
        operation: 'set-watch',
        placeId: input.boardId,
        viewerId: input.accountId,
        watching: input.watching,
        expectedRevision: input.expectedRevision,
        ...(input.selection ? { selection: input.selection } : {}),
        ...(input.replace ? { replace: input.replace } : {}),
        key: input.idempotencyKey,
      },
      headers: { 'X-CSRF-Token': input.csrfToken },
    });
    return result.operation === 'set-watch' ? result.value : { kind: 'unknown' };
  },
};

export function RealmDiscussionWatch({
  placeId,
  ...props
}: Pick<BoardWatchControlProps, 'returnTo' | 'session' | 'authority' | 'placeTitle' | 'choice'> & { placeId: string }) {
  return <BoardWatchControl {...props} boardId={placeId} native={watch} />;
}

export function usePublicationSlowMode(viewerId: string, kind: 'discussion' | 'review') {
  return useMemo<SlowModePort>(
    () => ({
      async read({ boardId, signal }) {
        const { realmPublicationControl } = await import('./publication-controls-server');
        if (signal?.aborted) return { kind: 'unavailable' };
        const result = await realmPublicationControl({
          data: { operation: 'read-slow-mode', placeId: boardId, viewerId, kind },
          ...(signal ? { signal } : {}),
        });
        return result.operation === 'read-slow-mode' ? result.value : { kind: 'unavailable' };
      },
      async change(input) {
        const { realmPublicationControl } = await import('./publication-controls-server');
        if (input.signal?.aborted) return { kind: 'denied' };
        const result = await realmPublicationControl({
          data: {
            operation: 'set-slow-mode',
            placeId: input.boardId,
            viewerId: input.subject,
            kind,
            intervalSeconds: input.intervalSeconds,
            key: input.idempotencyKey,
          },
          headers: { 'X-CSRF-Token': input.csrfToken },
          ...(input.signal ? { signal: input.signal } : {}),
        });
        return result.operation === 'set-slow-mode' ? result.value : { kind: 'unknown' };
      },
    }),
    [viewerId, kind],
  );
}

export function RealmDiscussionSlowMode({
  placeId,
  viewerId,
  authority,
}: {
  placeId: string;
  viewerId: string;
  authority: BoardWatchControlProps['authority'];
}) {
  const source = useMemo(() => ({ identity: authority, current: authority.isCurrent }), [authority]);
  const port = usePublicationSlowMode(viewerId, 'discussion');
  return (
    <SlowModePortProvider port={port}>
      <SlowModeSetting boardId={placeId} scopeKey={authority.key} source={source} />
    </SlowModePortProvider>
  );
}

type PinPolicy = { kind: 'discussion' | 'review' };

function createPublicationPinProducer(policy: PinPolicy): BoardPinProducer {
  return {
    async inspectSelected(input, sender) {
      const { realmPublicationControl } = await import('./publication-controls-server');
      if (input.signal.aborted) return { state: 'unavailable' };
      const result = await realmPublicationControl({
        data: {
          operation: 'pin-advice',
          placeId: input.boardId,
          viewerId: input.viewerId,
          ...policy,
          selection: {
            selected: input.selected,
            ...(input.pinRevision === undefined ? {} : { pinRevision: input.pinRevision }),
          },
        },
        headers: { 'X-CSRF-Token': sender.csrfToken },
        signal: input.signal,
      });
      return result.operation === 'pin-advice' ? result.value : { state: 'unavailable' };
    },
    async readPage() {
      return { state: 'unavailable' };
    },
    async change(input) {
      const { realmPublicationControl } = await import('./publication-controls-server');
      const result = await realmPublicationControl({
        data: {
          operation: 'set-pin',
          placeId: input.boardId,
          viewerId: input.sender.subject,
          ...policy,
          threadId: input.threadId,
          pinned: input.action === 'pin',
          key: input.key,
        },
        headers: { 'X-CSRF-Token': input.sender.csrfToken },
      });
      return result.operation === 'set-pin' ? result.value : { state: 'unknown' };
    },
  };
}

export const realmDiscussionPinProducer = createPublicationPinProducer({ kind: 'discussion' });

export function ThreadPublicationPin({
  placeId,
  kind,
  threadId,
  sourceRevisionId,
  title,
  isCurrent,
}: PinPolicy & {
  placeId: string;
  threadId: string;
  sourceRevisionId: string;
  title: string;
  isCurrent?: () => boolean;
}) {
  const producer = useMemo(() => createPublicationPinProducer({ kind }), [kind]);
  const visit = useBoardPinVisit();
  const pins = useBoardPinPage({
    boardId: placeId,
    threadIds: [threadId],
    adviceSelection: { selected: [{ placeId, threadId, sourceRevisionId }] },
    producer,
    visit,
    ...(isCurrent ? { sourceCurrent: isCurrent } : {}),
  });
  const row = pins.state.state === 'ready' ? pins.state.byThreadId.get(threadId) : undefined;
  const status = pins.rowStatuses[threadId];
  if (!row && !status) return null;
  return (
    <>
      <BoardPinBadge pinned={row?.pinned === true} />
      <BoardPinThreadControls
        discussionTitle={title}
        {...(row ? { row } : {})}
        {...(status ? { status } : {})}
        management={pins.state.state === 'ready' ? pins.state.management : null}
        sender={pins.sender}
        onChange={(action) => pins.start(threadId, action)}
        onRetry={() => pins.retry(threadId)}
        onRefresh={pins.refresh}
      />
    </>
  );
}
