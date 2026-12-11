import { useEffect, useId, useMemo, useRef, type FormEvent, type ReactNode } from 'react';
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
import type { Member, Message, PendingMessage } from './model';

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
  return (
    <div className="flex min-h-48 min-w-0 flex-1 flex-col">
      {props.state === 'ready' && props.title ? (
        <h2 className="px-4 py-3 text-lg font-semibold wrap-anywhere">{props.title}</h2>
      ) : null}
      <ChatTimeline key={JSON.stringify([props.viewerAccountId, props.conversationId])} {...props} copy={copy} />
    </div>
  );
}

function ChatTimeline({
  copy,
  hasOlder,
  loadingOlder,
  locale,
  members,
  messages,
  olderError,
  onLoadOlder,
  onReadThrough,
  onRetryHistory,
  onRetryMessage,
  pending,
  state,
  viewerAccountId,
}: ChatHistoryProps & { copy: ChatHistoryCopy }) {
  const names = useMemo(() => new Map(members?.map((member) => [member.accountId, member.name])), [members]);
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }), [locale]);
  const timeFormat = useMemo(() => new Intl.DateTimeFormat(locale, { timeStyle: 'short' }), [locale]);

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
            <Button type="button" variant="outline" onClick={onRetryHistory}>
              {copy.retryHistory}
            </Button>
          ) : null
        }
      />
    );
  }
  if (messages.length === 0 && pending.length === 0 && !hasOlder) {
    return <EmptyState title={copy.emptyHistory} density="compact" />;
  }

  return (
    <>
      {hasOlder && onLoadOlder ? (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 pt-2">
          {olderError ? (
            <span className="text-sm text-destructive" role="alert">
              {copy.olderError}
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="pointer-coarse:min-h-11"
            aria-disabled={loadingOlder}
            onClick={() => {
              if (!loadingOlder) onLoadOlder();
            }}
          >
            {loadingOlder ? copy.loadingOlder : copy.loadOlder}
          </Button>
        </div>
      ) : null}
      <MessageScrollerProvider autoScroll scrollPreviousItemPeek={0}>
        <MessageScroller className="min-h-36 flex-1">
          <MessageScrollerViewport aria-label={copy.historyLabel} className="px-1 pb-3 sm:px-3" preserveScrollOnPrepend>
            <MessageScrollerContent className="justify-end gap-3 py-4">
              {messages.map((message, index) => {
                const mine = message.senderAccountId === viewerAccountId;
                const name = mine ? copy.self : names.get(message.senderAccountId ?? '') || copy.unknownSender;
                const messageDate = message.createdAt ? new Date(message.createdAt) : null;
                const previous = messages[index - 1]?.createdAt;
                const validDate = messageDate && Number.isFinite(messageDate.getTime());
                const startsDay =
                  validDate && (!previous || new Date(previous).toDateString() !== messageDate.toDateString());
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
                        <MessageHeader className="flex w-fit flex-wrap items-baseline gap-x-2 gap-y-1">
                          <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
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
                        <Bubble variant={mine ? 'tinted' : 'muted'} className="max-w-[92%] sm:max-w-[86%]">
                          <BubbleContent
                            dir="auto"
                            className="text-[0.9375rem] leading-relaxed wrap-anywhere whitespace-pre-wrap"
                          >
                            {message.body ?? copy.deletedMessage}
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
                            className="pointer-coarse:min-h-11"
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
          <MessageScrollerButton size="icon" className="pointer-coarse:size-11">
            <ArrowDown aria-hidden="true" />
            <span className="sr-only">{copy.jumpToLatest}</span>
          </MessageScrollerButton>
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
          <Button type="submit" className="min-h-11" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={!canSend}>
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
