import { Button } from '@rezics/ui/shadcn/button';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { m } from '../paraglide/messages.js';
import { browserObservation } from '../session/observation';
import { useSession } from '../session/query';
import { economyHref, type EconomyDestination, type MarketSearch } from './address';
import { AuctionView } from './auctions';
import { EconomyFrame, EconomyNotice } from './frame';
import { ItemView } from './items';
import { PredictionView } from './prediction';
import { SellerItemView } from './seller-item';
import {
  commitEconomyCommand,
  readEconomyFundingIntent,
  readEconomyPage,
  readEconomyTransferRecipient,
} from './server';
import { SpotView } from './spot';
import type { SubmitEconomyCommand } from './spot-order-form';
import { WalletView, walletSectionIds } from './wallet';
import { WalletFunding, walletFundingSectionId } from './wallet-funding';
import { WalletTransferForm } from './wallet-transfer';

export function EconomyCurrent({
  destination,
  locale,
  navigateMarket,
}: {
  destination: EconomyDestination;
  locale: string;
  navigateMarket?: (search: MarketSearch) => void;
}) {
  const client = useQueryClient();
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

  const page = useQuery({
    queryKey: ['economy', visit, observation?.subject, observation?.id, href],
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

  const requested = destination.kind === 'wallet' ? 'wallet' : (destination.search.panel ?? 'spot');
  const { refetch } = page;
  const refresh = () => void refetch({ cancelRefetch: false });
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
        : !observation || page.isPending || page.isFetching
          ? 'loading'
          : page.data?.kind === 'denied' || page.data?.kind === 'missing' || page.data?.kind === 'unavailable'
            ? page.data.kind
            : page.isError || !page.data
              ? 'unavailable'
              : null;
  const data = page.data;
  const focusedAddress = useRef<string | null>(null);
  useEffect(() => {
    const address = `${href}#${fragment}`;
    if (focusedAddress.current === address || failure) return;
    focusedAddress.current = address;
    if (data?.kind !== 'wallet' || !walletSectionIds.some((section) => section === fragment)) return;
    const heading = document.getElementById(fragment);
    heading?.focus({ preventScroll: true });
    heading?.closest('section')?.scrollIntoView({ block: 'start' });
  }, [data?.kind, failure, fragment, href]);

  if (failure || !observation || !data || !('admission' in data)) {
    const restart = economyHref(
      locale,
      destination.kind === 'wallet'
        ? { kind: 'wallet', search: {} }
        : { kind: 'market', search: requested === 'items' || requested === 'auctions' ? { panel: requested } : {} },
    );

    return (
      <EconomyFrame current={requested} locale={locale}>
        <EconomyNotice kind={failure ?? 'unavailable'} retry={observation ? refresh : undefined} restart={restart} />
      </EconomyFrame>
    );
  }

  const stillOwns = () => {
    const live = owner.getSnapshot();
    return mounted.current === href && live.state === 'signed-in' && live.observation === observation;
  };
  const submit: SubmitEconomyCommand = async (command) => {
    if (!stillOwns() || !session.csrfToken) return { kind: 'denied' };
    try {
      const result = await commitEconomyCommand({
        data: { subject: observation.subject, locale, command },
        headers: { 'X-CSRF-Token': session.csrfToken },
      });
      if (!stillOwns()) return { kind: 'denied' };
      if (result.kind === 'denied') refresh();
      return result;
    } catch {
      return { kind: 'uncertain' };
    }
  };
  const readSellerItem = (item: string, cancelledListing?: string) => {
    if (!stillOwns() || destination.kind !== 'market' || !navigateMarket) return;
    const { cancelledListing: prior, ...search } = destination.search;
    if (search.panel === 'items' && search.item === item && prior === cancelledListing) {
      refresh();
      return;
    }
    navigateMarket({ ...search, panel: 'items', item, ...(cancelledListing ? { cancelledListing } : {}) });
  };
  const walletActions =
    data.kind === 'wallet' && destination.kind === 'wallet' && !destination.search.transaction
      ? {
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
                return stillOwns() ? result : { kind: 'denied' };
              }}
              submit={submit}
            />
          ),
          funding: data.admission.testFunding && data.data.funding && (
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
                if (result.kind === 'denied') refresh();
                return result;
              }}
              openIntent={(intent) => {
                if (stillOwns())
                  window.location.assign(
                    economyHref(locale, { kind: 'wallet', search: { ...destination.search, intent } }) +
                      `#${walletFundingSectionId}`,
                  );
              }}
              newIntentHref={
                economyHref(locale, { kind: 'wallet', search: { ...destination.search, intent: undefined } }) +
                `#${walletFundingSectionId}`
              }
              onSettled={refresh}
            />
          ),
        }
      : {};

  return (
    <EconomyFrame current={data.kind} admission={data.admission} locale={locale}>
      {data.kind !== 'wallet' && (
        <Button size="sm" variant="outline" onClick={refresh}>
          {m.economy_refresh()}
        </Button>
      )}
      {data.kind === 'wallet' && destination.kind === 'wallet' && (
        <WalletView
          data={data.data}
          search={destination.search}
          locale={locale}
          refresh={refresh}
          {...walletActions}
          readForExport={async (signal) => {
            if (signal.aborted || !stillOwns()) return null;
            const current = await readEconomyPage({
              data: { subject: observation.subject, locale, address: destination },
              signal,
            });
            if (signal.aborted || !stillOwns()) return null;
            if (current.kind === 'denied') refresh();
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
          key={`${observation.subject}:${href}`}
          data={data.data}
          search={destination.search}
          locale={locale}
          subject={observation.subject}
          canReadDetails={!!data.admission.readAuction}
          canList={!!session.csrfToken && !!data.admission.listAuction}
          canBid={!!session.csrfToken && !!data.admission.bidAuction}
          canCancel={!!session.csrfToken && !!data.admission.cancelAuction}
          findItem={(item) => {
            if (!stillOwns()) return;
            if (item === destination.search.item) refresh();
            else navigateMarket({ ...destination.search, panel: 'auctions', item });
          }}
          submit={submit}
          readAccepted={(auction) => {
            if (!stillOwns()) return;
            if (!data.admission.readAuction || auction === destination.search.auction) refresh();
            else navigateMarket({ ...destination.search, panel: 'auctions', auction });
          }}
        />
      )}
      {data.kind === 'items' && destination.kind === 'market' && (
        <>
          {data.seller && navigateMarket && (
            <SellerItemView
              key={`${observation.subject}:${destination.search.item ?? ''}`}
              data={data.seller}
              locale={locale}
              subject={observation.subject}
              canList={!!session.csrfToken && data.admission.listItem}
              canCancel={!!session.csrfToken && data.admission.cancelListing}
              findItem={readSellerItem}
              submit={submit}
              readAccepted={(command, listingId) =>
                readSellerItem(command.item, command.kind === 'cancel-listing' ? listingId : undefined)
              }
            />
          )}
          <ItemView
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
              if (stillOwns())
                window.location.assign(economyHref(locale, { kind: 'market', search: { panel: 'items', receipt } }));
            }}
          />
        </>
      )}
    </EconomyFrame>
  );
}
