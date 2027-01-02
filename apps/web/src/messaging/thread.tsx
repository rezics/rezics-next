import { useEffect, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@rezics/ui/shadcn/alert-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import type { Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { useTransientActivity } from '../presence';
import { AccountPresence, WritingPresence } from '../presence/indicators';
import type { MessagingCompositions } from './composition';
import { PlayTogether } from './play-together';
import { ChatHistory, MessagingComposer } from './conversation';
import { ConversationName } from './identity';
import { MessagingRequest } from './directory';
import { MessagingGroup } from './groups';
import { MessagingStatus } from './status';
import { useMessagingCommands, useMessagingOutbox } from './commands';
import { distinctById, useMessagingWindow } from './window';
import { messagingBodyLimit, type Conversation, type MessagingCommand, type MessagingPort } from './model';

export async function findRecipient(port: MessagingPort, handle: string, signal: AbortSignal, closed: () => void) {
  const outcome = await port.recipient({ handle }, signal);
  if (signal.aborted) return null;
  if (outcome.kind === 'closed') closed();
  if (outcome.kind === 'unavailable') throw new Error('Could not look up this account');
  return outcome.kind === 'ready' ? outcome.data : null;
}

export function ConversationPanel(props: {
  scope: readonly unknown[];
  compositions: MessagingCompositions;
  conversation: Conversation;
  locale: Locale;
  port: MessagingPort;
  viewerAccountId: string;
  refresh: (readOnly?: boolean) => void;
  closed: () => void;
  retireMembership: (id: string) => void;
  change: (command: MessagingCommand, destination?: 'open' | 'back' | 'stay') => Promise<boolean>;
  checkRequest: () => Promise<boolean>;
}) {
  const { conversation, change } = props;
  if (conversation.membership === 'active') {
    if (conversation.canReadHistory) return <ActiveConversation {...props} />;
    return (
      <section className="min-w-0 space-y-4">
        <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight wrap-anywhere">
            <ConversationName conversation={conversation} />
          </h1>
          <DirectDeparture conversation={conversation} change={change} />
        </header>
        <p role="status" className="border-t py-3 text-sm text-muted-foreground">
          {m.messaging_page_conversation_closed()}
        </p>
      </section>
    );
  }
  return (
    <MessagingRequest
      conversation={conversation}
      checkStatus={props.checkRequest}
      resolve={(kind) =>
        change(
          { kind, conversationId: conversation.id, membershipId: conversation.membershipId },
          kind === 'accept' ? 'stay' : 'back',
        )
      }
    />
  );
}

function ActiveConversation({
  scope,
  compositions,
  conversation,
  locale,
  port,
  viewerAccountId,
  refresh,
  closed,
  retireMembership,
  change,
}: Parameters<typeof ConversationPanel>[0]) {
  const conversationId = conversation.id;
  const history = useMessagingWindow(
    [...scope, 'history', conversationId, conversation.membershipId ?? null],
    (cursor, signal) => port.history(conversationId, cursor, signal),
  );
  const outbox = useMessagingOutbox(port, conversationId, conversation.membershipId, closed, compositions);
  const { run } = useMessagingCommands(port, closed);
  const historyDenied = history.first?.kind === 'denied';
  const historyClosed = history.first?.kind === 'closed';
  const atLatest = !history.returns;
  const [readTarget, setReadTarget] = useState<string | null>(null);
  const [accessCheck, setAccessCheck] = useState<'pending' | 'unavailable' | null>(null);
  const accessPending = useRef(false);
  const typing =
    !accessCheck && conversation.canSend && history.first?.kind === 'ready'
      ? { kind: 'conversation.typing' as const, conversationId, membershipId: conversation.membershipId }
      : null;
  const activity = useTransientActivity(typing);
  const peer =
    conversation.kind === 'direct' && typing
      ? conversation.members?.find((member) => member.membership === 'active' && member.accountId !== viewerAccountId)
      : undefined;

  useEffect(() => {
    if (historyClosed) closed();
    if (historyDenied) {
      outbox.retire();
      retireMembership(conversation.membershipId);
      refresh();
    }
  }, [closed, conversation.membershipId, historyClosed, historyDenied, outbox.retire, refresh, retireMembership]);

  useEffect(() => {
    if (!atLatest) {
      setReadTarget(null);
      return;
    }
    if (
      !readTarget ||
      accessCheck ||
      historyDenied ||
      historyClosed ||
      readTarget === conversation.readThroughMessageId
    )
      return;
    let cancelled = false;
    let next: ReturnType<typeof setTimeout>;
    const send = async () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        const result = await run({ kind: 'read', conversationId, messageId: readTarget });
        if (cancelled || !result) return;
        if (result.kind !== 'unavailable') {
          if (result.kind === 'ready') refresh(true);
          if (result.kind === 'denied') {
            retireMembership(conversation.membershipId);
            refresh();
          }
          return;
        }
      }
      next = setTimeout(send, 4_000);
    };
    void send();
    return () => {
      cancelled = true;
      clearTimeout(next);
    };
  }, [
    accessCheck,
    atLatest,
    conversation.membershipId,
    conversation.readThroughMessageId,
    conversationId,
    historyClosed,
    historyDenied,
    readTarget,
    refresh,
    retireMembership,
    run,
  ]);

  if (historyDenied || historyClosed) return <MessagingStatus state="denied" />;
  const historyReady = history.first?.kind === 'ready';
  const messages = historyReady ? distinctById(history.data.flatMap((page) => page.items)).reverse() : [];
  const maySend = conversation.canSend !== false && historyReady;

  async function refreshAfterSend(result: Awaited<ReturnType<typeof outbox.send>>) {
    if (result?.kind === 'ready' || result?.kind === 'invalid') {
      if (result.kind === 'ready') history.returns?.latest();
      refresh();
      return;
    }
    if (result?.kind !== 'denied') return;
    if (conversation.kind === 'group') {
      retireMembership(conversation.membershipId);
      refresh();
      return;
    }
    // A direct send may be refused when the peer loses access. Recheck the viewer's own history.
    await recheckAccess();
  }

  async function recheckAccess() {
    if (accessPending.current) return;
    accessPending.current = true;
    setAccessCheck('pending');
    const result = await history.refresh(true);
    accessPending.current = false;
    setAccessCheck(result.isError ? 'unavailable' : null);
    refresh(true);
  }

  if (accessCheck) {
    return (
      <MessagingStatus
        state={accessCheck}
        {...(accessCheck === 'unavailable' ? { retry: () => void recheckAccess() } : {})}
      />
    );
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b pb-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h1 className="min-w-0 text-xl font-semibold tracking-tight wrap-anywhere">
            <ConversationName conversation={conversation} />
          </h1>
          {peer && <AccountPresence accountId={peer.accountId} />}
          {peer && port.invitation && (
            <PlayTogether
              key={conversation.membershipId}
              locale={locale}
              conversationId={conversationId}
              membershipId={conversation.membershipId}
              request={port.invitation}
              notify={(text) => void outbox.send(text, true).then(refreshAfterSend)}
            />
          )}
        </div>
        {conversation.kind === 'group' ? (
          <MessagingGroup
            conversation={conversation}
            viewerAccountId={viewerAccountId}
            lookup={(handle, signal) => findRecipient(port, handle, signal, closed)}
            invite={(id, account) => change({ kind: 'invite', conversationId: id, accountId: account.accountId })}
            remove={(id, accountId) => change({ kind: 'remove', conversationId: id, accountId })}
            transfer={(id, accountId) => change({ kind: 'transfer', conversationId: id, accountId })}
            leave={(id) =>
              change({ kind: 'leave', conversationId: id, membershipId: conversation.membershipId }, 'back')
            }
          />
        ) : (
          <DirectDeparture conversation={conversation} change={change} />
        )}
      </header>
      <ChatHistory
        conversationId={conversationId}
        locale={locale}
        messages={messages}
        pending={maySend ? outbox.pending : []}
        viewerAccountId={viewerAccountId}
        {...(conversation.members ? { members: conversation.members } : {})}
        state={historyReady ? 'ready' : history.first ? 'error' : 'loading'}
        hasOlder={history.hasMore}
        returns={history.returns}
        loadingOlder={history.loadingMore}
        olderError={history.olderError}
        onLoadOlder={() => void history.more()}
        onRetryHistory={() => void history.refresh()}
        onRetryMessage={(key) => {
          if (maySend) void outbox.retry(key).then(refreshAfterSend);
        }}
        onReadThrough={atLatest ? setReadTarget : undefined}
      />
      {typing && <WritingPresence topic={typing} announce />}
      {conversation.canSend === false ? (
        <p role="status" className="border-t py-3 text-sm text-muted-foreground">
          {m.messaging_page_read_only()}
        </p>
      ) : (
        <MessagingComposer
          body={historyReady ? outbox.draft : ''}
          onBodyChange={(body) => {
            outbox.setDraft(body);
            if (maySend && body.trim()) activity.touch();
            else activity.stop();
          }}
          onSend={(body) => {
            activity.stop();
            if (maySend) void outbox.send(body).then(refreshAfterSend);
          }}
          disabled={!maySend}
          maxLength={messagingBodyLimit}
        />
      )}
    </section>
  );
}

function DirectDeparture({
  conversation,
  change,
}: Pick<Parameters<typeof ConversationPanel>[0], 'conversation' | 'change'>) {
  const [status, setStatus] = useState<'ready' | 'pending' | 'failed'>('ready');
  const [open, setOpen] = useState(false);
  async function leave() {
    setStatus('pending');
    const ok = await change(
      { kind: 'leave', conversationId: conversation.id, membershipId: conversation.membershipId },
      'back',
    );
    setStatus(ok ? 'ready' : 'failed');
  }
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (status === 'pending') return;
        setOpen(next);
        setStatus('ready');
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            className="ui-control text-muted-foreground"
            disabled={status === 'pending'}
          />
        }
      >
        {m.messaging_page_leave()}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.messaging_page_leave()}</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            <ConversationName conversation={conversation} /> · {m.rw_messages_leave_detail()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {status === 'failed' ? (
          <p role="alert" className="text-sm text-destructive">
            {m.messaging_page_leave_failed()}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={status === 'pending'}>{m.messaging_group_cancel()}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={status === 'pending'} onClick={() => void leave()}>
            {status === 'pending' ? m.messaging_group_working() : m.messaging_page_leave()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
