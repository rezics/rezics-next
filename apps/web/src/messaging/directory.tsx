import { useId, useRef, useState, type ReactNode } from 'react';
import { MessageCircle, Users } from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRow, type ListRowLinkProps } from '@rezics/ui/list-row';
import { RelativeTime } from '@rezics/ui/relative-time';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Conversation } from './model';

export function messagingDirectoryCopy() {
  return {
    heading: m.messaging_directory_heading(),
    conversations: m.messaging_directory_conversations(),
    requests: m.messaging_directory_requests(),
    sentRequest: m.messaging_directory_sent_request(),
    sentInvitation: m.messaging_directory_sent_invitation(),
    invitation: m.messaging_directory_invitation(),
    messageRequest: m.messaging_directory_message_request(),
    empty: m.messaging_directory_empty(),
    loadMore: m.messaging_directory_load_more(),
    loadingMore: m.messaging_directory_loading_more(),
    unread: (count: string) => m.messaging_directory_unread({ count }),
  };
}

export type DirectoryCopy = ReturnType<typeof messagingDirectoryCopy>;

export function MessagingDirectory({
  conversations,
  selectedId,
  locale,
  copy = messagingDirectoryCopy(),
  link,
  newChat,
  loadMore,
  loadingMore,
  loadError,
}: {
  conversations: readonly Conversation[];
  selectedId?: string | undefined;
  locale: string;
  copy?: DirectoryCopy;
  link: (conversation: Conversation, props: ListRowLinkProps) => ReactNode;
  newChat: ReactNode;
  loadMore?: (() => void) | undefined;
  loadingMore?: boolean;
  loadError?: boolean;
}) {
  const headingId = useId();
  const conversationsId = useId();
  const requestsId = useId();
  const number = new Intl.NumberFormat(locale);
  const active = conversations.filter((conversation) => conversation.membership === 'active');
  const requests = conversations.filter((conversation) => conversation.membership !== 'active');

  function row(conversation: Conversation) {
    const selected = selectedId === conversation.id;
    const request = requestLabel(conversation, copy);
    const unread = conversation.unreadCount > 0 && !request ? number.format(conversation.unreadCount) : null;
    const labelSuffix = [request, unread ? copy.unread(unread) : null].filter(Boolean).join(' · ');
    const preview =
      request ??
      (conversation.canSend && conversation.canReadHistory
        ? conversation.preview === null
          ? m.messaging_chat_deleted_message()
          : conversation.preview || m.messaging_chat_empty_history()
        : m.messaging_page_conversation_closed());
    const Icon = conversation.kind === 'group' ? Users : MessageCircle;
    return (
      <ListRow
        key={conversation.id}
        className={`flex min-w-0 items-center gap-2.5 rounded-lg border-s-2 px-2 py-3 ${selected ? 'border-primary bg-muted' : 'border-transparent'}`}
      >
        {link(conversation, {
          className: 'scroll-mt-36',
          'aria-current': selected ? 'page' : undefined,
          children: (
            <>
              <bdi>{conversation.title}</bdi>
              {labelSuffix ? ` · ${labelSuffix}` : null}
              {!request ? <bdi> · {preview}</bdi> : null}
            </>
          ),
        })}
        <span
          className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"
          aria-hidden
        >
          {conversation.kind === 'direct' && conversation.title !== m.messaging_page_unavailable_account() ? (
            <bdi className="text-sm font-semibold">{Array.from(conversation.title.trim())[0]}</bdi>
          ) : (
            <Icon className="size-4" />
          )}
        </span>
        <div className="min-w-0 flex-1" aria-hidden>
          <div className={unread ? 'truncate text-sm font-semibold' : 'truncate text-sm font-medium'}>
            <bdi>{conversation.title}</bdi>
          </div>
          <p className="mt-0.5 truncate text-sm text-muted-foreground">
            <bdi>{preview}</bdi>
          </p>
        </div>
        <div className="flex max-w-[36%] shrink-0 flex-col items-end gap-1 text-end text-xs text-muted-foreground wrap-anywhere">
          {Number.isFinite(Date.parse(conversation.updatedAt)) ? (
            <RelativeTime locale={locale} value={conversation.updatedAt} />
          ) : null}
          {unread ? (
            <Badge variant="default" aria-hidden>
              {unread}
            </Badge>
          ) : null}
        </div>
      </ListRow>
    );
  }

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3">
      <header className="sticky top-0 z-10 space-y-3 border-b bg-background pb-3">
        <h1 id={headingId} tabIndex={-1} className="text-2xl font-semibold tracking-tight">
          {copy.heading}
        </h1>
        {newChat}
      </header>
      {conversations.length ? (
        <div className="space-y-5">
          {requests.length ? (
            <section aria-labelledby={requestsId}>
              <h2 id={requestsId} className="px-2 pb-1 text-sm font-medium text-muted-foreground">
                {copy.requests}
              </h2>
              <ul role="list">{requests.map(row)}</ul>
            </section>
          ) : null}
          {active.length ? (
            <section aria-labelledby={conversationsId}>
              <h2
                id={conversationsId}
                className={requests.length ? 'px-2 pb-1 text-sm font-medium text-muted-foreground' : 'sr-only'}
              >
                {copy.conversations}
              </h2>
              <ul role="list">{active.map(row)}</ul>
            </section>
          ) : null}
        </div>
      ) : (
        <EmptyState title={copy.empty} density="compact" icon={<MessageCircle />} />
      )}
      {loadError ? (
        <p role="alert" className="text-sm text-destructive">
          {m.messaging_page_unavailable()}
        </p>
      ) : null}
      {loadMore ? (
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-11 w-full whitespace-normal"
          disabled={loadingMore}
          focusableWhenDisabled
          onClick={loadMore}
        >
          {loadingMore ? copy.loadingMore : loadError ? m.messaging_page_retry() : copy.loadMore}
        </Button>
      ) : null}
    </section>
  );
}

function requestLabel(conversation: Conversation, copy: DirectoryCopy) {
  if (conversation.membership === 'active') return null;
  if (conversation.kind === 'group')
    return conversation.membership === 'invited' ? copy.invitation : copy.sentInvitation;
  return conversation.membership === 'invited' ? copy.messageRequest : copy.sentRequest;
}

export function messagingRequestCopy() {
  return {
    invitation: m.messaging_directory_invitation(),
    messageRequest: m.messaging_directory_message_request(),
    requestSent: m.messaging_request_sent(),
    invitationSent: m.messaging_request_invitation_sent(),
    accept: m.messaging_request_accept(),
    acceptInvitation: m.messaging_request_accept_invitation(),
    decline: m.messaging_request_decline(),
    withdraw: m.messaging_page_withdraw_request(),
    working: m.messaging_request_working(),
    failed: m.messaging_request_failed(),
  };
}

export type RequestCopy = ReturnType<typeof messagingRequestCopy>;

export function MessagingRequest({
  conversation,
  copy = messagingRequestCopy(),
  resolve,
}: {
  conversation: Conversation;
  copy?: RequestCopy;
  resolve: (decision: 'accept' | 'reject' | 'leave') => Promise<boolean>;
}) {
  const headingId = useId();
  const pending = useRef<'accept' | 'reject' | 'leave' | null>(null);
  const [choice, setChoice] = useState<typeof pending.current>(null);
  const [failed, setFailed] = useState(false);
  const incoming = conversation.membership === 'invited';
  const group = conversation.kind === 'group';

  async function decide(decision: 'accept' | 'reject' | 'leave') {
    if (pending.current) return;
    pending.current = decision;
    setChoice(decision);
    setFailed(false);
    try {
      setFailed(!(await resolve(decision)));
    } catch {
      setFailed(true);
    } finally {
      pending.current = null;
      setChoice(null);
    }
  }

  if (conversation.membership === 'active') return null;
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div>
        <h1 id={headingId} className="text-2xl font-semibold tracking-tight wrap-anywhere">
          <bdi>{conversation.title}</bdi>
        </h1>
        <div role="status" className="text-sm text-muted-foreground">
          {incoming ? (group ? copy.invitation : copy.messageRequest) : group ? copy.invitationSent : copy.requestSent}
        </div>
      </div>
      {conversation.requestBody ? (
        <p dir="auto" className="whitespace-pre-wrap rounded-lg bg-muted p-4 text-sm leading-relaxed wrap-anywhere">
          {conversation.requestBody}
        </p>
      ) : null}
      {incoming ? (
        <div className="flex flex-wrap gap-2 pointer-coarse:[&_button]:min-h-11">
          <Button type="button" disabled={choice !== null} onClick={() => void decide('accept')}>
            {choice === 'accept' ? copy.working : group ? copy.acceptInvitation : copy.accept}
          </Button>
          <Button type="button" variant="outline" disabled={choice !== null} onClick={() => void decide('reject')}>
            {choice === 'reject' ? copy.working : copy.decline}
          </Button>
        </div>
      ) : !group ? (
        <Button type="button" variant="outline" disabled={choice !== null} onClick={() => void decide('leave')}>
          {choice === 'leave' ? copy.working : copy.withdraw}
        </Button>
      ) : null}
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {copy.failed}
        </p>
      ) : null}
    </section>
  );
}
