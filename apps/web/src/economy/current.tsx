import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { economyHref, walletFundingHref, type EconomyDestination, type MarketSearch } from './address';
import type { ShopCreatorPicker } from './asset-shop-fields';
import { AssetShop } from './asset-shop-view';
import { AuctionView } from './auctions';
import { readCommand } from './commands';
import { type EconomyPreview, EconomyFrame, EconomyLink, EconomyNotice } from './frame';
import { Giveaways } from './giveaways/view';
import { InventoryView } from './inventory';
import { ItemView } from './items';
import { PredictionView } from './prediction';
import { SellerItemView } from './seller-item';
import {
  accessAssetShop,
  accessGiveaway,
  commitEconomyCommand,
  readEconomyFundingIntent,
  readEconomyPage,
  readEconomySpotSettlements,
  readEconomyAuctionStatus,
  readEconomyListingRelease,
  readEconomyTradeStatus,
  readEconomyTransferRecipient,
} from './server';
import { SpotView } from './spot';
import type { SubmitEconomyCommand } from './spot-order-form';
import { WalletView, walletSectionIds } from './wallet';
import { WalletFunding } from './wallet-funding';
import { WalletTransferForm } from './wallet-transfer';

type Wallet = Extract<EconomyDestination, { kind: 'wallet' }>;
type EconomyView =
  | ({ destination: Wallet } & ShopCreatorPicker)
  | { destination: Exclude<EconomyDestination, Wallet>; AccountPicker?: never };

export function EconomyCurrent({
  AccountPicker,
  destination,
  locale,
  navigateMarket,
}: EconomyView & {
  locale: string;
  navigateMarket?: (search: MarketSearch, hash?: 'market-sell', preview?: EconomyPreview) => void;
}) {
  const client = useQueryClient();
  const preview = useLocation({ select: (location) => location.state.economyPreview });
  const fragment = useLocation({ select: (location) => location.hash });
  const session = useSession();
  const owner = browserObservation(client);
  const current = useSyncExternalStore(owner.subscribe, owner.getSnapshot, owner.getServerSnapshot);
  const observation = current.state === 'signed-in' ? current.observation : null;
  const visit = useId();
  const href = economyHref(locale, destination);
  const mounted = useRef<string | null>(null);
  useLayoutEffect(() => {
    mounted.current = href;
    return () => {
      mounted.current = null;
    };
  }, [href]);

  const queryKey = ['economy', visit, observation?.subject, observation?.id, href];
  const page = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      readEconomyPage({ data: { subject: observation!.subject, locale, address: destination }, signal }),
    enabled: observation !== null && typeof window !== 'undefined',
    gcTime: 0,
    staleTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchOnReconnect: 'always',
  });

  const requested = destination.kind === 'market' ? (destination.search.panel ?? 'spot') : destination.kind;
  const { refetch } = page;
  const [manualRead, setManualRead] = useState<string>();
  useLoadingFeedback(manualRead === href && page.isFetching);
  const refresh = () => void refetch();
  function refreshPage() {
    if (page.isFetching) return;
    setManualRead(href);
    void refetch().finally(() => setManualRead(undefined));
  }
  useEffect(() => {
    if (!observation) return;
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void refetch({ cancelRefetch: false });
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [observation, refetch]);
  const failure =
    session.state === 'signed-out'
      ? 'denied'
      : session.state === 'unavailable'
        ? 'unavailable'
        : !observation || page.isPending
          ? 'loading'
          : page.data?.kind === 'denied' || page.data?.kind === 'missing' || page.data?.kind === 'unavailable'
            ? page.data.kind
            : page.isError || !page.data
              ? 'unavailable'
              : null;
  const data = page.data;
  const focusedAddress = useRef<string | null>(null);
  useEffect(() => {
    const search = destination.kind === 'market' ? destination.search : null;
    const target =
      fragment ||
      (search?.receipt
        ? 'market-receipt'
        : search?.auction
          ? 'market-auction'
          : search?.order
            ? 'market-order'
            : search?.item
              ? 'market-sell'
              : '');
    const address = `${href}#${target}`;
    if (focusedAddress.current === address || failure) return;
    focusedAddress.current = address;
    if (!target || !data || !('admission' in data)) return;
    const heading = document.getElementById(target);
    if (
      data.kind === 'wallet'
        ? !walletSectionIds.some((section) => section === target)
        : !heading?.hasAttribute('data-economy-heading')
    )
      return;
    heading?.focus({ preventScroll: true });
    heading?.closest('section')?.scrollIntoView({ block: 'start' });
  }, [data, destination, failure, fragment, href]);

  if (failure || !observation || !data || !('admission' in data)) {
    const restart = economyHref(
      locale,
      destination.kind !== 'market'
        ? { kind: destination.kind, search: {} }
        : { kind: 'market', search: requested === 'items' || requested === 'auctions' ? { panel: requested } : {} },
    );

    return (
      <EconomyFrame current={requested} locale={locale}>
        {failure === 'loading' ? (
          <>
            <div className="[@media(scripting:none)]:hidden">
              <EconomyNotice kind="loading" />
            </div>
            <noscript>
              <p>{m.rw_economy_script_required()}</p>
              <EconomyLink href={`/${locale}/settings#account`}>{m.payment_methods_back()}</EconomyLink>
            </noscript>
          </>
        ) : (
          <EconomyNotice
            kind={failure ?? 'unavailable'}
            message={requested === 'inventory' && failure === 'denied' ? m.economy_inventory_denied() : undefined}
            retry={observation ? refreshPage : undefined}
            restart={restart}
          />
        )}
      </EconomyFrame>
    );
  }

  const stillOwns = () => {
    const live = owner.getSnapshot();
    return mounted.current === href && live.state === 'signed-in' && live.observation === observation;
  };
  function withdrawAccess() {
    // Retire the private render before any older read can complete.
    void client.cancelQueries({ queryKey, exact: true });
    client.setQueryData(queryKey, { kind: 'denied' });
  }
  async function observeReceipt<T extends { kind: string }>(
    signal: AbortSignal,
    read: () => Promise<T>,
  ): Promise<T | { kind: 'changed' }> {
    const active = () => {
      const state = client.getQueryState(queryKey);
      return (
        !signal.aborted &&
        stillOwns() &&
        !!state &&
        state.dataUpdatedAt === page.dataUpdatedAt &&
        state.fetchStatus === 'idle' &&
        state.data === data
      );
    };
    if (!active()) return { kind: 'changed' };
    const result = await read();
    if (!active()) return { kind: 'changed' };
    if (result.kind === 'denied') withdrawAccess();
    if (result.kind === 'missing') client.setQueryData(queryKey, { kind: 'missing' });
    return result;
  }
  const submit: SubmitEconomyCommand = async (command) => {
    if (!stillOwns() || !session.csrfToken) return { kind: 'denied' };
    try {
      const input = readCommand(command);
      if (!input) return { kind: 'rejected' };
      const result = await commitEconomyCommand({
        data: { subject: observation.subject, locale, command: input },
        headers: { 'X-CSRF-Token': session.csrfToken },
      });
      if (!stillOwns()) return { kind: 'denied' };
      if (result.kind === 'denied' && !result.transferUnavailable) {
        withdrawAccess();
        refresh();
      }
      return result;
    } catch {
      return { kind: 'uncertain' };
    }
  };
  const readSellerItem = (item?: string, cancelledListing?: string, copy?: EconomyPreview) => {
    if (!stillOwns() || destination.kind !== 'market' || !navigateMarket) return;
    const {
      cancelledListing: prior,
      item: selected,
      assets: _assets,
      receipt: _receipt,
      ...search
    } = destination.search;
    if (search.panel === 'items' && selected === item && prior === cancelledListing) {
      focusedAddress.current = null;
      refresh();
      return;
    }
    navigateMarket(
      { ...search, panel: 'items', ...(item ? { item } : {}), ...(cancelledListing ? { cancelledListing } : {}) },
      'market-sell',
      copy,
    );
  };
  const walletActions =
    data.kind === 'wallet' && destination.kind === 'wallet' && !destination.search.transaction
      ? {
          shop: data.admission.shop && session.csrfToken && AccountPicker && (
            <AssetShop
              key={JSON.stringify([
                observation.id,
                data.admission.shop,
                destination.search.shopSubject,
                destination.search.shopOffer,
                destination.search.shopStamp,
                destination.search.shopOrder,
              ])}
              AccountPicker={AccountPicker}
              admission={data.admission.shop}
              shopSubject={destination.search.shopSubject}
              shopOffer={destination.search.shopOffer}
              shopStamp={destination.search.shopStamp}
              shopOrder={destination.search.shopOrder}
              subject={observation.subject}
              locale={locale}
              stillOwns={stillOwns}
              refreshWallet={refresh}
              request={async (request, signal) => {
                if (!stillOwns() || signal.aborted || !session.csrfToken) return { kind: 'denied' };
                try {
                  const result = await accessAssetShop({
                    data: { subject: observation.subject, locale, request },
                    headers: { 'X-CSRF-Token': session.csrfToken },
                    signal,
                  });
                  if (!stillOwns() || signal.aborted) return { kind: 'denied' };
                  if (result.kind === 'denied') {
                    withdrawAccess();
                    refresh();
                  }
                  return result;
                } catch {
                  return { kind: 'key' in request ? 'uncertain' : 'unavailable' };
                }
              }}
            />
          ),
          transfer: data.admission.transfer && session.csrfToken && data.data.balance?.asset.transferable && (
            <WalletTransferForm
              key={`${observation.subject}:${data.data.balance.asset.id}`}
              balance={data.data.balance}
              subject={observation.subject}
              locale={locale}
              after={destination.search.after}
              lookupRecipient={async (handle) => {
                if (!stillOwns()) return { kind: 'denied' };
                const result = await readEconomyTransferRecipient({
                  data: { subject: observation.subject, locale, handle },
                });
                if (!stillOwns()) return { kind: 'denied' };
                if (result.kind === 'denied') withdrawAccess();
                return result;
              }}
              submit={submit}
            />
          ),
          funding: data.admission.testFunding &&
            data.data.funding &&
            (destination.search.intent || (session.csrfToken && data.admission.beginTestFunding)) && (
              <WalletFunding
                key={`${observation.subject}:${data.data.funding.id}:${destination.search.intent ?? ''}`}
                asset={data.data.funding}
                subject={observation.subject}
                locale={locale}
                intentId={destination.search.intent}
                canSubmit={!!session.csrfToken && !!data.admission.beginTestFunding}
                submit={submit}
                readIntent={async (intentId, signal) => {
                  if (signal.aborted || !stillOwns()) return { kind: 'denied' };
                  const result = await readEconomyFundingIntent({
                    data: { subject: observation.subject, locale, intentId },
                    signal,
                  });
                  if (!stillOwns()) return { kind: 'denied' };
                  if (result.kind === 'denied') withdrawAccess();
                  return result;
                }}
                openIntent={(intent) => {
                  if (stillOwns()) window.location.assign(walletFundingHref(locale, destination.search, intent));
                }}
                newIntentHref={walletFundingHref(locale, destination.search)}
                onSettled={refresh}
              />
            ),
        }
      : {};

  return (
    <EconomyFrame
      key={JSON.stringify([observation.id, href])}
      current={data.kind}
      preview={preview}
      admission={data.admission}
      locale={locale}
      selected={
        destination.kind !== 'inventory' &&
        destination.kind !== 'giveaways' &&
        Object.keys(destination.search).some((key) => key !== 'panel')
      }
      refresh={refreshPage}
      refreshing={page.isFetching}
    >
      {data.kind === 'giveaways' && destination.kind === 'giveaways' && data.admission.giveaways && (
        <Giveaways
          page={data.data}
          observedAt={page.dataUpdatedAt}
          host={data.host}
          search={destination.search}
          subject={observation.subject}
          locale={locale}
          admission={data.admission.giveaways}
          observe={async (signal) => {
            if (!session.csrfToken) return false;
            const readSignal = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
            const current = await observeReceipt(readSignal, () =>
              readEconomyPage({
                data: {
                  subject: observation.subject,
                  locale,
                  address: {
                    kind: 'giveaways',
                    search: { ...(data.host && { view: 'host' }), ...(data.after && { after: data.after }) },
                  },
                  giveawayHost: data.host,
                },
                headers: { 'X-CSRF-Token': session.csrfToken! },
                signal: readSignal,
              }),
            ).catch(() => null);
            if (
              current?.kind !== 'giveaways' ||
              current.host !== data.host ||
              current.after !== data.after ||
              !stillOwns() ||
              readSignal.aborted
            )
              return false;
            client.setQueryData(queryKey, current);
            return true;
          }}
          stillOwns={stillOwns}
          canSubmit={!!session.csrfToken}
          request={async (request, signal) => {
            if (!stillOwns() || signal.aborted || !session.csrfToken) return { kind: 'denied' };
            const result = await accessGiveaway({
              data: { subject: observation.subject, locale, request },
              headers: { 'X-CSRF-Token': session.csrfToken },
              signal,
            });
            if (!stillOwns() || signal.aborted) return { kind: 'denied' };
            if (result.kind === 'denied') withdrawAccess();
            return result;
          }}
        />
      )}
      {data.kind === 'inventory' && destination.kind === 'inventory' && (
        <InventoryView
          data={data.data}
          search={destination.search}
          admission={data.admission}
          locale={locale}
          retry={refreshPage}
          canSubmit={!!session.csrfToken}
        />
      )}
      {data.kind === 'wallet' && destination.kind === 'wallet' && (
        <WalletView
          data={data.data}
          search={destination.search}
          locale={locale}
          {...walletActions}
          retry={refreshPage}
          readForExport={async (signal) => {
            if (signal.aborted || !stillOwns()) return null;
            const current = await readEconomyPage({
              data: { subject: observation.subject, locale, address: destination },
              signal,
            });
            if (signal.aborted || !stillOwns()) return null;
            if (current.kind === 'denied') withdrawAccess();
            return current.kind === 'wallet' ? current.data : null;
          }}
        />
      )}
      {data.kind === 'spot' && destination.kind === 'market' && (
        <SpotView
          data={data.data}
          search={destination.search}
          locale={locale}
          subject={observation.subject}
          admission={{
            ...data.admission,
            place: !!session.csrfToken && data.admission.place,
            cancel: !!session.csrfToken && data.admission.cancel,
          }}
          submit={submit}
          refresh={refresh}
          readAt={page.dataUpdatedAt}
          readSettlements={
            page.isFetching
              ? undefined
              : (visit, signal) =>
                  observeReceipt(signal, () =>
                    readEconomySpotSettlements({ data: { subject: observation.subject, locale, ...visit }, signal }),
                  )
          }
          readAccepted={(instrument, order) => {
            if (stillOwns())
              window.location.assign(economyHref(locale, { kind: 'market', search: { instrument, order } }));
          }}
        />
      )}
      {data.kind === 'prediction' && (
        <PredictionView
          market={data.data}
          locale={locale}
          subject={observation.subject}
          canReadWallet={data.admission.wallet}
          {...(session.csrfToken && data.admission.placePrediction ? { submit } : {})}
          refresh={refresh}
        />
      )}
      {data.kind === 'auctions' && destination.kind === 'market' && navigateMarket && (
        <AuctionView
          readAt={page.dataUpdatedAt}
          readAuction={
            page.isFetching || !data.admission.readAuction
              ? undefined
              : (auctionId, signal) =>
                  observeReceipt(signal, () =>
                    readEconomyAuctionStatus({ data: { subject: observation.subject, locale, auctionId }, signal }),
                  )
          }
          key={`${observation.subject}:${href}`}
          data={data.data}
          search={destination.search}
          locale={locale}
          subject={observation.subject}
          canReadDetails={!!data.admission.readAuction}
          canList={!!session.csrfToken && !!data.admission.listAuction}
          canBid={!!session.csrfToken && !!data.admission.bidAuction}
          canCancel={!!session.csrfToken && !!data.admission.cancelAuction}
          findItem={(item, copy) => {
            if (!stillOwns()) return;
            if (item === destination.search.item) refresh();
            else {
              const { item: _item, auction: _auction, ...search } = destination.search;
              navigateMarket({ ...search, panel: 'auctions', ...(item ? { item } : {}) }, 'market-sell', copy);
            }
          }}
          submit={submit}
          readAccepted={(auction) => {
            if (!stillOwns()) return;
            if (!data.admission.readAuction || auction === destination.search.auction) refresh();
            else {
              const { item: _item, ...search } = destination.search;
              navigateMarket({ ...search, panel: 'auctions', auction }, undefined, preview);
            }
          }}
        />
      )}
      {data.kind === 'items' && destination.kind === 'market' && (
        <ItemView
          readAt={page.dataUpdatedAt}
          readTrade={
            page.isFetching
              ? undefined
              : (tradeId, signal) =>
                  observeReceipt(signal, () =>
                    readEconomyTradeStatus({ data: { subject: observation.subject, locale, tradeId }, signal }),
                  )
          }
          seller={
            data.seller &&
            navigateMarket && (
              <SellerItemView
                key={JSON.stringify([
                  observation.subject,
                  data.admission.listItem,
                  data.admission.cancelListing,
                  destination.search.cancelledListing,
                  data.seller.ownedItem,
                ])}
                search={destination.search}
                data={data.seller}
                locale={locale}
                subject={observation.subject}
                canList={!!session.csrfToken && data.admission.listItem}
                canCancel={!!session.csrfToken && data.admission.cancelListing}
                canPrice={!!data.admission.readPaymentAssets}
                readAt={page.dataUpdatedAt}
                readRelease={
                  page.isFetching || !session.csrfToken
                    ? undefined
                    : (itemId, signal) =>
                        observeReceipt(signal, () =>
                          readEconomyListingRelease({
                            data: { subject: observation.subject, locale, itemId },
                            headers: { 'X-CSRF-Token': session.csrfToken! },
                            signal,
                          }),
                        )
                }
                findItem={(item, copy) => readSellerItem(item, undefined, copy)}
                submit={submit}
                readAccepted={(command, listingId) =>
                  readSellerItem(command.item, command.kind === 'cancel-listing' ? listingId : undefined, preview)
                }
              />
            )
          }
          data={data.data}
          search={destination.search}
          locale={locale}
          subject={observation.subject}
          canBuy={!!session.csrfToken && data.admission.buyItem}
          ownedListingId={
            data.seller?.ownedItem.kind === 'ready' ? (data.seller.ownedItem.item.listing?.listingId ?? null) : null
          }
          submit={submit}
          readAccepted={(receipt) => {
            if (!stillOwns() || !navigateMarket) return;
            if (destination.search.receipt === receipt) refresh();
            else navigateMarket({ ...destination.search, panel: 'items', receipt });
          }}
        />
      )}
    </EconomyFrame>
  );
}
