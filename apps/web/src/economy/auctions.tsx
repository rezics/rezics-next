import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, marketPages, type MarketSearch } from './address';
import { AuctionBidForm, AuctionClose, AuctionSellerForm, auctionAmount, type Auction } from './auction-forms';
import { pendingCommand, type AuctionCommand } from './commands';
import { EconomyFacts, EconomyLink, EconomySection, PageMoves } from './frame';
import type { AuctionViewData } from './native';
import { CommandStatus, type SubmitEconomyCommand } from './spot-order-form';

const commandKinds = ['list-auction', 'bid-auction', 'cancel-auction'] as const;
const auctionStatus = {
  open: m.economy_resting,
  closing: m.economy_auction_closing,
  settling: m.economy_settlement_pending,
  sold: m.economy_auction_sold,
  no_sale: m.economy_auction_no_sale,
  cancelled: m.economy_cancelled,
};
const bidStatus = {
  accepted: m.economy_held,
  won: m.economy_auction_won,
  lost: m.economy_auction_lost,
  refunded: m.economy_auction_refunded,
};
const settlementStatus = {
  preparing: m.economy_preparing_item,
  committing: m.economy_delivering_item,
  aborting: m.economy_releasing_item,
  completed: m.economy_completed_item,
  aborted: m.economy_aborted_item,
};

function AuctionReceipt({ auction, locale }: { auction: Auction; locale: string }) {
  const amount = (units: string) => auctionAmount(locale, auction, units);
  const { ownBid, settlement, isSeller } = auction;
  return (
    <>
      {ownBid && (
        <EconomyFacts
          entries={[
            [m.economy_auction_your_bid(), <code>{ownBid.bidId}</code>],
            [m.economy_auction_bid_value(), amount(ownBid.amount)],
            [m.economy_status(), bidStatus[ownBid.status]()],
            [m.economy_auction_fee(), amount(ownBid.feeAmount)],
            [m.economy_auction_seller_proceeds(), amount(ownBid.sellerAmount)],
          ]}
        />
      )}
      {settlement && (isSeller || ownBid?.status === 'won') && (
        <EconomyFacts
          entries={[
            [m.economy_trade_receipt(), <code>{settlement.tradeId}</code>],
            [m.economy_status(), settlementStatus[settlement.status]()],
            [m.economy_auction_bid_value(), amount(settlement.amount)],
            [m.economy_auction_fee(), amount(settlement.feeAmount)],
            [m.economy_auction_seller_proceeds(), amount(settlement.sellerAmount)],
          ]}
        />
      )}
      {isSeller && (auction.status === 'no_sale' || auction.status === 'cancelled') && auction.custodyReleaseStatus && (
        <p className="text-sm" role="status">
          {auction.custodyReleaseStatus === 'pending' ? m.economy_releasing_item() : m.economy_auction_item_released()}
        </p>
      )}
    </>
  );
}

function AuctionFacts({ auction, locale }: { auction: Auction; locale: string }) {
  return (
    <EconomyFacts
      entries={[
        [m.economy_auction_generation(), auction.generation],
        [m.economy_auction_opening_amount(), auctionAmount(locale, auction, auction.openingAmount)],
        [m.economy_auction_closes(), <AuctionClose at={auction.closesAt} locale={locale} />],
        [m.economy_status(), auctionStatus[auction.status]()],
      ]}
    />
  );
}

function AuctionList({
  page,
  search,
  cursor,
  title,
  empty,
  locale,
  canReadDetails,
}: {
  page: AuctionViewData['open'];
  search: MarketSearch;
  cursor: 'auctionOffers' | 'auctionReceipts';
  title: string;
  empty: string;
  locale: string;
  canReadDetails: boolean;
}) {
  const id = cursor === 'auctionOffers' ? 'market-offers' : 'market-own';
  return (
    <EconomySection title={title} id={id}>
      {page.auctions.length ? (
        <ul className="divide-y">
          {page.auctions.map((auction) => (
            <li key={auction.auctionId} className="space-y-2 py-3">
              <p className="wrap-anywhere font-semibold">
                {canReadDetails ? (
                  <EconomyLink
                    href={economyHref(locale, { kind: 'market', search: { ...search, auction: auction.auctionId } })}
                  >
                    {auction.itemId}
                  </EconomyLink>
                ) : (
                  auction.itemId
                )}
              </p>
              <AuctionFacts auction={auction} locale={locale} />
              {cursor === 'auctionReceipts' && auction.ownBid && (
                <p className="text-sm">
                  {bidStatus[auction.ownBid.status]()} · {auctionAmount(locale, auction, auction.ownBid.amount)}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
      <PageMoves locale={locale} section={{ id, title }} {...marketPages(search, cursor, page.next)} />
    </EconomySection>
  );
}

export function AuctionView({
  data,
  search,
  locale,
  subject,
  canReadDetails,
  canList,
  canBid,
  canCancel,
  findItem,
  submit,
  readAccepted,
}: {
  data: AuctionViewData;
  search: MarketSearch;
  locale: string;
  subject: string;
  canReadDetails: boolean;
  canList: boolean;
  canBid: boolean;
  canCancel: boolean;
  findItem: (item: string) => void;
  submit: SubmitEconomyCommand;
  readAccepted: (auction: string) => void;
}) {
  const permissions = { 'list-auction': canList, 'bid-auction': canBid, 'cancel-auction': canCancel };
  const [pending, setPending] = useState<AuctionCommand | null>(() => {
    for (const kind of commandKinds) {
      const intent = permissions[kind] ? pendingCommand(subject, kind).read() : null;
      if (intent) return intent;
    }
    return null;
  });
  const [status, setStatus] = useState<Parameters<typeof CommandStatus>[0]['status']>(pending ? 'uncertain' : null);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);

  async function send(command: AuctionCommand) {
    if (inFlight.current || !permissions[command.kind] || (pending && pending.key !== command.key)) return;
    const storage = pendingCommand(subject, command.kind);
    if (!storage.retain(command)) {
      setStatus('storage-unavailable');
      return;
    }
    inFlight.current = true;
    setPending(command);
    setSending(true);
    const result = await submit(command);
    inFlight.current = false;
    setSending(false);
    setStatus(result.kind);
    if (result.kind === 'uncertain' || result.kind === 'denied') return;
    storage.accept(command);
    setPending(null);
    if (result.kind === 'accepted') readAccepted(result.id);
  }

  const { selected } = data;
  const visiblePending = pending && permissions[pending.kind] ? pending : null;
  return (
    <div className="space-y-6">
      {(visiblePending || status) && (
        <div className="space-y-3 border-s-2 ps-4">
          {visiblePending && (
            <>
              <EconomyFacts
                entries={
                  visiblePending.kind === 'list-auction'
                    ? [
                        [m.economy_owned_item_id(), <code>{visiblePending.item}</code>],
                        [m.economy_auction_generation(), visiblePending.generation],
                        [m.economy_asset_minor_units({ asset: visiblePending.asset }), visiblePending.openingAmount],
                        [m.economy_auction_closes(), <AuctionClose at={visiblePending.closesAt} locale={locale} />],
                        [m.economy_spot_policy_version(), visiblePending.feePolicyVersion],
                      ]
                    : [
                        [m.economy_auction_id(), <code>{visiblePending.auction}</code>],
                        ...(visiblePending.kind === 'bid-auction'
                          ? ([
                              [m.economy_asset_minor_units({ asset: visiblePending.asset }), visiblePending.amount],
                            ] as const)
                          : []),
                      ]
                }
              />
              <Button size="sm" disabled={sending} onClick={() => void send(visiblePending)}>
                {sending ? m.economy_sending() : m.economy_retry()}
              </Button>
            </>
          )}
          <CommandStatus status={status} />
        </div>
      )}
      {selected && (
        <EconomySection id="market-auction" title={m.economy_auction_detail()}>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="min-w-0 space-y-3">
              <EconomyFacts
                entries={[
                  [m.economy_auction_id(), <code>{selected.auctionId}</code>],
                  [m.economy_auction_item(), <code>{selected.itemId}</code>],
                ]}
              />
              <AuctionFacts auction={selected} locale={locale} />
              <AuctionReceipt auction={selected} locale={locale} />
            </div>
            {canBid && selected.canBid && selected.status === 'open' && !selected.isSeller && (
              <AuctionBidForm
                key={selected.ownBid?.bidId ?? selected.auctionId}
                auction={selected}
                locale={locale}
                disabled={!!pending}
                send={send}
              />
            )}
            {canCancel && selected.isSeller && selected.status === 'open' && selected.canCancel && (
              <div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!pending}
                  onClick={() =>
                    void send({ kind: 'cancel-auction', auction: selected.auctionId, key: crypto.randomUUID() })
                  }
                >
                  {m.economy_cancel_listing()}
                </Button>
              </div>
            )}
          </div>
        </EconomySection>
      )}
      <div className="flex flex-wrap gap-x-5 text-sm [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center @4xl:hidden">
        {canList && data.options && data.owned && (
          <EconomyLink href="#market-sell">{m.economy_auction_list()}</EconomyLink>
        )}
        {data.own && <EconomyLink href="#market-own">{m.economy_auction_mine()}</EconomyLink>}
      </div>
      <div className="grid items-start gap-8 @4xl:grid-cols-2">
        <AuctionList
          page={data.open}
          search={search}
          cursor="auctionOffers"
          title={m.economy_open_listings()}
          empty={m.economy_no_listings()}
          locale={locale}
          canReadDetails={canReadDetails}
        />
        <div className="min-w-0 space-y-8">
          {canList && data.options && data.owned && (
            <AuctionSellerForm
              key={JSON.stringify([data.owned.ownedItem, data.options.feePolicyVersion])}
              owned={data.owned}
              options={data.options}
              locale={locale}
              disabled={!!pending}
              findItem={findItem}
              send={send}
            />
          )}
          {data.own && (
            <AuctionList
              page={data.own}
              search={search}
              cursor="auctionReceipts"
              title={m.economy_auction_mine()}
              empty={m.economy_auction_no_own()}
              locale={locale}
              canReadDetails={canReadDetails}
            />
          )}
        </div>
      </div>
    </div>
  );
}
