import { useDeliveryWake } from '../presence';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { useInboxAmbient } from './adapters/ambient-view.tsx';
import { unreadCountFetchBlocked, unreadCountQueryFor, unreadCountRetryAt } from './inbox-query';
import type { NativeInboxFailure, UnreadCount } from './inbox-read';
import { useInboxViewer } from './inbox-viewer';
import { m } from '../paraglide/messages.js';
import { usePreferenceRetry } from '../settings/preference-failure-retry';

export function unreadBadgeLabel(count: {
  count: number;
  capped: boolean;
  basis?: 'current-visible-unread' | 'current-visible-lower-bound';
}): string | null {
  const lowerBound = count.basis === 'current-visible-lower-bound' || count.capped;
  if (count.count <= 0 && !count.capped && !lowerBound) return null;
  if (count.count >= 100) return '99+';
  return lowerBound ? `≥${count.count}` : String(count.count);
}

export function UnreadBadgeView({ data, failed = false }: { data?: UnreadCount | undefined; failed?: boolean }) {
  if (!failed && data?.signedIn === false) return null;
  if (failed || !data?.signedIn || data.state !== 'ready')
    return (
      <span
        role="img"
        aria-label={m.inbox_unread_unavailable()}
        title={m.inbox_unread_unavailable()}
        className="ms-auto inline-block size-2 shrink-0 rounded-full bg-primary"
      />
    );
  const label = unreadBadgeLabel(data);
  return label ? (
    <span className="ms-auto inline-flex min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none whitespace-nowrap text-primary-foreground">
      <span className="sr-only">{m.inbox_unread_count({ count: label })}</span>
      <span aria-hidden="true">{label}</span>
    </span>
  ) : null;
}

export function useInboxUnreadCount(refreshOnReturn = false) {
  const { now } = useInboxAmbient();
  const { viewer } = useInboxViewer();
  const query = useQuery(unreadCountQueryFor(viewer, now, refreshOnReturn));
  const current = viewer?.isCurrent() ? viewer : null;
  useDeliveryWake('inbox', () => {
    if (current?.isCurrent() && !unreadCountFetchBlocked(current, now())) void query.refetch({ cancelRefetch: false });
  });
  return { ...query, data: current ? query.data : undefined, viewer: current };
}

export function UnreadBadge() {
  const { viewer, data, isError } = useInboxUnreadCount();
  return viewer ? <UnreadBadgeView data={data} failed={isError} /> : null;
}

function unreadCountDenied(failure: NativeInboxFailure | undefined) {
  return (
    failure?.status === 401 ||
    failure?.status === 403 ||
    failure?.code === 'unauthorized' ||
    failure?.code === 'forbidden'
  );
}

function unreadSummaryCopy(
  data: UnreadCount | undefined,
  loadedUnread: number,
  pending: boolean,
  failed: boolean,
): { status: string; retry: boolean } {
  if (pending && !data) return { status: m.inbox_unread_loading(), retry: false };
  if (data && !data.signedIn) return { status: m.inbox_unread_signed_out(), retry: false };
  if (failed || (data?.signedIn && data.state === 'unavailable')) {
    const failure = data?.signedIn && data.state === 'unavailable' ? data.failure : undefined;
    if (failure?.code === 'platform_closed') return { status: m.inbox_unread_closed(), retry: false };
    if (unreadCountDenied(failure)) return { status: m.inbox_unread_denied(), retry: true };
    return { status: m.inbox_unread_unavailable(), retry: true };
  }
  if (data?.signedIn && data.state === 'ready') {
    if (data.basis === 'current-visible-lower-bound' || data.capped)
      return { status: m.inbox_unread_lower_bound({ count: String(data.count) }), retry: false };
    // A page can contradict an older exact total, but cannot supply a replacement total.
    if (data.count < loadedUnread) return { status: m.inbox_unread_mismatch(), retry: true };
    if (data.count === 0) return { status: m.inbox_unread_none(), retry: false };
    if (data.count === 1) return { status: m.inbox_unread_one(), retry: false };
    return { status: m.inbox_unread_count({ count: String(data.count) }), retry: false };
  }
  return { status: m.inbox_unread_loading(), retry: false };
}

export function InboxUnreadSummary({
  receipt,
  loadedUnread,
  refreshOnReturn,
  showPageStatus,
}: {
  receipt: object | null;
  loadedUnread: number;
  refreshOnReturn?: boolean;
  showPageStatus?: boolean;
}) {
  const { now } = useInboxAmbient();
  const { viewer, data, isPending, isError, isFetching, refetch } = useInboxUnreadCount(refreshOnReturn);
  const failure = data?.signedIn && data.state === 'unavailable' ? data.failure : undefined;
  usePreferenceRetry(failure, viewer ? unreadCountRetryAt(viewer) : 0);
  const client = useQueryClient();
  const checked = useRef<object | null>(null);
  const mismatch =
    viewer &&
    receipt &&
    !isError &&
    !isFetching &&
    data?.signedIn &&
    data.state === 'ready' &&
    !data.capped &&
    data.basis === 'current-visible-unread' &&
    data.count < loadedUnread;
  // An admitted page can contradict a cached total. Only the count endpoint can replace it.
  useVisibleRead(receipt, mismatch ? 0 : null, () => {
    if (!receipt || checked.current === receipt || !viewer?.isCurrent() || unreadCountFetchBlocked(viewer, now()))
      return;
    const current = client.getQueryState(unreadCountQueryFor(viewer, now).queryKey);
    if (current?.data !== data || current?.fetchStatus !== 'idle' || current.status !== 'success') return;
    checked.current = receipt;
    void refetch({ cancelRefetch: false });
  });
  if (!viewer) return null;
  const blocked = unreadCountFetchBlocked(viewer, now());
  const copy = unreadSummaryCopy(data, loadedUnread, isPending, isError);
  const caughtUp =
    !isError &&
    data?.signedIn &&
    data.state === 'ready' &&
    data.count === 0 &&
    !data.capped &&
    data.basis === 'current-visible-unread';
  return (
    <section
      role="status"
      aria-label={m.inbox_unread_summary()}
      aria-busy={isFetching}
      className="mt-1 min-w-0 space-y-1"
    >
      <p className="wrap-anywhere text-sm text-muted-foreground">{copy.status}</p>
      {showPageStatus && !caughtUp ? (
        <p className="text-sm text-muted-foreground">{m.inbox_triage_no_unread_loaded()}</p>
      ) : null}
      {blocked ? <p className="wrap-anywhere text-sm text-muted-foreground">{m.settings_retry_wait()}</p> : null}
      {copy.retry ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={blocked || isFetching || !viewer.isCurrent()}
          onClick={() => {
            if (!viewer.isCurrent() || unreadCountFetchBlocked(viewer, now()) || isFetching) return;
            void refetch({ cancelRefetch: false });
          }}
        >
          {m.inbox_unread_retry()}
        </Button>
      ) : null}
    </section>
  );
}
