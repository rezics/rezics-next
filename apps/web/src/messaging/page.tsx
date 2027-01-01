import { Link, createLink, useNavigate, useRouter } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { ArrowLeft, Check, MessageCircle, Plus, Users } from 'lucide-react';
import { ListRowLink } from '@rezics/ui/list-row';
import { EmptyState } from '@rezics/ui/empty-state';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { Switch } from '@rezics/ui/shadcn/switch';
import type { OperationAdmission } from '../kernel/exposure';
import type { Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { MessagingCompositions } from './composition';
import { conversationLabel } from './identity';
import { MessagingDirectory } from './directory';
import { MessagingStart } from './groups';
import { ConversationPanel, findRecipient } from './thread';
import { MessagingStatus } from './status';
import { useMessagingCommands, useMessagingCreationKey } from './commands';
import { distinctById, refreshMessagingQueries, useMessagingWindow } from './window';
import { MessagingWindowReturn } from './window-return';
import type { MessagingSearch } from './address';
import type { MessagingCommand, MessagingPort } from './model';
import type { MessagingDeliveryUpdate } from './realtime';
import type { browserMessagingDeliveryPort } from './realtime-port';
import {
  activeMessagingHistoryPoint,
  recoverActiveMessagingHistory,
  type MessagingHistoryPoint,
} from './recover-history';
import { useMessagingDelivery } from './use-delivery';

const ConversationLink = createLink(ListRowLink);

type RequestReceipt =
  | { kind: 'accepted'; membershipId: string }
  | { kind: 'declined' | 'invitation-declined' | 'withdrawn' };

function RequestNotice({ children }: { children: string }) {
  return (
    <p role="status" className="flex min-w-0 shrink-0 items-start gap-2 py-2 text-sm font-medium wrap-anywhere">
      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      {children}
    </p>
  );
}

export function MessagingAdmissionPage({
  admission,
  closed,
  retry,
}: {
  admission: OperationAdmission;
  closed: boolean;
  retry?: () => void;
}) {
  const state = closed || admission === 'denied' ? 'denied' : admission === 'unavailable' ? 'unavailable' : 'pending';
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
      <h1 className="text-2xl font-semibold">{m.nav_messages()}</h1>
      <MessagingStatus state={state} {...(retry && (closed || admission === 'unavailable') ? { retry } : {})} />
    </div>
  );
}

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
  const [, refreshDirectory] = useReducer((revision: number) => revision + 1, 0);
  const [compositions] = useState(() => new MessagingCompositions(refreshDirectory));
  const list = useMessagingWindow([...scope, 'list'], port.list);
  const listed = distinctById(list.data.flatMap((page) => page.items));
  const selected = listed.find((item) => item.id === conversationId);
  const detail = useQuery({
    queryKey: [...scope, 'conversation', conversationId, selected?.membershipId],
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
  const [receipt, setReceipt] = useState<RequestReceipt | null>(null);
  const retireMembership = useCallback((id: string) => {
    setRetired((memberships) => (memberships.has(id) ? memberships : new Set([...memberships, id])));
  }, []);
  const [existingAfterRace, setExistingAfterRace] = useState<{ accountId: string; conversationId: string } | null>(
    null,
  );
  const matchingDetail = detail.data?.kind === 'ready' ? detail.data.data : undefined;
  const retiredDetail =
    !!matchingDetail &&
    (retired.has(matchingDetail.membershipId) ||
      (!!selected &&
        (selected.membershipId !== matchingDetail.membershipId ||
          (matchingDetail.canReadHistory && !selected.canReadHistory) ||
          (matchingDetail.canSend && !selected.canSend))));
  const openDetail = !retiredDetail ? matchingDetail : undefined;
  const lostDetail = detail.data?.kind === 'denied' || detail.data?.kind === 'closed' || retiredDetail;
  const mode = conversationId ? undefined : search.to ? 'direct' : search.invite ? 'invite' : search.new;
  const targetId = search.to ?? search.invite;
  const split = !!conversationId || !!mode;
  const directory = useRef<HTMLDivElement>(null);
  const reader = useRef<HTMLDivElement>(null);
  const previous = useRef<string | undefined>(undefined);
  const destination = conversationId ?? mode;
  const ready = list.first?.kind === 'ready';
  const membership = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    membership.current = ready ? (selected?.membershipId ?? openDetail?.membershipId) : undefined;
  }, [ready, selected?.membershipId, openDetail?.membershipId]);

  useLayoutEffect(() => {
    if (!ready) return;
    const last = previous.current;
    previous.current = destination;
    if (destination) {
      setReceipt(null);
      reader.current?.scrollTo({ top: 0 });
      reader.current?.focus({ preventScroll: true });
    } else if (last) {
      setReceipt((current) => (current?.kind === 'accepted' ? null : current));
      const links = directory.current?.querySelectorAll<HTMLAnchorElement>('a[data-message-entry]');
      const origin = Array.from(links ?? []).find((link) => link.dataset.messageEntry === last);
      const filter = directory.current?.querySelector<HTMLButtonElement>('[data-message-filter]');
      const target = origin ?? filter ?? directory.current?.querySelector('h1');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    }
  }, [destination, ready, targetId]);

  useLayoutEffect(() => {
    if (!split && receipt && receipt.kind !== 'accepted') directory.current?.scrollTo({ top: 0 });
  }, [receipt, split]);

  useLayoutEffect(() => {
    if (!ready) return;
    for (const item of listed) {
      if (retired.has(item.membershipId)) compositions.forget(item.id);
      else compositions.reconcile(item);
    }
    if (openDetail) compositions.reconcile(openDetail);
    if (conversationId && lostDetail) compositions.forget(conversationId);
  }, [compositions, conversationId, listed, lostDetail, openDetail, ready, retired]);

  const deniedMembership = detail.data?.kind === 'denied' ? selected?.membershipId : undefined;
  useLayoutEffect(() => {
    if (deniedMembership) retireMembership(deniedMembership);
  }, [deniedMembership, retireMembership]);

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
  const collision = mode === 'direct' && existingAfterRace?.accountId === search.to ? existingAfterRace : null;
  useEffect(() => {
    if (!collision) setExistingAfterRace(null);
  }, [collision]);
  const prior = direct.data?.kind === 'ready' ? direct.data.data : null;
  const existingId = prior?.id;
  useEffect(() => {
    if (mode === 'direct' && existingId && !collision) {
      void navigate({ to: '/messages/$conversationId', params: { conversationId: existingId }, replace: true });
    }
  }, [collision, existingId, mode, navigate]);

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

  // The picker reads only an exact account and its current destination. Opening it is a separate action.
  async function lookup(handle: string, signal: AbortSignal) {
    const account = await findRecipient(port, handle, signal, closed);
    if (!account || mode !== 'direct' || account.accountId === viewerAccountId) return account;
    const result = await port.direct(account.accountId, signal);
    if (signal.aborted) return null;
    if (result.kind === 'closed') closed();
    if (result.kind !== 'ready') throw new Error('Could not check conversation');
    return result.data ? { ...account, destination: result.data } : account;
  }

  async function startRequest(accountId: string, body: string) {
    const address = router.state.location.href;
    const entry = router.state.location.state.__TSR_key;
    const clientMessageId = creationKey.forPayload([accountId, body]);
    const outcome = await run({ kind: 'start-direct', accountId, body, clientMessageId });
    if (!outcome || outcome.kind === 'unavailable') return 'uncertain' as const;
    if (outcome.kind !== 'ready') {
      refresh();
      return false;
    }
    const { conversationId, firstMessageRecorded } = outcome.data;
    if (!conversationId || firstMessageRecorded === undefined) return 'uncertain' as const;
    creationKey.confirm(clientMessageId);
    refresh();
    if (address !== router.state.location.href || entry !== router.state.location.state.__TSR_key) return true;
    if (!firstMessageRecorded) {
      setExistingAfterRace({ accountId, conversationId });
      return false;
    }
    await navigate({ to: '/messages/$conversationId', params: { conversationId }, replace: true });
    return true;
  }

  async function change(command: MessagingCommand, destination: 'open' | 'back' | 'stay' = 'stay') {
    const address = router.state.location.href;
    const entry = router.state.location.state.__TSR_key;
    const request =
      openDetail &&
      openDetail.membership !== 'active' &&
      (command.kind === 'accept' || command.kind === 'reject' || command.kind === 'leave') &&
      openDetail.id === command.conversationId &&
      openDetail.membershipId === command.membershipId
        ? openDetail
        : undefined;
    const outcome = await run(command);
    if (!outcome) return false;
    if (outcome.kind !== 'ready') {
      if (outcome.kind === 'denied' || outcome.kind === 'invalid') refresh(!!request);
      return false;
    }
    if (command.kind === 'create-group') {
      creationKey.confirm(command.clientMessageId);
    }
    if (destination === 'back' && 'membershipId' in command) {
      retireMembership(command.membershipId);
    }
    if (
      router.state.location.href !== address ||
      (request && (router.state.location.state.__TSR_key !== entry || membership.current !== request.membershipId))
    ) {
      refresh(!!request);
      return true;
    }
    if (request) {
      if (command.kind === 'accept') {
        setReceipt({ kind: 'accepted', membershipId: command.membershipId });
      } else {
        setReceipt({
          kind: command.kind === 'leave' ? 'withdrawn' : request.kind === 'group' ? 'invitation-declined' : 'declined',
        });
      }
    }
    if (destination === 'open' && outcome.data.conversationId) {
      await navigate({ to: '/messages/$conversationId', params: { conversationId: outcome.data.conversationId } });
    }
    if (destination === 'back' && 'membershipId' in command) {
      await navigate({ to: '/messages', search: {}, replace: true });
    }
    refresh(!!request);
    return destination !== 'open' || !!outcome.data.conversationId;
  }

  async function checkRequest() {
    if (!openDetail || openDetail.membership === 'active') return false;
    const [current] = await Promise.all([detail.refetch(), list.refresh()]);
    return (
      current.isSuccess &&
      !current.isFetching &&
      current.dataUpdatedAt > detail.dataUpdatedAt &&
      current.data.kind === 'ready' &&
      current.data.data.id === openDetail.id &&
      current.data.data.membershipId === openDetail.membershipId &&
      current.data.data.membership === openDetail.membership
    );
  }

  if (list.first?.kind !== 'ready') {
    const kind = list.first?.kind;
    return (
      <div className="mx-auto w-full max-w-7xl space-y-3 px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold">{m.nav_messages()}</h1>
        {list.returns && <MessagingWindowReturn actions={list.returns} disabled={list.loadingMore} />}
        <MessagingStatus
          state={!kind ? 'pending' : kind === 'closed' || kind === 'denied' ? 'denied' : 'unavailable'}
          {...(kind === 'unavailable' || kind === 'invalid' ? { retry: () => void list.refresh() } : {})}
        />
      </div>
    );
  }
  const viewerAccountId = list.first.data.viewerAccountId;
  const conversations = listed
    .filter((conversation) => !lostDetail || conversation.id !== conversationId)
    .filter((conversation) => !retired.has(conversation.membershipId))
    .map((item) => {
      // A delayed directory refresh cannot keep a closed reader's previous excerpt.
      if (openDetail?.id === item.id && !openDetail.canSend) {
        return withFallbackTitle(openDetail);
      }
      return withFallbackTitle(item);
    });
  const recipient = target.data?.kind === 'ready' ? target.data.data : undefined;
  const checkingDirect = !!search.to && !!recipient && (!direct.data || direct.data.kind !== 'ready' || !!existingId);
  const targetFault = recipient?.accountId === viewerAccountId;
  const hasConversations = conversations.length > 0;
  const advance = { ...list.advance, entry: router.state.location.state.__TSR_key };
  const directoryLinks = (
    <div className="flex min-w-0 flex-wrap gap-2">
      <Link
        to="/messages"
        data-message-entry="direct"
        search={{ new: 'direct' }}
        className={buttonVariants({ size: 'sm', className: 'ui-control-sm' })}
      >
        <Plus aria-hidden />
        {m.messaging_page_new_message()}
      </Link>
      <Link
        to="/messages"
        data-message-entry="group"
        search={{ new: 'group' }}
        className={buttonVariants({ size: 'sm', variant: 'outline', className: 'ui-control-sm' })}
      >
        <Users aria-hidden />
        {m.messaging_page_new_group()}
      </Link>
    </div>
  );

  return (
    <div className="@container min-w-0">
      <div
        className={`grid h-[calc(100dvh-var(--shell-header-height,0px)-var(--bottom-nav-height,0px)-3rem)] min-h-96 min-w-0 grid-rows-[minmax(0,1fr)] ${split || hasConversations ? '@3xl:grid-cols-[minmax(17rem,35%)_minmax(0,1fr)]' : 'mx-auto max-w-xl'}`}
      >
        <div
          ref={directory}
          data-message-directory=""
          className={`min-w-0 overflow-y-auto overscroll-contain px-1 @3xl:pe-4 ${split ? 'hidden @3xl:block' : ''}`}
        >
          <MessagingDirectory
            advance={mode === 'invite' ? undefined : advance}
            conversations={conversations}
            replyStatus={(conversation) => compositions.status(conversation)}
            selectedId={conversationId}
            locale={locale}
            link={(conversation, { children, className, 'aria-current': current }) => (
              <ConversationLink
                className={className}
                aria-current={current}
                data-message-entry={conversation.id}
                to="/messages/$conversationId"
                params={{ conversationId: conversation.id }}
                preload={false}
              >
                {children}
              </ConversationLink>
            )}
            newChat={
              <>
                {directoryLinks}
                {!split && receipt && receipt.kind !== 'accepted' ? (
                  <RequestNotice>
                    {receipt.kind === 'withdrawn'
                      ? m.rwinviteresult_withdrawn()
                      : receipt.kind === 'invitation-declined'
                        ? m.rwinviteresult_invitation_declined()
                        : m.rwinviteresult_declined()}
                  </RequestNotice>
                ) : null}
              </>
            }
            loadMore={list.hasMore ? () => void list.more() : undefined}
            returns={list.returns}
            loadingMore={list.loadingMore}
            loadError={list.olderError}
          />
          {delivery.notificationsEnabled === null ? null : (
            <BrowserAlertChoice enabled={delivery.notificationsEnabled} update={delivery.updateNotifications} />
          )}
        </div>
        <div
          ref={reader}
          tabIndex={split ? -1 : undefined}
          role="group"
          aria-label={openDetail ? conversationLabel(withFallbackTitle(openDetail)) : m.nav_messages()}
          className={`min-w-0 flex-col overflow-y-auto px-1 outline-none @3xl:border-s @3xl:ps-5 ${split ? 'flex' : hasConversations ? 'hidden @3xl:flex @3xl:justify-center' : 'hidden'}`}
        >
          {split ? (
            <Link
              to="/messages"
              search={{}}
              replace
              className={buttonVariants({
                variant: 'ghost',
                size: 'sm',
                className: 'ui-control-sm mb-1 shrink-0 self-start',
              })}
            >
              <ArrowLeft aria-hidden className="rtl:rotate-180" />
              {m.messaging_page_back()}
            </Link>
          ) : null}
          {receipt?.kind === 'accepted' && openDetail?.membershipId === receipt.membershipId ? (
            <RequestNotice>
              {openDetail.kind === 'group' ? m.rwinviteresult_joined() : m.rwinviteresult_accepted()}
            </RequestNotice>
          ) : null}
          {conversationId ? (
            openDetail ? (
              <ConversationPanel
                key={JSON.stringify([
                  openDetail.id,
                  openDetail.membershipId,
                  openDetail.membership,
                  openDetail.canSend,
                ])}
                compositions={compositions}
                scope={scope}
                conversation={withFallbackTitle(openDetail)}
                locale={locale}
                port={port}
                viewerAccountId={viewerAccountId}
                refresh={refresh}
                closed={closed}
                retireMembership={retireMembership}
                change={change}
                checkRequest={checkRequest}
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
                      className={buttonVariants({
                        variant: 'outline',
                        className: 'ui-control',
                      })}
                    >
                      {m.messaging_page_open_conversation()}
                    </Link>
                  </div>
                ) : null}
                <MessagingStart
                  key={JSON.stringify([mode, targetId])}
                  mode={mode}
                  existingDirect={!!collision}
                  loadError={list.olderError}
                  {...(recipient ? { recipient } : {})}
                  advance={advance}
                  groups={conversations}
                  viewerAccountId={viewerAccountId}
                  groupRecipientLimit={31}
                  groupTitleLimit={120}
                  changeRecipient={() => void navigate({ to: '/messages', search: { new: 'direct' }, replace: true })}
                  onDirectRecipient={({ accountId, destination }) => {
                    if (destination) {
                      void navigate({ to: '/messages/$conversationId', params: { conversationId: destination.id } });
                    } else {
                      void navigate({ to: '/messages', search: { to: accountId } });
                    }
                  }}
                  lookup={lookup}
                  loadMore={list.hasMore ? () => void list.more() : undefined}
                  returns={list.returns}
                  loadingMore={list.loadingMore}
                  createDirect={(account, body) => startRequest(account.accountId, body)}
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
          ) : hasConversations ? (
            <EmptyState title={m.messaging_page_select()} icon={<MessageCircle />} density="compact" />
          ) : null}
        </div>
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
  const [problem, setProblem] = useState<{ kind: 'blocked' | 'unavailable'; requested: boolean } | null>(null);
  if (problem && problem.requested === enabled) setProblem(null);

  async function change(next: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      const outcome = await update(next);
      if (outcome === 'blocked' || outcome === 'unavailable') setProblem({ kind: outcome, requested: next });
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
          {problem.kind === 'blocked'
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
