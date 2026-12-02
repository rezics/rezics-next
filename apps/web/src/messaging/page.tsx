import { Link, createLink, useNavigate, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, MessageCircle, Plus, Users } from 'lucide-react';
import { ListRowLink } from '@rezics/ui/list-row';
import { EmptyState } from '@rezics/ui/empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { Switch } from '@rezics/ui/shadcn/switch';
import type { Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { MessagingDirectory } from './directory';
import { MessagingStart } from './groups';
import { ConversationPanel, findRecipient } from './thread';
import { MessagingStatus } from './status';
import { useMessagingCommands, useMessagingCreationKey } from './commands';
import { distinctById, refreshMessagingQueries, useMessagingWindow } from './window';
import type { MessagingCommand, MessagingPort, MessagingSearch } from './model';
import type { MessagingDeliveryUpdate } from './realtime';
import type { browserMessagingDeliveryPort } from './realtime-port';
import {
  activeMessagingHistoryPoint,
  recoverActiveMessagingHistory,
  type MessagingHistoryPoint,
} from './recover-history';
import { useMessagingDelivery } from './use-delivery';

const ConversationLink = createLink(ListRowLink);

export function MessagingWorkspace({
  port,
  locale,
  search,
  conversationId,
  closed,
  deliveryPort,
  subscribeDeliveryRetirement,
}: {
  port: MessagingPort;
  locale: Locale;
  search: MessagingSearch;
  conversationId?: string | undefined;
  closed: () => void;
  deliveryPort?: ReturnType<typeof browserMessagingDeliveryPort> | null;
  subscribeDeliveryRetirement?: ((retire: () => void) => () => void) | undefined;
}) {
  const [scope] = useState(() => ['messaging', crypto.randomUUID()] as const);
  const list = useMessagingWindow([...scope, 'list'], port.list);
  const detail = useQuery({
    queryKey: [...scope, 'conversation', conversationId],
    enabled: !!conversationId && list.first?.kind === 'ready',
    queryFn: async ({ signal }) => {
      const result = await port.conversation(conversationId!, signal);
      if (result.kind === 'unavailable') throw new Error('Conversation unavailable');
      return result;
    },
    gcTime: 0,
    retry: false,
    refetchInterval: 10_000,
  });
  const cache = useQueryClient();
  const appliedHistory = useRef<MessagingHistoryPoint | undefined>(undefined);
  useEffect(() => {
    if (!deliveryPort) return;
    appliedHistory.current = activeMessagingHistoryPoint(cache, [...scope, 'history']);
    return cache.getQueryCache().subscribe(({ query }) => {
      const [area, visit, resource, conversation, membership] = query.queryKey;
      if (area !== scope[0] || visit !== scope[1] || resource !== 'history' || !query.isActive()) return;
      const current = appliedHistory.current;
      if (current?.conversationId === conversation && current?.membershipId === membership) return;
      appliedHistory.current = activeMessagingHistoryPoint(cache, [...scope, 'history']);
    });
  }, [cache, deliveryPort, scope]);
  const applyDelivery = useCallback(
    async ({ page, refresh, recovering }: MessagingDeliveryUpdate, signal: AbortSignal) => {
      if (signal.aborted) return false;
      if (!refresh && page.changes.length === 0) return;
      const needsCurrentMembership = refresh || page.changes.some(({ kind }) => kind === 'conversations');
      const messageConversations = new Set(
        page.changes.flatMap((change) => (change.kind === 'message' ? [change.conversationId] : [])),
      );
      const historyChanged = (conversation: string) => needsCurrentMembership || messageConversations.has(conversation);
      let reconciled: ReadonlySet<string> | undefined;
      if (deliveryPort && (refresh || recovering || page.hasMore)) {
        reconciled = await recoverActiveMessagingHistory(
          cache,
          [...scope, 'history'],
          historyChanged,
          deliveryPort.recoverHistory,
          port.history,
          signal,
          appliedHistory.current,
        );
        if (signal.aborted) return false;
      }
      const refreshed = await refreshMessagingQueries(
        cache,
        {
          queryKey: scope,
          predicate: ({ queryKey: [, , resource, conversation] }) => {
            if (resource === 'list' || resource === 'conversation') return true;
            return (
              resource === 'history' &&
              typeof conversation === 'string' &&
              historyChanged(conversation) &&
              !reconciled?.has(conversation)
            );
          },
        },
        signal,
      );
      if (!refreshed) return false;
      const point = activeMessagingHistoryPoint(cache, [...scope, 'history']);
      if (point && historyChanged(point.conversationId)) appliedHistory.current = point;
      return true;
    },
    [cache, deliveryPort, port.history, scope],
  );
  const delivery = useMessagingDelivery({
    port: deliveryPort ?? null,
    apply: applyDelivery,
    closed,
    subscribeRetirement: subscribeDeliveryRetirement,
    notificationTitle: m.nav_messages({}, { locale }),
  });
  const navigate = useNavigate();
  const router = useRouter();
  const [retired, setRetired] = useState(() => new Set<string>());
  const retireMembership = useCallback((id: string) => {
    setRetired((memberships) => (memberships.has(id) ? memberships : new Set([...memberships, id])));
  }, []);
  const [existingAfterRace, setExistingAfterRace] = useState<{ accountId: string; conversationId: string } | null>(
    null,
  );
  const matchingDetail = detail.data?.kind === 'ready' ? detail.data.data : undefined;
  const retiredDetail = !!matchingDetail && retired.has(matchingDetail.membershipId);
  const openDetail = !retiredDetail ? matchingDetail : undefined;
  const lostDetail = detail.data?.kind === 'denied' || detail.data?.kind === 'closed' || retiredDetail;
  const mode = conversationId ? undefined : search.to ? 'direct' : search.invite ? 'invite' : search.new;
  const targetId = search.to ?? search.invite;
  const split = !!conversationId || !!mode;
  const target = useQuery({
    queryKey: [...scope, 'recipient', targetId],
    enabled: !!mode && !!targetId && list.first?.kind === 'ready',
    queryFn: ({ signal }) =>
      port.recipient({ accountId: targetId! }, signal).catch(() => ({ kind: 'unavailable' as const })),
    gcTime: 0,
    retry: false,
  });
  const direct = useQuery({
    queryKey: [...scope, 'direct', search.to],
    enabled:
      !conversationId &&
      !!search.to &&
      target.data?.kind === 'ready' &&
      list.first?.kind === 'ready' &&
      search.to !== list.first.data.viewerAccountId,
    queryFn: ({ signal }) => port.direct(search.to!, signal).catch(() => ({ kind: 'unavailable' as const })),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const collision = existingAfterRace?.accountId === search.to ? existingAfterRace : null;
  const prior = direct.data?.kind === 'ready' ? direct.data.data : null;
  const existingId = prior?.id;
  useEffect(() => {
    if (existingId && !collision) {
      void navigate({ to: '/messages/$conversationId', params: { conversationId: existingId }, replace: true });
    }
  }, [collision, existingId, navigate]);

  const { run } = useMessagingCommands(port, closed);
  const creationKey = useMessagingCreationKey();

  useEffect(() => {
    if (
      list.first?.kind === 'denied' ||
      [list.first, detail.data, target.data, direct.data].some((result) => result?.kind === 'closed')
    ) {
      closed();
    }
  }, [closed, detail.data, direct.data, list.first, target.data]);

  const refresh = useCallback(
    (readOnly = false) => {
      void cache.invalidateQueries({
        queryKey: scope,
        predicate: ({ queryKey }) =>
          queryKey[2] === 'list' || queryKey[2] === 'conversation' || (!readOnly && queryKey[2] === 'history'),
      });
    },
    [cache, scope],
  );

  async function change(command: MessagingCommand, destination: 'open' | 'back' | 'stay' = 'stay') {
    const address = router.state.location.href;
    const outcome = await run(command);
    if (!outcome) return false;
    if (outcome.kind !== 'ready') {
      if (outcome.kind === 'denied' || outcome.kind === 'invalid') refresh();
      return false;
    }
    if (command.kind === 'start-direct' || command.kind === 'create-group') {
      creationKey.confirm(command.clientMessageId);
    }
    if (destination === 'back' && 'membershipId' in command) {
      retireMembership(command.membershipId);
    }
    if (router.state.location.href !== address) {
      refresh();
      return true;
    }
    if (command.kind === 'start-direct' && outcome.data.firstMessageRecorded === false && outcome.data.conversationId) {
      setExistingAfterRace({ accountId: command.accountId, conversationId: outcome.data.conversationId });
      return false;
    }
    if (destination === 'open' && outcome.data.conversationId) {
      await navigate({ to: '/messages/$conversationId', params: { conversationId: outcome.data.conversationId } });
    }
    if (destination === 'back' && 'membershipId' in command) {
      await navigate({ to: '/messages', search: {}, replace: true });
    }
    refresh();
    return destination !== 'open' || !!outcome.data.conversationId;
  }

  if (list.first?.kind !== 'ready') {
    const kind = list.first?.kind;
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold">{m.nav_messages()}</h1>
        <MessagingStatus
          state={!kind ? 'pending' : kind === 'closed' || kind === 'denied' ? 'denied' : 'unavailable'}
          {...(kind === 'unavailable' || kind === 'invalid' ? { retry: () => void list.refresh() } : {})}
        />
      </div>
    );
  }
  const viewerAccountId = list.first.data.viewerAccountId;
  const conversations = distinctById(list.data.flatMap((page) => page.items))
    .filter((conversation) => !lostDetail || conversation.id !== conversationId)
    .filter((conversation) => !retired.has(conversation.membershipId))
    .map(withFallbackTitle);
  const recipient = target.data?.kind === 'ready' ? target.data.data : undefined;
  const checkingDirect = !!search.to && !!recipient && (!direct.data || direct.data.kind !== 'ready' || !!existingId);
  const targetFault = recipient?.accountId === viewerAccountId;
  const directoryLinks = (
    <div className="flex flex-wrap gap-2 pointer-coarse:[&_a]:min-h-11">
      <Link to="/messages" search={{ new: 'direct' }} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
        <Plus aria-hidden />
        {m.messaging_page_new_message()}
      </Link>
      <Link to="/messages" search={{ new: 'group' }} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
        <Users aria-hidden />
        {m.messaging_page_new_group()}
      </Link>
    </div>
  );

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-7xl items-start gap-5 px-4 py-5 sm:px-6 md:grid-cols-[minmax(15rem,20rem)_minmax(0,1fr)] lg:gap-8">
      <div className={split ? 'hidden min-w-0 md:block' : 'min-w-0'}>
        <MessagingDirectory
          conversations={conversations}
          selectedId={conversationId}
          locale={locale}
          link={(conversation, props) => (
            <ConversationLink
              {...props}
              to="/messages/$conversationId"
              params={{ conversationId: conversation.id }}
              preload={false}
            />
          )}
          newChat={directoryLinks}
          loadMore={list.hasMore ? () => void list.more() : undefined}
          loadingMore={list.loadingMore}
        />
        {delivery.notificationsEnabled === null ? null : (
          <BrowserAlertChoice enabled={delivery.notificationsEnabled} update={delivery.updateNotifications} />
        )}
      </div>
      <div
        className={
          split
            ? 'min-w-0 space-y-4 md:border-s md:border-border md:ps-5 lg:ps-8'
            : 'hidden min-w-0 md:block md:border-s md:border-border md:ps-5 lg:ps-8'
        }
      >
        {split ? (
          <Link
            to="/messages"
            search={{}}
            className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'md:hidden pointer-coarse:min-h-11' })}
          >
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {m.messaging_page_back()}
          </Link>
        ) : null}
        {conversationId ? (
          openDetail ? (
            <ConversationPanel
              key={JSON.stringify([openDetail.id, openDetail.membershipId, openDetail.membership])}
              scope={scope}
              conversation={withFallbackTitle(openDetail)}
              locale={locale}
              port={port}
              viewerAccountId={viewerAccountId}
              refresh={refresh}
              closed={closed}
              retireMembership={retireMembership}
              change={change}
            />
          ) : (
            <MessagingStatus
              state={lostDetail ? 'denied' : detail.isError || detail.data ? 'unavailable' : 'pending'}
              {...(!lostDetail && (detail.isError || detail.data) ? { retry: () => void detail.refetch() } : {})}
            />
          )
        ) : mode ? (
          targetFault ? (
            <MessagingStatus state="denied" />
          ) : checkingDirect && !collision ? (
            <MessagingStatus
              state={
                !direct.data || direct.data.kind === 'ready'
                  ? 'pending'
                  : direct.data.kind === 'denied' || direct.data.kind === 'closed'
                    ? 'denied'
                    : 'unavailable'
              }
              {...(direct.data?.kind === 'unavailable' || direct.data?.kind === 'invalid'
                ? { retry: () => void direct.refetch() }
                : {})}
            />
          ) : targetId && !recipient ? (
            <MessagingStatus
              state={!target.data ? 'pending' : target.data.kind === 'unavailable' ? 'unavailable' : 'denied'}
              {...(target.data?.kind === 'unavailable' ? { retry: () => void target.refetch() } : {})}
            />
          ) : (
            <>
              {collision ? (
                <div role="status" className="space-y-2">
                  <p>{m.messaging_page_existing_draft()}</p>
                  <Link
                    to="/messages/$conversationId"
                    params={{ conversationId: collision.conversationId }}
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    {m.messaging_page_open_conversation()}
                  </Link>
                </div>
              ) : null}
              <MessagingStart
                key={JSON.stringify([mode, targetId])}
                mode={mode}
                {...(recipient ? { recipient } : {})}
                groups={conversations}
                viewerAccountId={viewerAccountId}
                groupRecipientLimit={31}
                groupTitleLimit={120}
                onDirectRecipient={(account) => void navigate({ to: '/messages', search: { to: account.accountId } })}
                lookup={(handle, signal) => findRecipient(port, handle, signal, closed)}
                loadMore={list.hasMore ? () => void list.more() : undefined}
                loadingMore={list.loadingMore}
                createDirect={(account, body) =>
                  change(
                    {
                      kind: 'start-direct',
                      accountId: account.accountId,
                      clientMessageId: creationKey.forPayload([account.accountId, body]),
                      body,
                    },
                    'open',
                  )
                }
                createGroup={(title, accounts) => {
                  const accountIds = accounts.map(({ accountId }) => accountId);
                  return change(
                    {
                      kind: 'create-group',
                      title,
                      accountIds,
                      clientMessageId: creationKey.forPayload([title, accountIds]),
                    },
                    'open',
                  );
                }}
                invite={(id, account) => change({ kind: 'invite', conversationId: id, accountId: account.accountId })}
              />
            </>
          )
        ) : (
          <EmptyState title={m.messaging_page_select()} icon={<MessageCircle />} density="compact" />
        )}
      </div>
    </div>
  );
}

function BrowserAlertChoice({
  enabled,
  update,
}: {
  enabled: boolean;
  update(enabled: boolean): Promise<'ready' | 'closed' | 'blocked' | 'unavailable'>;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'blocked' | 'unavailable' | null>(null);

  async function change(next: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const outcome = await update(next);
      if (outcome === 'blocked' || outcome === 'unavailable') setProblem(outcome);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-2 border-t border-border pt-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{m.messaging_browser_notifications()}</Label>
        <Switch
          id={id}
          checked={enabled}
          disabled={busy}
          aria-describedby={problem ? `${id}-status` : undefined}
          onCheckedChange={(next) => void change(next)}
        />
      </div>
      {problem ? (
        <p id={`${id}-status`} role="status" className="text-sm text-muted-foreground">
          {problem === 'blocked'
            ? m.messaging_browser_notifications_blocked()
            : m.messaging_browser_notifications_failed()}
        </p>
      ) : null}
    </div>
  );
}

function withFallbackTitle<T extends { title: string }>(conversation: T): T {
  return conversation.title ? conversation : { ...conversation, title: m.messaging_page_unavailable_account() };
}
