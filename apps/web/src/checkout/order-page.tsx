import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { NativeTextDisclosure } from '@rezics/ui/native-disclosure';
import { createPurchaseReaderOrigin, purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import { Exposure } from '../kernel/exposure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { CurrentEntitlement, OrderPageData, Settlement } from './order';
import { CoverSources } from '../shell/cover-credit';
import { SubjectCover } from './subject-cover';
import { useBuyerCurrentOrigin, type BuyerCurrentOrigin } from './buyer-current-origin';
import { BenefitDetails, BenefitReader } from './benefit-details';
import { OrderAccessRecovery } from './order-access-recovery';
import { BuyerLink, BuyerRecord } from './buyer-layout';
import { ReceiptAmounts } from './purchase-summary';
import {
  createReconciliationRequest,
  requestOrderReconciliation,
  type ReconciliationSender,
  type ReconciliationPhase,
} from './order-reconcile';

const recheckMs = 2_000;
// The first read is the page loader. Fifteen further reads reach the 16-read cap at 30 seconds.
const recheckLimit = 15;
const openSettlement = new Set<Settlement>(['pending', 'unknown']);

/** Status polling updates settlement only; current access needs a fresh page read. */
export function applyOrderStatus(order: OrderPageData, settlement: Settlement, offerId: string): OrderPageData {
  if (order.offerId !== offerId || order.settlement === settlement) return order;
  // Paid settlement is historical. A contradictory status can invalidate access, never erase the receipt.
  return {
    ...order,
    settlement: order.settlement === 'paid' ? 'paid' : settlement,
    entitlement: { kind: 'refresh' },
    canUseBenefit: false,
  };
}

function entitlementLabel(entitlement: CurrentEntitlement): string {
  if (entitlement.kind === 'current')
    return entitlement.active ? m.order_entitlement_active() : m.order_entitlement_revoked();
  if (entitlement.kind === 'none') return m.orders_entitlement_none();
  if (entitlement.kind === 'refresh') return m.order_entitlement_refresh();
  return m.order_entitlement_unavailable();
}

type OrderPageProps = {
  order: OrderPageData;
  history?: PurchaseHistoryPosition | undefined;
  checkout?: 'canceled' | 'success';
  /** Component stories substitute only this operation's contract-shaped response. */
  reconcile?: ReconciliationSender;
};

export function OrderPage(props: OrderPageProps) {
  const locale = getLocale();
  const address = JSON.stringify([props.order.id, props.order.offerId, locale]);
  const session = useBuyerCurrentOrigin(
    'order.get',
    JSON.stringify([address, props.order.canReconcile === true]),
    address,
  );
  const benefit = useBuyerCurrentOrigin('entitlement.get', address);
  // Keep the bound across viewer, admission and address ABA, including revisiting an order.
  const budgets = useRef(new Map<string, { polls: { current: number }; accepted: boolean }>());
  let budget = budgets.current.get(props.order.id);
  if (!budget) {
    budget = { polls: { current: 0 }, accepted: false };
    budgets.current.set(props.order.id, budget);
  }
  return (
    <OrderReceipt key={props.order.id} {...props} locale={locale} session={session} benefit={benefit} budget={budget} />
  );
}

function OrderReceipt(
  props: OrderPageProps & {
    locale: string;
    session: ReturnType<typeof useBuyerCurrentOrigin>;
    benefit: ReturnType<typeof useBuyerCurrentOrigin>;
    budget: { polls: { current: number }; accepted: boolean };
  },
) {
  const { locale, session, benefit, budget } = props;
  // Keep the loader identity and its status updates in one queue. React may replay a pending
  // poll after a synchronous loader replacement, even when the order ID did not change.
  const [receipt, setReceipt] = useState({ loaded: props.order, order: props.order });
  if (receipt.loaded !== props.order) setReceipt({ loaded: props.order, order: props.order });
  const { order } = receipt;
  const setOrder = useCallback<Dispatch<SetStateAction<OrderPageData>>>(
    (update) => {
      setReceipt((current) => {
        if (current.loaded !== props.order) return current;
        const next = typeof update === 'function' ? update(current.order) : update;
        return next === current.order ? current : { ...current, order: next };
      });
    },
    [props.order],
  );
  // The loaded access result can belong to its first actual viewer only. Re-admission or viewer ABA
  // needs a fresh page result before it can advertise protected use again; history remains a receipt.
  const [access, setAccess] = useState(() => ({
    loaded: props.order,
    origin: benefit.origin.isCurrent() ? benefit.origin : null,
  }));
  let accessOrigin = access.origin;
  if (access.loaded !== props.order || (!access.origin && benefit.origin.isCurrent())) {
    accessOrigin = benefit.origin.isCurrent() ? benefit.origin : null;
    setAccess({ loaded: props.order, origin: accessOrigin });
  }
  const [gaveUp, setGaveUp] = useState(budget.polls.current >= recheckLimit);
  // The command belongs to the viewer/address, independently of each admission read.
  const newCommand = () => ({
    operation: null as ReturnType<typeof createReconciliationRequest> | null,
    owner: session.intent,
    phase: (budget.accepted ? 'queued' : 'ready') as ReconciliationPhase,
  });
  const [enrolled, setEnrolled] = useState(() => ({ owner: session.intent, command: newCommand() }));
  let command = enrolled.command;
  if (enrolled.owner !== session.intent) {
    command = newCommand();
    setEnrolled({ owner: session.intent, command });
  }
  return (
    <OrderLifetime
      key={session.origin.id}
      {...props}
      locale={locale}
      order={order}
      setOrder={setOrder}
      gaveUp={gaveUp}
      setGaveUp={setGaveUp}
      origin={session.origin}
      benefitOrigin={accessOrigin}
      canUseBenefit={!benefit.hydrated || accessOrigin?.isCurrent() === true}
      hydrated={session.hydrated}
      canReadOrder={session.admitted}
      signedIn={session.state === 'signed-in' && !!session.subject}
      csrfToken={session.csrfToken}
      polls={budget.polls}
      enqueue={budget}
      command={command}
    />
  );
}

function OrderLifetime({
  order: initial,
  locale,
  setOrder,
  gaveUp,
  setGaveUp,
  checkout,
  history = {},
  reconcile,
  canReadOrder,
  hydrated,
  signedIn,
  csrfToken,
  polls,
  origin,
  benefitOrigin,
  canUseBenefit,
  enqueue,
  command,
}: OrderPageProps & {
  locale: string;
  setOrder: Dispatch<SetStateAction<OrderPageData>>;
  gaveUp: boolean;
  setGaveUp: Dispatch<SetStateAction<boolean>>;
  canReadOrder: boolean;
  hydrated: boolean;
  signedIn: boolean;
  csrfToken: string | null;
  polls: { current: number };
  origin: BuyerCurrentOrigin;
  benefitOrigin: BuyerCurrentOrigin | null;
  canUseBenefit: boolean;
  enqueue: { accepted: boolean };
  command: {
    operation: ReturnType<typeof createReconciliationRequest> | null;
    owner: BuyerCurrentOrigin;
    phase: ReconciliationPhase;
  };
}) {
  const order = initial;
  const router = useRouter();
  const openPurchaseReader = (editionId: string, href: string) => {
    if (!origin.isCurrent() || !benefitOrigin?.isCurrent()) return false;
    const purchaseOrigin = createPurchaseReaderOrigin({
      kind: 'order',
      recordId: order.id,
      editionId,
      locale,
      history,
      viewer: {
        current: origin.isCurrent(),
        subject: origin.observed.subject,
        readId: origin.observed.readId,
      },
    });
    if (!purchaseOrigin) return false;
    void router.navigate({ href, state: { purchaseOrigin } as never });
    return true;
  };
  const [reconciliation, setReconciliation] = useState<ReconciliationPhase>(() =>
    enqueue.accepted ? 'queued' : command.phase === 'refreshing' ? 'retry' : command.phase,
  );
  const [refreshQueued, setRefreshQueued] = useState(enqueue.accepted);
  const phase = useRef<ReconciliationPhase>(reconciliation);
  const lifetime = useRef({ active: false });
  useLayoutEffect(() => {
    const episode = { active: true };
    lifetime.current = episode;
    return () => {
      episode.active = false;
    };
  }, []);
  const current = () => lifetime.current.active && origin.isCurrent();
  async function checkStatus() {
    if (
      !current() ||
      !canReadOrder ||
      !initial.canReconcile ||
      !signedIn ||
      !command.owner.isObserved() ||
      enqueue.accepted ||
      ['refreshing', 'queued', 'denied', 'conflict'].includes(phase.current)
    )
      return;
    if (!command.operation) {
      const token = origin.credential();
      if (!token) return;
      // The sender and explicit credential belong to this deliberate intent, including every retry.
      const send: ReconciliationSender =
        reconcile ?? ((intent) => requestOrderReconciliation({ data: intent, headers: { 'X-CSRF-Token': token } }));
      command.operation = createReconciliationRequest(initial.id, send);
    }
    command.phase = phase.current = 'refreshing';
    setReconciliation('refreshing');
    const result = await command.operation(() => current() && command.owner.isObserved());
    if (!current()) return;
    command.phase = phase.current = result?.kind ?? 'retry';
    setReconciliation(phase.current);
    if (result?.kind === 'queued') {
      enqueue.accepted = true;
      // Reconciliation enqueue is not settlement or current-access evidence.
      setRefreshQueued(true);
    }
  }
  const shouldPoll =
    signedIn && canReadOrder && (refreshQueued || (checkout !== 'canceled' && openSettlement.has(order.settlement)));
  useEffect(() => {
    if (!shouldPoll) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      controller.abort();
    };
    const release = origin.onRetire(stop);
    const recheck = () => {
      if (stopped || !current()) return;
      if (polls.current >= recheckLimit) {
        setGaveUp(true);
        return;
      }
      timer = setTimeout(async () => {
        if (stopped || !current()) return;
        polls.current += 1;
        try {
          const response = await fetch(`/orders/${order.id}/status`, {
            headers: { accept: 'application/json' },
            cache: 'no-store',
            redirect: 'manual',
            signal: controller.signal,
          });
          if (stopped || !current()) return;
          if (response.ok) {
            const body: unknown = await response.json();
            if (stopped || !current()) return;
            if (
              body &&
              typeof body === 'object' &&
              !Array.isArray(body) &&
              'id' in body &&
              body.id === order.id &&
              'offerId' in body &&
              body.offerId === order.offerId &&
              'settlement' in body &&
              (body.settlement === 'paid' ||
                body.settlement === 'failed' ||
                body.settlement === 'pending' ||
                body.settlement === 'unknown')
            ) {
              const settlement = body.settlement;
              setOrder((value) => (current() ? applyOrderStatus(value, settlement, order.offerId) : value));
              if (!refreshQueued && !openSettlement.has(settlement)) return;
            }
          }
        } catch {}
        recheck();
      }, recheckMs);
    };
    recheck();
    return () => {
      release();
      stop();
    };
  }, [shouldPoll, order.id, order.offerId, refreshQueued, origin, setOrder]);

  const pending = openSettlement.has(order.settlement);
  const canceled = checkout === 'canceled' && order.settlement !== 'paid';
  const confirming = pending && !canceled;
  const paid = order.settlement === 'paid';
  const canRetryAccess =
    paid && order.entitlement.kind === 'unavailable' && !!order.entitlementId && order.benefit?.kind === 'mapped';
  const heading =
    gaveUp && confirming && order.settlement === 'pending'
      ? m.order_still_processing()
      : orderHeading(order.settlement, canceled);
  const offerHref = `/${locale}/offers/${order.offerId}`;
  return (
    <BuyerRecord
      id="order-heading"
      heading={heading}
      back={
        <Exposure operation="order.list">
          <BuyerLink back href={purchaseHistoryHref(locale, 'orders', history)}>
            {m.nav_orders()}
          </BuyerLink>
        </Exposure>
      }
      sources={<CoverSources cover={order.subject.cover} locale={locale} />}
      supporting={
        paid && (
          <>
            {order.benefit && <BenefitDetails benefit={order.benefit} creatorName={order.creatorName} />}
            <div className="flex flex-wrap gap-x-5">
              <BuyerLink href={`/${locale}/library`}>{m.order_open_library()}</BuyerLink>
              <BuyerLink href={offerHref}>{m.order_back()}</BuyerLink>
            </div>
          </>
        )
      }
      history={<ReceiptAmounts order={order} locale={locale} />}
    >
      <div className="flex min-w-0 items-start gap-4">
        <SubjectCover data={order.subject} />
        <div className="min-w-0 space-y-1.5">
          <ReceiptTitle title={order.title} primary />
          <p className="text-xs text-muted-foreground">
            {m.order_reference()} <span className="font-mono">{shortenIdentifier(order.id)}</span>
          </p>
          {order.subject.subject.title !== order.title && <ReceiptTitle title={order.subject.subject.title} />}
          <dl className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
            <dt className="text-muted-foreground">{m.order_ordered_at()}</dt>
            <dd className="min-w-0 break-words">
              <time dateTime={order.createdAt}>
                {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
                  new Date(order.createdAt),
                )}
              </time>
            </dd>
          </dl>
          {order.subject.href && <BuyerLink href={order.subject.href}>{m.order_open_subject()}</BuyerLink>}
        </div>
      </div>
      {confirming && !gaveUp && (
        <p role="status" className="max-w-prose leading-relaxed">
          {m.order_confirming()}
        </p>
      )}
      {(canceled || order.settlement === 'failed') && (
        <div className="space-y-3">
          {!canceled && <p role="status">{m.order_failed_detail()}</p>}
          <a href={offerHref} className={buttonVariants({ className: 'ui-control' })}>
            {m.order_back()}
          </a>
        </div>
      )}
      <section className="min-w-0 space-y-3 border-t pt-4" aria-labelledby="current-access-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="current-access-heading" className="font-semibold">
            {m.order_current_access()}
          </h2>
          <p role="status" className="text-sm">
            {entitlementLabel(order.entitlement)}
          </p>
        </div>
        {canRetryAccess && (
          <OrderAccessRecovery
            key={`${origin.id}:${benefitOrigin?.id ?? 'retired'}`}
            order={order}
            locale={locale}
            origin={origin}
            benefitOrigin={benefitOrigin}
            enabled={hydrated && canReadOrder && signedIn}
            setOrder={setOrder}
          />
        )}

        {((gaveUp && pending) ||
          (reconciliation === 'queued' && !canRetryAccess) ||
          order.entitlement.kind === 'refresh' ||
          (paid && order.entitlement.kind === 'unavailable' && !canRetryAccess)) && (
          <Button
            variant="outline"
            className="ui-control w-full sm:w-auto"
            disabled={!canReadOrder || !signedIn}
            onClick={() => {
              if (current()) window.location.reload();
            }}
          >
            {m.order_refresh()}
          </Button>
        )}
        {paid && order.benefit?.kind === 'mapped' ? (
          <div
            onClickCapture={(event) => {
              if (!origin.isCurrent() || !benefitOrigin?.isCurrent()) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            <BenefitReader
              viewerId={benefitOrigin?.observed.subject}
              benefit={order.benefit}
              locale={locale}
              active={
                canUseBenefit &&
                (!hydrated || benefitOrigin?.isCurrent() === true) &&
                order.canUseBenefit === true &&
                order.entitlement.kind === 'current' &&
                order.entitlement.active
              }
              onOpenReader={openPurchaseReader}
            />
          </div>
        ) : null}

        {order.entitlementId && (
          <BuyerLink
            href={purchaseHistoryHref(locale, `entitlements/${encodeURIComponent(order.entitlementId)}`, history)}
          >
            {m.entitlements_detail_heading()}
          </BuyerLink>
        )}
      </section>
      {initial.canReconcile && signedIn && canReadOrder && (
        <section className="space-y-3" aria-label={m.order_reconcile_action()}>
          <Button
            variant="outline"
            className="ui-control w-full sm:w-auto"
            disabled={
              (!command.operation && !csrfToken) ||
              ['refreshing', 'queued', 'denied', 'conflict'].includes(reconciliation)
            }
            onClick={() => void checkStatus()}
          >
            {reconciliation === 'refreshing'
              ? m.order_reconcile_refreshing()
              : reconciliation === 'retry' || reconciliation === 'unavailable'
                ? m.order_reconcile_retry()
                : m.order_reconcile_action()}
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {reconciliation === 'queued'
              ? m.order_reconcile_queued()
              : reconciliation === 'unavailable'
                ? m.order_reconcile_unavailable()
                : reconciliation === 'retry'
                  ? m.order_reconcile_error()
                  : reconciliation === 'denied' || reconciliation === 'conflict'
                    ? m.order_reconcile_denied()
                    : m.order_reconcile_hint()}
          </p>
        </section>
      )}
    </BuyerRecord>
  );
}

export function orderHeading(settlement: Settlement, canceled: boolean) {
  if (settlement === 'paid') return m.order_paid();
  if (canceled) return m.order_canceled();
  if (settlement === 'unknown') return m.rw_buyer_payment_unknown();
  return settlement === 'pending' ? m.order_pending() : m.order_failed();
}

function ReceiptTitle({ title, primary }: { title: string; primary?: boolean }) {
  const style = primary ? 'text-xl font-semibold leading-snug' : 'text-sm text-muted-foreground';
  return title.length > 140 ? (
    <NativeTextDisclosure
      moreLabel={m.literary_reader_read_more()}
      lessLabel={m.literary_reader_show_less()}
      preview={<p className={`line-clamp-3 ${style}`}>{title}</p>}
    >
      <p className={style}>{title}</p>
    </NativeTextDisclosure>
  ) : (
    <p className={style}>{title}</p>
  );
}
