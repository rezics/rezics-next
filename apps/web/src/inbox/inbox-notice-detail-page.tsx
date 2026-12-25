import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { preferenceRetryDeadline, usePreferenceRetry } from '../settings/preference-failure-retry';
import { useInboxAmbient } from './adapters/ambient-view';
import { useInboxShell } from './adapters/shell';
import { inboxAcknowledgementRecovery, type InboxAcknowledgementRecovery } from './inbox-acknowledgement-recovery';
import { ConversationMute, mutableConversation } from './conversation-mute';
import { InboxEntryState } from './inbox-entry-state';
import { InboxNoticeBackLink, InboxNoticeDetailView } from './inbox-notice-detail';
import { NoticeAcknowledgement } from './notice-acknowledgement';
import { markInboxViewerNoticeSeen } from './inbox-query';
import { canReturnFromNotice, confirmInboxDetailRead, plainInboxVisit } from './inbox-return';
import {
  inboxSeenFailure,
  readInboxNoticeDetail,
  type InboxNoticeDetail,
  type InboxNoticeSeenAttempt,
  type InboxPageQuery,
  type NativeInboxFailure,
} from './inbox-read';
import { forInboxViewer, inboxViewerCsrfToken, useInboxViewer, type InboxViewer } from './inbox-viewer';
import type { InboxContentPort } from './ports/content';

type Props = { address: InboxPageQuery; noticeId: string; content: InboxContentPort };

function noticeWithdrawn(failure: NativeInboxFailure) {
  return (
    failure.status === 401 ||
    failure.status === 403 ||
    failure.status === 404 ||
    failure.code === 'unauthorized' ||
    failure.code === 'forbidden' ||
    failure.code === 'not_found'
  );
}

function canRetryNotice(failure: NativeInboxFailure) {
  return (
    !noticeWithdrawn(failure) &&
    failure.code !== 'platform_closed' &&
    failure.retryable !== false &&
    (failure.status === null || failure.status === 408 || failure.status === 429 || failure.status >= 500)
  );
}

export function InboxNoticeDetailPage(props: Props) {
  const { state, viewer, sessionRead, csrfToken } = useInboxViewer();
  if (!viewer)
    return <InboxEntryState state={state} sessionRead={sessionRead} SignInPrompt={props.content.SignInPrompt} />;
  const { noticeId, address } = props;
  return (
    <ViewerNoticeDetail
      key={JSON.stringify([viewer.epoch, csrfToken, noticeId, address.selection, address.kind, address.cursor])}
      {...props}
      viewer={viewer}
      csrfToken={csrfToken}
    />
  );
}

function ViewerNoticeDetail({
  address,
  noticeId,
  content,
  viewer,
  csrfToken,
}: Props & { viewer: InboxViewer; csrfToken: string | null }) {
  const instance = useId();
  const router = useRouter();
  const client = useQueryClient();
  const shell = useInboxShell();
  const { id, now } = useInboxAmbient();
  const active = useRef(false);
  const [muteExpanded, setMuteExpanded] = useState(false);
  const continuation = useRef<HTMLAnchorElement>(null);
  const recovery = useRef<InboxAcknowledgementRecovery<InboxNoticeSeenAttempt> | null>(null);
  const [write, setWrite] = useState<'idle' | 'pending' | 'failed' | 'confirmed' | 'withdrawn'>('idle');
  const currentWrite = useRef(write);
  const updateWrite = (next: typeof write) => {
    currentWrite.current = next;
    setWrite(next);
  };
  const failure = recovery.current?.failure;
  const waiting = usePreferenceRetry(failure, recovery.current?.retryAt ?? 0);
  const queryKey = [
    ...shell.readQueryKey(['notifications', 'detail'], 'session'),
    viewer.subject,
    viewer.epoch,
    noticeId,
    instance,
  ];
  const query = useQuery({
    ...shell.personalRead,
    queryKey,
    queryFn: ({ signal }) => forInboxViewer(viewer, () => readInboxNoticeDetail({ data: noticeId, signal }), signal),
    enabled: write !== 'withdrawn' && !!noticeId && typeof window !== 'undefined' && viewer.isCurrent(),
    gcTime: 0,
    retry: false,
    refetchOnMount: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const readFailure = query.data?.signedIn && 'failure' in query.data ? query.data.failure : undefined;
  const readRetryAt = preferenceRetryDeadline(readFailure?.retryAfter, query.dataUpdatedAt);
  const readWaiting = usePreferenceRetry(readFailure, readRetryAt);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  function backToOrigin(event: MouseEvent<HTMLAnchorElement>) {
    if (!plainInboxVisit(event) || !active.current || !canReturnFromNotice(router, noticeId, address)) return;
    event.preventDefault();
    router.history.back();
  }

  const result = write === 'withdrawn' ? undefined : query.data;
  const notice =
    result?.signedIn &&
    result.state === 'ready' &&
    result.accountId === viewer.subject &&
    result.notice.id === noticeId &&
    viewer.isCurrent() &&
    !query.isError
      ? result.notice
      : undefined;
  if (!notice) {
    return (
      <section className="mx-auto w-full max-w-2xl">
        <InboxNoticeBackLink {...address} onBack={backToOrigin} />
        <h1 className="mt-6 text-3xl font-semibold">{m.inbox_notice_detail_heading()}</h1>
        <p role="status">{noticeId && query.isFetching ? m.inbox_loading() : m.inbox_notice_target_unavailable()}</p>
        {write !== 'withdrawn' &&
          noticeId &&
          !query.isFetching &&
          (query.isError || (readFailure && canRetryNotice(readFailure))) && (
            <div className="mt-3 space-y-2">
              {readWaiting ? <p role="status">{m.settings_retry_wait()}</p> : null}
              <Button
                variant="outline"
                className="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
                disabled={readWaiting}
                onClick={() => {
                  if (active.current && viewer.isCurrent() && readRetryAt <= now()) void query.refetch();
                }}
              >
                {m.inbox_retry()}
              </Button>
            </div>
          )}
      </section>
    );
  }

  async function acknowledge(event: MouseEvent<HTMLButtonElement>) {
    const ownerCurrent = () => active.current && viewer.isCurrent();
    if (
      !csrfToken ||
      !ownerCurrent() ||
      inboxViewerCsrfToken(client, viewer) !== csrfToken ||
      currentWrite.current === 'pending' ||
      currentWrite.current === 'confirmed' ||
      currentWrite.current === 'withdrawn' ||
      (!notice?.unread && !recovery.current) ||
      query.isFetching ||
      (recovery.current && (recovery.current.retryAt > now() || !canRetryNotice(recovery.current.failure)))
    )
      return;
    const attempt = recovery.current?.attempt ?? { accountId: viewer.subject, noticeId, idempotencyKey: id() };
    const button = event.currentTarget;
    const fromKeyboard = event.detail === 0 && button.ownerDocument.activeElement === button;
    updateWrite('pending');
    try {
      await markInboxViewerNoticeSeen(client, viewer, attempt, csrfToken, now, undefined, ownerCurrent);
      if (ownerCurrent() && inboxViewerCsrfToken(client, viewer) === csrfToken) {
        recovery.current = null;
        if (fromKeyboard && button.ownerDocument.activeElement === button) continuation.current?.focus();
        confirmInboxDetailRead(router, noticeId, address);
        updateWrite('confirmed');
      }
    } catch (error) {
      if (ownerCurrent() && inboxViewerCsrfToken(client, viewer) === csrfToken) {
        const failure = inboxSeenFailure(error).failure;
        if (noticeWithdrawn(failure)) {
          recovery.current = null;
          updateWrite('withdrawn');
          const withdrawn: InboxNoticeDetail = { signedIn: true, state: 'unavailable', failure };
          client.setQueryData<InboxNoticeDetail>(queryKey, withdrawn);
        } else {
          recovery.current = inboxAcknowledgementRecovery(attempt, failure, now());
          updateWrite('failed');
        }
      }
    }
  }

  const threadId = mutableConversation(notice);
  const isCurrent = (id: string, thread: string) => {
    const current = client.getQueryState<InboxNoticeDetail>(queryKey);
    return (
      active.current &&
      viewer.isCurrent() &&
      inboxViewerCsrfToken(client, viewer) === csrfToken &&
      currentWrite.current !== 'withdrawn' &&
      current?.status === 'success' &&
      current.fetchStatus === 'idle' &&
      current.data === result &&
      id === noticeId &&
      thread === threadId
    );
  };
  const open = (href: string) => {
    if (active.current && viewer.isCurrent()) void router.navigate({ href });
  };
  return (
    <InboxNoticeDetailView
      {...address}
      onBack={backToOrigin}
      onOpen={open}
      conversationMute={
        csrfToken && threadId && !query.isFetching ? (
          <ConversationMute
            owner={{ viewer, csrfToken, admission: notice, isCurrent, onOpen: open }}
            noticeId={noticeId}
            threadId={threadId}
            expanded={muteExpanded}
            onToggle={() => {
              if (isCurrent(noticeId, threadId)) setMuteExpanded(!muteExpanded);
            }}
          />
        ) : null
      }
      notice={notice}
      content={content}
      continuationRef={continuation}
      acknowledgement={
        write === 'confirmed' ? (
          <p role="status">{m.inbox_notice_marked_seen()}</p>
        ) : notice.unread || recovery.current ? (
          <NoticeAcknowledgement
            state={write === 'pending' ? 'pending' : write === 'failed' ? 'retry' : 'ready'}
            message={
              !failure
                ? undefined
                : failure.code === 'platform_closed'
                  ? m.inbox_seen_closed()
                  : failure.status === 429
                    ? m.inbox_seen_rate_limited()
                    : canRetryNotice(failure)
                      ? m.inbox_notice_seen_unknown()
                      : m.inbox_seen_unavailable()
            }
            waiting={waiting}
            disabled={!csrfToken || (failure !== undefined && !canRetryNotice(failure)) || query.isFetching}
            focusableWhilePending
            onActivate={acknowledge}
          />
        ) : null
      }
    />
  );
}
