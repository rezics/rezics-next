import { accountLabel } from './identity';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDown, Send } from 'lucide-react';
import { EmptyState } from '@rezics/ui/empty-state';
import { Bubble, BubbleContent } from '@rezics/ui/shadcn/bubble';
import { Button } from '@rezics/ui/shadcn/button';
import { InputGroup, InputGroupAddon, InputGroupTextarea } from '@rezics/ui/shadcn/input-group';
import { Label } from '@rezics/ui/shadcn/label';
import { Message as MessageRow, MessageContent, MessageFooter, MessageHeader } from '@rezics/ui/shadcn/message';
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
  useMessageScrollerVisibility,
} from '@rezics/ui/shadcn/message-scroller';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { HistoryFind } from './history-find';
import type { HistoryMatch } from './history-search';
import type { Member, Message, PendingMessage } from './model';
import type { MessagingReturn } from './window';
import { MessagingWindowReturn } from './window-return';

export type ChatHistoryCopy = {
  historyLabel: string;
  loadingHistory: string;
  emptyHistory: string;
  unavailableHistory: string;
  historyError: string;
  loadOlder: string;
  loadingOlder: string;
  olderError: string;
  retryHistory: string;
  jumpToLatest: string;
  self: string;
  unknownSender: string;
  deletedMessage: string;
  sending: string;
  sendFailed: string;
  retryMessage: string;
};

export function chatHistoryCopy(locale: Locale): ChatHistoryCopy {
  const options = { locale };
  return {
    historyLabel: m.messaging_chat_history_label({}, options),
    loadingHistory: m.messaging_chat_loading_history({}, options),
    emptyHistory: m.messaging_chat_empty_history({}, options),
    unavailableHistory: m.messaging_chat_unavailable_history({}, options),
    historyError: m.messaging_chat_history_error({}, options),
    loadOlder: m.messaging_chat_load_older({}, options),
    loadingOlder: m.messaging_chat_loading_older({}, options),
    olderError: m.messaging_chat_older_error({}, options),
    retryHistory: m.messaging_chat_retry_history({}, options),
    jumpToLatest: m.messaging_chat_jump_to_latest({}, options),
    self: m.messaging_chat_self({}, options),
    unknownSender: m.messaging_chat_unknown_sender({}, options),
    deletedMessage: m.messaging_chat_deleted_message({}, options),
    sending: m.messaging_chat_sending({}, options),
    sendFailed: m.messaging_chat_send_failed({}, options),
    retryMessage: m.messaging_chat_retry_message({}, options),
  };
}

export type ChatHistoryProps = {
  conversationId: string;
  locale: Locale;
  title?: string;
  messages: readonly Message[];
  pending: readonly PendingMessage[];
  viewerAccountId: string;
  members?: readonly Member[] | undefined;
  state: 'loading' | 'ready' | 'error' | 'unavailable';
  hasOlder?: boolean | undefined;
  returns?: MessagingReturn | undefined;
  loadingOlder?: boolean | undefined;
  olderError?: boolean | undefined;
  onLoadOlder?: (() => void) | undefined;
  onRetryHistory?: (() => void) | undefined;
  onRetryMessage?: ((clientMessageId: string) => void) | undefined;
  onReadThrough?: ((messageId: string) => void) | undefined;
  copy?: ChatHistoryCopy;
};

export function ChatHistory(props: ChatHistoryProps) {
  const copy = props.copy ?? chatHistoryCopy(props.locale);
  const history = useRef<HTMLDivElement>(null);
  const returning = useRef<Element | null>(null);
  useLayoutEffect(() => {
    const source = returning.current;
    if (!source || source.isConnected) return;
    returning.current = null;
    if (source.ownerDocument.activeElement === source.ownerDocument.body) {
      history.current
        ?.querySelector<HTMLElement>('button:not(:disabled), input[type="search"]')
        ?.focus({ preventScroll: true });
    }
  }, [props.returns]);
  return (
    <div ref={history} className="flex min-h-48 min-w-0 flex-1 flex-col">
      {props.state === 'ready' && props.title ? (
        <h2 className="px-4 py-3 text-lg font-semibold wrap-anywhere">{props.title}</h2>
      ) : null}
      {props.returns && (
        <div
          className="flex shrink-0 flex-wrap justify-center gap-1"
          onClickCapture={({ currentTarget }) => {
            const active = currentTarget.ownerDocument.activeElement;
            returning.current = currentTarget.contains(active) ? active : null;
          }}
        >
          <MessagingWindowReturn actions={props.returns} disabled={props.loadingOlder} />
        </div>
      )}
      <ChatTimeline key={JSON.stringify([props.viewerAccountId, props.conversationId])} {...props} copy={copy} />
    </div>
  );
}

type TimelineProps = ChatHistoryProps & { copy: ChatHistoryCopy };

function ChatTimeline(props: TimelineProps) {
  const { copy, hasOlder, messages, onRetryHistory, pending, state } = props;
  if (state === 'loading') {
    return <EmptyState title={copy.loadingHistory} density="compact" role="status" busy />;
  }
  if (state === 'unavailable') {
    return <EmptyState title={copy.unavailableHistory} density="compact" role="status" />;
  }
  if (state === 'error') {
    return (
      <EmptyState
        title={copy.historyError}
        density="compact"
        role="alert"
        actions={
          onRetryHistory ? (
            <Button className="ui-control" type="button" variant="outline" onClick={onRetryHistory}>
              {copy.retryHistory}
            </Button>
          ) : null
        }
      />
    );
  }
  if (messages.length === 0 && pending.length === 0 && !hasOlder && !props.returns) {
    return <EmptyState title={copy.emptyHistory} density="compact" />;
  }
  return <LoadedHistory {...props} />;
}

function LoadedHistory({
  copy,
  hasOlder,
  loadingOlder,
  locale,
  members,
  messages,
  olderError,
  onLoadOlder,
  onReadThrough,
  onRetryMessage,
  pending,
  returns,
  viewerAccountId,
}: TimelineProps) {
  const names = useMemo(() => new Map(members?.map((member) => [member.accountId, accountLabel(member)])), [members]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale]);
  const timeFormat = useMemo(() => new Intl.DateTimeFormat(locale, { timeStyle: 'short' }), [locale]);
  const [selected, select] = useState<HistoryMatch | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const olderAction = useRef<HTMLButtonElement>(null);
  const highlight = useRef<HTMLElement>(null);
  const latest = useRef<HTMLDivElement>(null);
  const away = !!returns;
  const wasAway = useRef(away);
  const last = messages.findLast((message) => !!message.body);

  // Move only this history viewport. Typing, prepending and live updates never request a jump.
  function reveal(element: HTMLElement | null, align: 'center' | 'end') {
    const container = viewport.current;
    if (!container || !element || !container.contains(element)) return;
    // Include the trailing padding so the scroll button clears the last bubble.
    if (align === 'end' && last === messages.at(-1) && !pending.length) {
      container.scrollTop = container.scrollHeight;
      return;
    }
    const bounds = container.getBoundingClientRect();
    const finder = tools.current?.querySelector('[role="search"]')?.getBoundingClientRect();
    const top = Math.max(bounds.top, finder?.bottom ?? bounds.top);
    const target = element.getBoundingClientRect();
    container.scrollTop +=
      align === 'end' ? target.bottom - bounds.bottom : target.top - top + (target.height - (bounds.bottom - top)) / 2;
  }

  useLayoutEffect(() => {
    if (hasOlder) return;
    const source = olderAction.current;
    olderAction.current = null;
    if (source && !source.isConnected && source.ownerDocument.activeElement === source.ownerDocument.body) {
      (tools.current?.querySelector('input') ?? tools.current?.querySelector('button'))?.focus({ preventScroll: true });
    }
  }, [hasOlder]);

  useLayoutEffect(() => {
    if (selected) reveal(highlight.current, 'center');
  }, [selected]);

  useLayoutEffect(() => {
    // A return replaces the whole window, even if the reader was scrolled far from the end.
    const container = viewport.current;
    if (wasAway.current && !away && container) container.scrollTop = container.scrollHeight;
    wasAway.current = away;
  }, [away]);

  return (
    <>
      <div
        ref={tools}
        className="relative flex min-w-0 shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-2 pt-2 empty:hidden"
      >
        {hasOlder && onLoadOlder ? (
          <>
            {olderError ? (
              <span className="text-sm text-destructive" role="alert">
                {copy.olderError}
              </span>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              aria-disabled={loadingOlder}
              onClick={(event) => {
                if (loadingOlder) return;
                const button = event.currentTarget;
                olderAction.current = button.ownerDocument.activeElement === button ? button : null;
                onLoadOlder();
              }}
            >
              {loadingOlder ? copy.loadingOlder : copy.loadOlder}
            </Button>
          </>
        ) : null}
        <HistoryFind
          viewport={viewport}
          locale={locale}
          members={members}
          viewerAccountId={viewerAccountId}
          self={copy.self}
          messages={messages}
          olderLabel={hasOlder && onLoadOlder ? copy.loadOlder : undefined}
          returns={returns}
          selected={selected}
          select={select}
          revealLatest={last ? () => reveal(latest.current, 'end') : undefined}
        />
      </div>
      <MessageScrollerProvider autoScroll scrollPreviousItemPeek={0}>
        <MessageScroller className="min-h-36 flex-1">
          <MessageScrollerViewport
            ref={viewport}
            aria-label={copy.historyLabel}
            className="px-1 pb-3 sm:px-3"
            preserveScrollOnPrepend
          >
            <MessageScrollerContent className="justify-end gap-3 pt-[calc(1rem+var(--finder-height,0px))] pb-4">
              {messages.map((message, index) => {
                const mine = message.senderAccountId === viewerAccountId;
                const name = mine ? copy.self : names.get(message.senderAccountId ?? '') || copy.unknownSender;
                const messageDate = message.createdAt ? new Date(message.createdAt) : null;
                const previous = messages[index - 1];
                const validDate = messageDate && Number.isFinite(messageDate.getTime());
                const startsDay =
                  validDate &&
                  (!previous?.createdAt || new Date(previous.createdAt).toDateString() !== messageDate.toDateString());
                const repeatedSender =
                  !!message.senderAccountId &&
                  previous?.senderAccountId === message.senderAccountId &&
                  previous.body !== null &&
                  message.body !== null &&
                  validDate &&
                  !startsDay &&
                  (mine || !!names.get(message.senderAccountId));
                return (
                  <MessageScrollerItem key={message.id} messageId={message.id}>
                    {messageDate && startsDay ? (
                      <div className="mb-3 flex items-center gap-3 text-xs text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">
                        <time dateTime={message.createdAt ?? undefined} suppressHydrationWarning>
                          {dateFormat.format(messageDate)}
                        </time>
                      </div>
                    ) : null}
                    <MessageRow align={mine ? 'end' : 'start'}>
                      <MessageContent className="gap-1">
                        {message.senderAccountId || message.body !== null || messageDate ? (
                          <MessageHeader className="flex w-fit flex-wrap items-baseline gap-x-2 gap-y-1">
                            <bdi className={repeatedSender ? 'sr-only' : 'min-w-0 wrap-anywhere'}>{name}</bdi>
                            {messageDate ? (
                              <time
                                dateTime={message.createdAt ?? undefined}
                                className="font-normal"
                                suppressHydrationWarning
                              >
                                {validDate ? timeFormat.format(messageDate) : message.createdAt}
                              </time>
                            ) : null}
                          </MessageHeader>
                        ) : null}
                        <Bubble variant={mine ? 'tinted' : 'muted'} className="max-w-[92%] sm:max-w-[86%]">
                          <BubbleContent
                            ref={message === last ? latest : undefined}
                            dir="auto"
                            className="text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap"
                          >
                            {selected?.id === message.id && message.body ? (
                              <>
                                {message.body.slice(0, selected.start)}
                                <mark ref={highlight} className="bg-primary text-primary-foreground">
                                  {message.body.slice(selected.start, selected.end)}
                                </mark>
                                {message.body.slice(selected.end)}
                              </>
                            ) : (
                              (message.body ?? copy.deletedMessage)
                            )}
                          </BubbleContent>
                        </Bubble>
                      </MessageContent>
                    </MessageRow>
                  </MessageScrollerItem>
                );
              })}
              {pending.map((message) => (
                <MessageScrollerItem key={`pending:${message.clientMessageId}`}>
                  <MessageRow align="end">
                    <MessageContent className="gap-1">
                      <MessageHeader>{copy.self}</MessageHeader>
                      <Bubble
                        variant={message.status === 'failed' ? 'destructive' : 'tinted'}
                        className="max-w-[92%] sm:max-w-[86%]"
                      >
                        <BubbleContent
                          dir="auto"
                          className="text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap"
                        >
                          {message.body}
                        </BubbleContent>
                      </Bubble>
                      <MessageFooter className="flex-wrap gap-x-2 gap-y-0.5">
                        <span role="status">{message.status === 'failed' ? copy.sendFailed : copy.sending}</span>
                        {message.status === 'failed' && onRetryMessage ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="ui-control-sm"
                            onClick={() => onRetryMessage(message.clientMessageId)}
                          >
                            {copy.retryMessage}
                          </Button>
                        ) : null}
                      </MessageFooter>
                    </MessageContent>
                  </MessageRow>
                </MessageScrollerItem>
              ))}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          {!returns && (
            <MessageScrollerButton size="icon" className="ui-touch-target">
              <ArrowDown aria-hidden="true" />
              <span className="sr-only">{copy.jumpToLatest}</span>
            </MessageScrollerButton>
          )}
          {onReadThrough ? <ObserveNewestMessage newest={messages.at(-1)?.id} readThrough={onReadThrough} /> : null}
        </MessageScroller>
      </MessageScrollerProvider>
    </>
  );
}

function ObserveNewestMessage({
  newest,
  readThrough,
}: {
  newest: string | undefined;
  readThrough: (messageId: string) => void;
}) {
  const { visibleMessageIds } = useMessageScrollerVisibility();
  const reported = useRef<string>(undefined);
  const newestVisible = newest !== undefined && visibleMessageIds.includes(newest);
  useEffect(() => {
    if (!newestVisible || newest === undefined) return;
    const messageId = newest;
    function report() {
      if (document.visibilityState !== 'visible' || reported.current === messageId) return;
      reported.current = messageId;
      readThrough(messageId);
    }
    report();
    document.addEventListener('visibilitychange', report);
    return () => document.removeEventListener('visibilitychange', report);
  }, [newest, newestVisible, readThrough]);
  return null;
}

export type MessagingComposerCopy = {
  composeLabel: string;
  composePlaceholder: string;
  send: string;
};

export function messagingComposerCopy(): MessagingComposerCopy {
  return {
    composeLabel: m.messaging_chat_compose_label(),
    composePlaceholder: m.messaging_chat_compose_placeholder(),
    send: m.messaging_chat_send(),
  };
}

export function MessagingComposer({
  body,
  copy = messagingComposerCopy(),
  disabled,
  maxLength,
  onBodyChange,
  onSend,
}: {
  body: string;
  copy?: MessagingComposerCopy;
  disabled?: boolean | undefined;
  maxLength: number;
  onBodyChange: (body: string) => void;
  onSend: (body: string) => void;
}) {
  const text = body.trim();
  const canSend = !disabled && text.length > 0 && text.length <= maxLength;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSend) return;
    event.currentTarget.querySelector('textarea')?.focus();
    onSend(text);
  }
  return (
    <form
      aria-label={copy.composeLabel}
      className="shrink-0 border-t pt-3 pb-1"
      onKeyDown={(event) => {
        if (
          event.key !== 'Enter' ||
          (!event.metaKey && !event.ctrlKey) ||
          event.nativeEvent.isComposing ||
          event.nativeEvent.keyCode === 229
        )
          return;
        event.preventDefault();
        if (!event.repeat && canSend) event.currentTarget.requestSubmit();
      }}
      onSubmit={submit}
    >
      <MessageBodyField
        label={copy.composeLabel}
        maxLength={maxLength}
        value={body}
        onChange={onBodyChange}
        placeholder={copy.composePlaceholder}
        disabled={disabled}
      >
        <InputGroupAddon align="inline-end" className="self-end pe-1 ps-0 pb-1">
          <Button type="submit" className="ui-control" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={!canSend}>
            <Send data-icon="inline-start" aria-hidden="true" className="rtl:-scale-x-100" />
            <span className="max-sm:sr-only">{copy.send}</span>
          </Button>
        </InputGroupAddon>
      </MessageBodyField>
    </form>
  );
}

export function MessageBodyField({
  children,
  descriptionId,
  disabled,
  label,
  maxLength,
  onChange,
  placeholder,
  readOnly,
  showLabel,
  value,
}: {
  children?: ReactNode;
  descriptionId?: string | undefined;
  disabled?: boolean | undefined;
  label: string;
  maxLength: number;
  onChange: (body: string) => void;
  placeholder?: string | undefined;
  readOnly?: boolean | undefined;
  showLabel?: boolean;
  value: string;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id} className={showLabel ? undefined : 'sr-only'}>
        {label}
      </Label>
      <InputGroup className="items-end">
        <InputGroupTextarea
          id={id}
          dir="auto"
          aria-describedby={
            [descriptionId, value.length >= maxLength * 0.9 ? `${id}-length` : null].filter(Boolean).join(' ') ||
            undefined
          }
          maxLength={maxLength}
          value={value}
          onChange={(event) => onChange(event.currentTarget.value)}
          placeholder={placeholder}
          disabled={disabled}
          readOnly={readOnly}
          rows={1}
          className="max-h-36 min-h-13 min-w-0 self-center px-3 py-3.5 text-base"
        />
        {children}
      </InputGroup>
      {value.length >= maxLength * 0.9 ? (
        <output
          id={`${id}-length`}
          htmlFor={id}
          aria-live="off"
          className="text-end text-xs text-muted-foreground tabular-nums"
        >
          {value.length} / {maxLength}
        </output>
      ) : null}
    </div>
  );
}
