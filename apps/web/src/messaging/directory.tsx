import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Clock3, MessageCircle, PencilLine, Search, Users, X } from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { ListRow, type ListRowLinkProps } from '@rezics/ui/list-row';
import { ActivityTime } from '@rezics/ui/relative-time';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@rezics/ui/shadcn/input-group';
import { m } from '../paraglide/messages.js';
import { ConversationName, conversationLabel } from './identity';
import type { ReplyStatus } from './composition';
import type { Conversation } from './model';
import type { MessagingReturn } from './window';
import { useDirectoryMore, type DirectoryAdvance } from './directory-more';
import { MessagingWindowReturn } from './window-return';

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

type DirectoryFilter = 'all' | 'unread' | 'incoming' | 'unfinished';

function searchTitle(value: string, locale: string) {
  return value.normalize('NFKC').toLocaleLowerCase(locale).trim().replace(/\s+/gu, ' ');
}

export function MessagingDirectory({
  conversations,
  replyStatus,
  selectedId,
  locale,
  copy = messagingDirectoryCopy(),
  link,
  newChat,
  loadMore,
  advance,
  returns,
  loadingMore,
  loadError,
}: {
  conversations: readonly Conversation[];
  replyStatus: (conversation: Conversation) => ReplyStatus | undefined;
  selectedId?: string | undefined;
  locale: string;
  copy?: DirectoryCopy;
  link: (conversation: Conversation, props: ListRowLinkProps) => ReactNode;
  newChat: ReactNode;
  loadMore?: (() => void) | undefined;
  advance?: DirectoryAdvance | undefined;
  returns?: MessagingReturn | undefined;
  loadingMore?: boolean;
  loadError?: boolean;
}) {
  const headingId = useId();
  const conversationsId = useId();
  const requestsId = useId();
  const closedId = useId();
  const scopeId = useId();
  const search = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const focusedRow = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const number = new Intl.NumberFormat(locale);
  const term = searchTitle(query, locale);
  const filtering = !!term || filter !== 'all';
  const choices: [DirectoryFilter, string][] = [
    ['all', m.rw_messages_all()],
    ['unread', m.rw_messages_unread()],
    ['incoming', m.rwmessagefind_incoming()],
  ];
  if (filter === 'unfinished' || conversations.some(replyStatus)) {
    choices.push(['unfinished', m.rwmessagefind_unfinished()]);
  }
  const matches = conversations.filter((conversation) => {
    if (filter === 'unfinished' && !replyStatus(conversation)) return false;
    if (filter === 'incoming' && conversation.membership !== 'invited') return false;
    if (filter === 'unread' && (conversation.membership !== 'active' || conversation.unreadCount <= 0)) return false;
    return (
      !term ||
      searchTitle(conversation.title, locale).includes(term) ||
      (!!conversation.peerHandle && searchTitle('@' + conversation.peerHandle, locale).includes(term))
    );
  });
  const more = useDirectoryMore(
    advance,
    loadMore,
    JSON.stringify([query, filter, selectedId, locale]),
    matches.map((item) => item.id),
    !filtering && !selectedId,
  );
  const active = matches.filter((conversation) => conversation.membership === 'active' && conversation.canSend);
  const closed = matches.filter((conversation) => conversation.membership === 'active' && !conversation.canSend);
  const requests = matches.filter((conversation) => conversation.membership !== 'active');

  // A read update may arrive just after keyboard focus returned from the reader.
  useLayoutEffect(() => {
    const row = focusedRow.current;
    if (!row || row.isConnected) return;
    focusedRow.current = null;
    if (row.ownerDocument.activeElement === row.ownerDocument.body) {
      const filterButton = results.current?.querySelector<HTMLButtonElement>('[data-message-filter]');
      (filterButton ?? heading.current)?.focus();
    }
  });

  function refine(value: string, scope: DirectoryFilter) {
    setQuery(value);
    setFilter(scope);
    const viewport = heading.current?.closest('[data-message-directory]');
    if (viewport && results.current) {
      const offset = results.current.getBoundingClientRect().top - viewport.getBoundingClientRect().top;
      if (offset < 0) viewport.scrollTop += offset;
    }
  }

  function row(conversation: Conversation) {
    const selected = selectedId === conversation.id;
    const request = requestLabel(conversation, copy);
    const unread = conversation.unreadCount > 0 && !request ? number.format(conversation.unreadCount) : null;
    const status = replyStatus(conversation);
    // Leaving the reader aborts in-flight commands. Their outcome remains uncertain.
    const sending = selected && status?.delivery === 'sending';
    const delivery = status?.delivery ? (sending ? m.messaging_chat_sending() : m.messaging_chat_send_failed()) : null;
    const StatusIcon = !delivery ? PencilLine : sending ? Clock3 : CircleAlert;
    const unfinished = [delivery, status?.draft ? m.rwmessagefind_draft() : null].filter(Boolean).join(' · ');
    const labelSuffix = [request, unread ? copy.unread(unread) : null].filter(Boolean).join(' · ');
    const preview =
      request ??
      (conversation.canSend && conversation.canReadHistory
        ? conversation.preview === null
          ? m.messaging_chat_deleted_message()
          : conversation.preview
        : conversation.canReadHistory
          ? m.messaging_directory_read_only()
          : null);
    const description = request
      ? null
      : conversation.canSend
        ? preview
        : conversation.canReadHistory
          ? m.messaging_page_read_only()
          : m.messaging_page_conversation_closed();
    const Icon = conversation.kind === 'group' ? Users : MessageCircle;
    return (
      <ListRow
        key={conversation.id}
        onFocusCapture={(event) => {
          focusedRow.current = event.currentTarget;
        }}
        onBlurCapture={() => {
          focusedRow.current = null;
        }}
        className={`flex min-w-0 items-center gap-2.5 rounded-lg border-s-2 px-2 py-2.5 ${selected ? 'border-primary bg-muted' : 'border-transparent'}`}
      >
        {link(conversation, {
          className: 'scroll-mt-36',
          'aria-current': selected ? 'page' : undefined,
          children: (
            <>
              <bdi>{conversationLabel(conversation)}</bdi>
              {conversation.kind === 'group' && !request ? ` · ${m.messaging_start_group_label()}` : null}
              {labelSuffix ? ` · ${labelSuffix}` : null}
              {description ? <bdi> · {description}</bdi> : null}
              {unfinished ? ` · ${unfinished}` : null}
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
          <div className={`text-sm leading-5 wrap-anywhere ${unread ? 'font-semibold' : 'font-medium'}`}>
            <ConversationName conversation={conversation} />
          </div>
          {preview ? (
            <p className={`mt-0.5 text-sm text-muted-foreground ${request ? 'wrap-anywhere' : 'truncate'}`}>
              <bdi>{preview}</bdi>
            </p>
          ) : null}
          {unfinished ? (
            <p className="mt-1 flex items-center gap-1 text-xs font-medium text-foreground wrap-anywhere">
              <StatusIcon className="size-3.5 shrink-0" />
              {unfinished}
            </p>
          ) : null}
        </div>
        <div className="flex max-w-[36%] shrink-0 flex-col items-end gap-1 text-end text-xs text-muted-foreground wrap-anywhere">
          {Number.isFinite(Date.parse(conversation.updatedAt)) ? (
            <ActivityTime locale={locale} value={conversation.updatedAt} />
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
      <header className="space-y-3">
        <h1 ref={heading} id={headingId} tabIndex={-1} className="text-2xl font-semibold tracking-tight">
          {copy.heading}
        </h1>
        {newChat}
        {returns && (
          <div className="flex flex-wrap gap-1">
            <MessagingWindowReturn actions={returns} disabled={loadingMore} />
          </div>
        )}
      </header>
      {conversations.length || loadMore || returns || filtering || query ? (
        <div ref={results} className="space-y-3">
          <div className="sticky top-0 z-10 space-y-1.5 border-b bg-background py-1.5">
            <InputGroup>
              <InputGroupAddon>
                <Search aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                ref={search}
                type="search"
                className="min-w-0 [&::-webkit-search-cancel-button]:hidden"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-label={m.rwmessagefind_search()}
                aria-describedby={scopeId}
                placeholder={m.rwmessagefind_search()}
                value={query}
                onChange={(event) => refine(event.currentTarget.value, filter)}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape' || event.nativeEvent.isComposing || !query) return;
                  event.preventDefault();
                  refine('', filter);
                }}
              />
              {query ? (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-sm"
                    className="ui-touch-target"
                    aria-label={m.rwmessagefind_clear()}
                    onClick={() => {
                      refine('', filter);
                      search.current?.focus();
                    }}
                  >
                    <X aria-hidden />
                  </InputGroupButton>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
            <div role="group" aria-label={copy.conversations} className="flex flex-wrap gap-1">
              {choices.map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  size="sm"
                  variant={filter === key ? 'secondary' : 'ghost'}
                  data-message-filter={filtering && filter === key ? '' : undefined}
                  aria-pressed={filter === key}
                  className="ui-control-sm px-2"
                  onClick={() => refine(query, key)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <p
            id={scopeId}
            className={
              filtering && filter !== 'unfinished' && (loadMore || returns || !matches.length)
                ? 'px-2 text-xs text-muted-foreground'
                : 'sr-only'
            }
          >
            {m.rwmessagefind_scope()}
          </p>
          {filter === 'unfinished' && matches.length ? (
            <p className="px-2 text-xs text-muted-foreground">{m.rwmessagefind_unfinished_hint()}</p>
          ) : null}
          {!matches.length ? (
            <div className="space-y-2 px-2 py-3">
              <p role="status" className="text-sm text-muted-foreground">
                {filter === 'unfinished' && !term ? m.rwmessagefind_unfinished_empty() : m.rwmessagefind_empty()}
              </p>
              {filtering ? (
                <Button
                  type="button"
                  variant="outline"
                  className="ui-control"
                  onClick={() => {
                    refine('', 'all');
                    search.current?.focus();
                  }}
                >
                  {m.refinement_clear()}
                </Button>
              ) : null}
            </div>
          ) : null}
          {requests.length ? (
            <section aria-labelledby={requestsId}>
              <h2
                id={requestsId}
                className={filter === 'incoming' ? 'sr-only' : 'px-2 pb-1 text-sm font-medium text-muted-foreground'}
              >
                {copy.requests}
              </h2>
              <ul role="list">{requests.map(row)}</ul>
            </section>
          ) : null}
          {active.length ? (
            <section aria-labelledby={conversationsId}>
              <h2
                id={conversationsId}
                className={
                  requests.length || closed.length ? 'px-2 pb-1 text-sm font-medium text-muted-foreground' : 'sr-only'
                }
              >
                {copy.conversations}
              </h2>
              <ul role="list">{active.map(row)}</ul>
            </section>
          ) : null}
          {closed.length ? (
            <section aria-labelledby={closedId} className="border-t pt-3">
              <h2 id={closedId} className="px-2 pb-1 text-sm font-medium text-muted-foreground">
                {m.messaging_directory_closed()}
              </h2>
              <ul role="list">{closed.map(row)}</ul>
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
          className="ui-control w-full"
          disabled={loadingMore}
          focusableWhenDisabled
          onClick={more}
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
    uncertain: m.rwinviteresult_uncertain(),
    check: m.rwinviteresult_check(),
    checkFailed: m.rwinviteresult_check_failed(),
    checking: m.rwinviteresult_checking(),
    groupHint: m.rwinviteresult_group_hint(),
    directHint: m.rwinviteresult_direct_hint(),
  };
}

export type RequestCopy = ReturnType<typeof messagingRequestCopy>;
type Decision = 'accept' | 'reject' | 'leave';
const requestControl = 'ui-control';

export function MessagingRequest({
  conversation,
  copy = messagingRequestCopy(),
  resolve,
  checkStatus,
}: {
  conversation: Conversation;
  copy?: RequestCopy;
  resolve: (decision: Decision) => Promise<boolean>;
  checkStatus: () => Promise<boolean>;
}) {
  const headingId = useId();
  const controls = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const [choice, setChoice] = useState<Decision | 'check' | null>(null);
  const [step, setStep] = useState<'ready' | 'uncertain' | 'confirmed'>('ready');
  const [checkFailed, setCheckFailed] = useState(false);
  const incoming = conversation.membership === 'invited';
  const group = conversation.kind === 'group';
  const restore = useRef<HTMLButtonElement | null>(null);

  useLayoutEffect(() => {
    if (choice) return;
    const source = restore.current;
    restore.current = null;
    if (source && !source.isConnected && source.ownerDocument.activeElement === source.ownerDocument.body) {
      controls.current?.querySelector('button')?.focus();
    }
  }, [step, choice]);

  async function decide(decision: Decision | 'check', source: HTMLButtonElement) {
    if (pending.current || (decision !== 'check' && step !== 'ready')) return;
    pending.current = true;
    restore.current = source.ownerDocument.activeElement === source ? source : null;
    setChoice(decision);
    setCheckFailed(false);
    try {
      if (decision === 'check') {
        // Only a fresh observation of this same pending membership can offer another decision.
        const stillPending = await checkStatus();
        if (!stillPending) setCheckFailed(true);
        else if (step === 'uncertain') setStep('ready');
      } else {
        setStep((await resolve(decision)) ? 'confirmed' : 'uncertain');
      }
    } catch {
      if (decision === 'check') setCheckFailed(true);
      else setStep('uncertain');
    } finally {
      pending.current = false;
      setChoice(null);
    }
  }

  if (conversation.membership === 'active') return null;
  return (
    <section aria-labelledby={headingId} className="mx-auto w-full min-w-0 max-w-2xl space-y-5 py-3 wrap-anywhere">
      <header className="space-y-1 border-b pb-4">
        {step === 'ready' ? (
          <p className="text-sm font-medium text-muted-foreground">
            {incoming
              ? group
                ? copy.invitation
                : copy.messageRequest
              : group
                ? copy.invitationSent
                : copy.requestSent}
          </p>
        ) : null}
        <h1 id={headingId} className="text-2xl font-semibold tracking-tight wrap-anywhere">
          <ConversationName conversation={conversation} />
        </h1>
      </header>
      {step === 'ready' && !group && conversation.requestBody ? (
        <blockquote dir="auto" className="border-s-2 ps-4 leading-7 whitespace-pre-wrap wrap-anywhere">
          {conversation.requestBody}
        </blockquote>
      ) : null}
      <div ref={controls} aria-busy={!!choice} className="sticky bottom-0 space-y-3 bg-background py-3">
        {step !== 'ready' ? (
          <>
            {checkFailed || step === 'uncertain' ? (
              <p role="alert" className="text-sm leading-6">
                {checkFailed ? copy.checkFailed : copy.uncertain}
              </p>
            ) : null}
            <Button
              key="check"
              type="button"
              className={requestControl}
              variant="outline"
              disabled={!!choice}
              focusableWhenDisabled
              onClick={(event) => void decide('check', event.currentTarget)}
            >
              {choice === 'check' ? copy.checking : copy.check}
            </Button>
          </>
        ) : incoming ? (
          <>
            <p className="text-sm leading-6 text-muted-foreground">{group ? copy.groupHint : copy.directHint}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className={requestControl}
                disabled={!!choice}
                focusableWhenDisabled
                onClick={(event) => void decide('accept', event.currentTarget)}
              >
                {choice === 'accept' ? copy.working : group ? copy.acceptInvitation : copy.accept}
              </Button>
              <Button
                type="button"
                variant="outline"
                className={requestControl}
                disabled={!!choice}
                focusableWhenDisabled
                onClick={(event) => void decide('reject', event.currentTarget)}
              >
                {choice === 'reject' ? copy.working : copy.decline}
              </Button>
            </div>
          </>
        ) : !group ? (
          <Button
            type="button"
            variant="outline"
            className={requestControl}
            disabled={!!choice}
            focusableWhenDisabled
            onClick={(event) => void decide('leave', event.currentTarget)}
          >
            {choice === 'leave' ? copy.working : copy.withdraw}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
