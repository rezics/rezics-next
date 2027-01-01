import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage } from '../search/visited-pages';
import { ResourceIdentifier } from '../resource-identifier';
import { verifiedShopFile } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { downloadLocalBlob } from '../shell/local-download';
import {
  pendingShopCommand,
  type ShopAdmission,
  type ShopCommand,
  type ShopAttempt,
  type ShopFile,
  type ShopQuote,
  type ShopRequest,
  type ShopResult,
} from './asset-shop';
import { assetAmount } from './amount';
import type { ShopCreatorPicker } from './asset-shop-fields';
import { ShopOffers } from './asset-shop-offers';
import {
  DeliverySource,
  MatchingOrders,
  matchingPurchases,
  PurchaseFilter,
  ShopReceipt,
  SellerReport,
  supportFacts,
} from './asset-shop-orders';
import { ShopSubmissions } from './asset-shop-submissions';
import { ShopSubscriptions } from './asset-shop-subscriptions';
import { EconomyLink, EconomyNotice, EconomySection } from './frame';

const views = {
  browse: m.economy_open_listings,
  purchases: m.economy_shop_purchases,
  subscriptions: m.economy_membership_title,
  listings: m.economy_shop_listings,
  sales: m.economy_shop_sales,
  submissions: m.economy_shop_submissions,
};
type View = keyof typeof views;
function seller(view: View) {
  return view === 'sales' || view === 'listings';
}
function reviewFacts(command: ShopCommand, result: ShopResult | undefined, quote: ShopQuote | null) {
  if (result?.kind === 'subscriptions') {
    const { assetId, scale, plans, subscriptions } = result.page;
    const selected =
      command.kind === 'subscribe'
        ? plans.find((row) => row.plan.id === command.planId)
        : 'subscriptionId' in command
          ? subscriptions.find((row) => row.subscriptionId === command.subscriptionId)
          : null;
    if (!selected) return;
    return {
      assetId,
      scale,
      title: selected.plan.title,
      ...(command.kind === 'subscribe' || command.kind === 'renew' ? { total: selected.plan.price } : {}),
    };
  }
  if (result?.kind !== 'page') return;
  const { assetId, scale, offers, orders } = result.page;
  if (command.kind === 'checkout' && quote?.assetId === assetId && quote.quote === command.quote) {
    return {
      assetId,
      scale,
      title: command.ids.map((id) => offers.find((row) => row.id === id)?.title ?? id).join(', '),
      total: quote.total,
    };
  }
  const title =
    command.kind === 'listing'
      ? offers.find((row) => row.id === command.id)?.title
      : 'orderId' in command
        ? orders.find((row) => row.orderId === command.orderId)?.offer.title
        : null;
  return title ? { title, assetId, scale } : undefined;
}

function commandSummary(command: ShopAttempt, locale: string) {
  const display = command.display;
  const title = display?.title;
  const amount = (units: string) =>
    display ? assetAmount(locale, display, units) : m.economy_shop_retry_units({ amount: units });
  const total = display?.total ? [amount(display.total)] : [];
  const reference = (id: string) => <ResourceIdentifier value={id} locale={locale} />;
  switch (command.kind) {
    case 'subscribe':
      return [
        m.economy_membership_start(),
        title ?? command.planId,
        ...total,
        command.allowRenewal ? m.economy_membership_recurring() : m.economy_membership_once(),
      ];
    case 'renew':
      return [m.economy_membership_renew(), title ?? reference(command.subscriptionId), ...total];
    case 'cancel':
      return [m.economy_membership_cancel(), title ?? reference(command.subscriptionId)];
    case 'claim':
      return [m.economy_membership_keep(), title ?? reference(command.subscriptionId), command.offerId];
    case 'checkout':
      return [
        m.economy_confirm_purchase(),
        title ?? command.ids.join(', '),
        ...total,
        ...(command.code ? [command.code] : []),
      ];
    case 'support':
      return [
        m.economy_shop_help(),
        title ?? reference(command.orderId),
        ...supportFacts(command.issue, command.diagnostic),
      ];
    case 'refund':
      return [m.economy_shop_review_refund(), title ?? reference(command.orderId)];
    case 'settle':
      return [m.economy_shop_settle(), title ?? reference(command.orderId)];
    case 'listing':
      return [
        command.active ? m.economy_list_item() : m.economy_cancel_listing(),
        title ?? command.id,
        amount(command.price),
        ...(command.sale
          ? [`−${command.sale.bps / 100}%`, command.sale.startsAt, command.sale.endsAt]
          : command.sale === null
            ? [m.economy_shop_stop_sale()]
            : []),
      ];
    case 'credit':
      return [m.economy_shop_issue(), title ?? reference(command.orderId), amount(command.units)];
  }
}
function canRetry(admission: ShopAdmission, command: ShopCommand) {
  switch (command.kind) {
    case 'subscribe':
    case 'renew':
    case 'claim':
    case 'cancel':
      return admission.subscriptions && admission.subscribe;
    case 'checkout':
      return admission.browse && admission.buy;
    case 'support':
    case 'refund':
    case 'settle':
      return admission.browse && admission.decide;
    case 'listing':
      return admission.sales && admission.listing;
    case 'credit':
      return admission.sales && admission.credit;
  }
}

export function AssetShop({
  AccountPicker,
  admission,
  shopSubject,
  shopOffer,
  shopStamp,
  shopOrder,
  subject,
  locale,
  request,
  stillOwns,
  refreshWallet,
}: ShopCreatorPicker & {
  admission: ShopAdmission;
  shopSubject: string | undefined;
  shopOffer?: string | undefined;
  shopStamp?: string | undefined;
  shopOrder?: string | undefined;
  subject: string;
  locale: string;
  request: (request: ShopRequest, signal: AbortSignal) => Promise<ShopResult>;
  stillOwns: () => boolean;
  refreshWallet: () => void;
}) {
  const visit = useId();
  const storage = pendingShopCommand(subject);
  const [retained, setRetained] = useState(() => storage.read());
  const [orderId, setOrderId] = useState(admission.browse ? shopOrder : undefined);
  const [view, setView] = useState<View | null>(
    orderId ? 'purchases' : shopSubject && admission.browse ? 'browse' : null,
  );
  const [pages, setPages] = useState(() => firstCursorPage());
  const before = pages.at(-1)?.cursor ?? null;
  const [revision, setRevision] = useState(0);
  const [quote, setQuote] = useState<ShopQuote | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [orders, setOrders] = useState<string[]>([]);
  const [purchaseQuery, setPurchaseQuery] = useState('');
  const [opening, setOpening] = useState<string>();
  const purchasesTab = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const selling = view !== null && seller(view);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['economy-asset-shop', visit, subject, selling, view === 'subscriptions', before, orderId, revision],
    queryFn: ({ signal }) =>
      request(
        view === 'subscriptions'
          ? { kind: 'subscriptions', ...(before ? { before } : {}) }
          : { kind: 'page', seller: selling, ...(before ? { before } : {}), ...(orderId ? { orderId } : {}) },
        signal,
      ),
    enabled: view !== null && view !== 'submissions',
    gcTime: 0,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted && view && view !== 'submissions') {
        setOpening(undefined);
        setQuote(null);
        void refetch();
      }
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [view, refetch]);
  function navigate(next: View, destinations = firstCursorPage()) {
    if (!stillOwns()) return;
    setOpening(undefined);
    if (next === 'purchases' && view === 'purchases') purchasesTab.current?.focus();
    else setPurchaseQuery('');
    setOrderId(undefined);
    setView(next);
    setPages(destinations);
    setQuote(null);
    setNotice(null);
    setOrders([]);
  }

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (active.current || !stillOwns()) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setNotice(null);
    setOrders([]);
    try {
      await action(controller.signal);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        setProgress(null);
        status.current?.focus();
      }
    }
  }

  function preview(ids: string[] | null, code?: string) {
    if (!ids) {
      setQuote(null);
      setNotice(null);
      return;
    }
    void run(async (signal) => {
      const result = await request({ kind: 'quote', ids, ...(code ? { code } : {}) }, signal);
      if (result.kind === 'quote') setQuote(result.quote);
      else
        setNotice(
          result.kind === 'conflict' || result.kind === 'rejected'
            ? code
              ? m.economy_shop_code_failed()
              : m.economy_shop_changed()
            : m.economy_unavailable(),
        );
    });
  }

  function submit(input: ShopAttempt) {
    const { display, ...command } = input;
    if ((retained && retained.key !== command.key) || !canRetry(admission, command)) return;
    void run(async (signal) => {
      const facts = display ?? reviewFacts(command, data, quote);
      const attempt = facts ? { ...command, display: facts } : command;
      if (!storage.retain(attempt)) {
        setNotice(m.economy_command_storage());
        return;
      }
      setRetained(attempt);
      const result = await request(command, signal);
      if (result.kind === 'uncertain' || result.kind === 'denied') return;
      storage.accept(command);
      setRetained(null);
      setQuote(null);
      setRevision((n) => n + 1);
      if (result.kind === 'accepted') {
        if (command.kind === 'checkout') navigate('purchases');
        if (
          command.kind === 'subscribe' ||
          command.kind === 'renew' ||
          command.kind === 'cancel' ||
          command.kind === 'claim'
        )
          navigate('subscriptions', command.kind === 'subscribe' ? firstCursorPage() : pages);
        if (command.kind === 'listing') navigate('listings');
        if (command.kind === 'credit' && view !== 'sales') navigate('sales');
        if (
          (command.kind === 'support' || command.kind === 'settle' || command.kind === 'refund') &&
          view !== 'purchases'
        )
          navigate('purchases');
        setOrders(result.orders);
        setNotice(m.economy_command_accepted());
        refreshWallet();
      } else setNotice(result.kind === 'conflict' ? m.economy_shop_changed() : m.economy_command_rejected());
    });
  }

  function download(orderId: string, file: ShopFile, open?: (file: File) => void, offerId?: string) {
    void run(async (signal) => {
      if (open) setOpening(orderId);
      try {
        const blob = await verifiedShopFile(file, async (offset) => {
          setProgress(
            (open ? m.authored_preview_step() + ' · ' + file.name : m.economy_shop_download({ file: file.name })) +
              ' · ' +
              new Intl.NumberFormat(locale, { style: 'percent', roundingMode: 'floor' }).format(offset / file.size),
          );
          const result = await request(
            offerId
              ? { kind: 'benefit', subscriptionId: orderId, offerId, offset, sha256: file.sha256 }
              : { kind: 'file', orderId, offset, sha256: file.sha256 },
            signal,
          );
          if (result.kind !== 'file') throw new Error('File unavailable');
          return result.chunk;
        });
        if (!signal.aborted && stillOwns()) {
          if (open) open(new File([blob], file.name));
          else {
            downloadLocalBlob(blob, file.name);
            setNotice(m.library_export_downloaded());
          }
        }
      } catch {
        setNotice(m.economy_shop_unavailable());
      }
    });
  }

  const page = !isError && data?.kind === 'page' ? data.page : null;
  const history = view === 'sales' || view === 'purchases';
  const receiptIds = page?.orders.map((order) => order.orderId) ?? [];
  const visibleOrders =
    page && view === 'purchases' ? matchingPurchases(page.orders, purchaseQuery, receiptIds) : (page?.orders ?? []);
  return (
    <EconomySection id="wallet-shop" title={m.economy_shop_title()}>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(views) as View[])
          .filter((key) =>
            key === 'subscriptions'
              ? admission.subscriptions
              : key === 'submissions'
                ? admission.submissions
                : seller(key)
                  ? admission.sales
                  : admission.browse,
          )
          .map((key) => (
            <Button
              className="ui-control-sm"
              size="sm"
              key={key}
              ref={key === 'purchases' ? purchasesTab : null}
              aria-pressed={key === view}
              variant={key === view ? 'default' : 'outline'}
              disabled={busy}
              onClick={() => navigate(key)}
            >
              {views[key]()}
            </Button>
          ))}
        {admission.browse && (
          <EconomyLink href={`/${encodeURIComponent(locale)}/library?assets=1`}>
            {m.library_asset_library()}
          </EconomyLink>
        )}
        {view && view !== 'submissions' && (
          <Button
            className="ui-control-sm"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setNotice(null);
              setQuote(null);
              setRevision((n) => n + 1);
            }}
          >
            {m.economy_refresh()}
          </Button>
        )}
      </div>
      <div ref={status} tabIndex={-1} role="status" className="space-y-2 text-sm">
        {busy ? (progress ?? m.economy_sending()) : notice}
        {orders.length > 0 && (
          <div className="flex flex-wrap gap-x-3">
            {orders.map((id) => (
              <ResourceIdentifier key={id} value={id} peers={orders} locale={locale} />
            ))}
          </div>
        )}
        {!busy && retained && (
          <>
            <p>{m.economy_command_uncertain()}</p>
            <div className="flex flex-wrap items-baseline gap-x-3">
              {commandSummary(retained, locale).map((entry, index) => (
                <span key={index}>{entry}</span>
              ))}
            </div>
            {canRetry(admission, retained) && (
              <Button className="ui-control-sm" size="sm" onClick={() => submit(retained)}>
                {m.economy_retry()}
              </Button>
            )}
          </>
        )}
      </div>
      {view === 'submissions' ? (
        <ShopSubmissions
          key={subject}
          AccountPicker={AccountPicker}
          request={request}
          subject={subject}
          locale={locale}
          admission={admission}
        />
      ) : (
        view &&
        (isPending ? (
          <p role="status">{m.economy_loading()}</p>
        ) : !isError && data?.kind === 'subscriptions' ? (
          <div className="space-y-3" inert={busy}>
            <ShopSubscriptions
              page={data.page}
              locale={locale}
              canEdit={admission.subscribe && !retained}
              delivery={admission.benefit}
              first={before === null}
              submit={submit}
              download={(subscriptionId, offerId, file) => download(subscriptionId, file, undefined, offerId)}
            />
            <VisitedPageNavigation
              {...cursorPageNavigation(pages, data.page.next, (target) => navigate('subscriptions', target))}
              locale={locale}
              section={m.economy_membership_title()}
              busy={busy}
            />
          </div>
        ) : page ? (
          <>
            <p className="text-sm text-muted-foreground">{m.economy_shop_test({ asset: page.assetId })}</p>
            <div inert={busy} className="space-y-3">
              {history ? (
                <>
                  {orderId && (
                    <Button className="ui-control-sm" variant="outline" size="sm" onClick={() => navigate('purchases')}>
                      {m.economy_back()} · {m.economy_shop_purchases()}
                    </Button>
                  )}
                  {selling && page.orders.length > 0 && <SellerReport page={page} locale={locale} />}
                  {!selling && (page.orders.length > 1 || purchaseQuery || before || page.next) && (
                    <PurchaseFilter locale={locale} value={purchaseQuery} change={setPurchaseQuery} />
                  )}
                  {visibleOrders.length ? (
                    <ul className="divide-y">
                      {visibleOrders.map((order) => (
                        <ShopReceipt
                          key={order.orderId + ':' + order.revision + ':' + order.downloadable}
                          order={order}
                          offers={page.offers}
                          peers={receiptIds}
                          locale={locale}
                          asset={page.assetId}
                          scale={page.scale}
                          seller={selling}
                          admission={retained ? { ...admission, credit: false, decide: false } : admission}
                          submit={submit}
                          download={download}
                          opening={opening === order.orderId}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p role="status">
                      {!selling && purchaseQuery.trim() ? m.economy_shop_no_match() : m.economy_no_orders()}
                    </p>
                  )}
                  <VisitedPageNavigation
                    {...cursorPageNavigation(pages, page.next, (target) => navigate(view, target))}
                    locale={locale}
                    section={views[view]()}
                    busy={busy}
                  />
                </>
              ) : (
                <ShopOffers
                  key={view + ':' + page.offers.map((offer) => offer.stamp + offer.owned).join(',')}
                  page={page}
                  orderHistory={(offer) => (
                    <>
                      <DeliverySource
                        page={page}
                        offer={offer}
                        locale={locale}
                        admission={admission}
                        download={download}
                      />
                      <MatchingOrders page={page} offer={offer} peers={receiptIds} locale={locale} />
                    </>
                  )}
                  shopSubject={selling ? undefined : shopSubject}
                  shopOffer={selling ? undefined : shopOffer}
                  shopStamp={selling ? undefined : shopStamp}
                  locale={locale}
                  seller={selling}
                  canEdit={!retained && (selling ? admission.listing : admission.buy)}
                  quote={retained ? null : quote}
                  preview={preview}
                  submit={submit}
                />
              )}
            </div>
          </>
        ) : (
          <EconomyNotice kind="unavailable" retry={() => void refetch()} />
        ))
      )}
    </EconomySection>
  );
}
