import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  const permissions = useMemo(
    () => ({
      'list-auction': canList,
      'bid-auction': canBid,
      'cancel-auction': canCancel,
    }),
    [canList, canBid, canCancel],
  );
  const [attempt, setAttempt] = useState<{
    command: AuctionCommand;
    status: Parameters<typeof CommandStatus>[0]['status'];
  } | null>(null);
  const sending = attempt?.status === null;
  const inFlight = useRef(false);
  const currentReceipt = useRef<typeof readAccepted | null>(null);
  useLayoutEffect(() => {
    currentReceipt.current = readAccepted;
    return () => {
      currentReceipt.current = null;
    };
  }, [readAccepted]);

  // A refresh can withdraw or restore one operation without changing the account or address.
  const pending = useMemo(() => {
    if (
      attempt &&
      permissions[attempt.command.kind] &&
      (attempt.status === null || attempt.status === 'denied' || attempt.status === 'uncertain')
    ) {
      return attempt.command;
    }
    for (const kind of commandKinds) {
      const intent = permissions[kind] ? pendingCommand(subject, kind).read() : null;
      if (intent) return intent;
    }
    return null;
  }, [attempt, permissions, subject]);
  const status =
    attempt && permissions[attempt.command.kind] && (!pending || pending.key === attempt.command.key)
      ? attempt.status
      : pending
        ? 'uncertain'
        : null;
  const disabled = sending || !!pending;

  async function send(command: AuctionCommand) {
    if (inFlight.current || !permissions[command.kind] || (pending && pending.key !== command.key)) return;
    const storage = pendingCommand(subject, command.kind);
    if (!storage.retain(command)) {
      setAttempt({ command, status: 'storage-unavailable' });
      return;
    }
    inFlight.current = true;
    setAttempt({ command, status: null });
    const result = await submit(command);
    inFlight.current = false;
    if (result.kind !== 'uncertain' && result.kind !== 'denied') storage.accept(command);
    setAttempt({ command, status: result.kind });
    if (result.kind === 'accepted') currentReceipt.current?.(result.id);
  }

  const selected = canReadDetails && data.selected?.auctionId === search.auction ? data.selected : null;
  const showBid = canBid && selected?.status === 'open' && selected.canBid && !selected.isSeller;
  const showCancel = canCancel && selected?.status === 'open' && selected.canCancel && selected.isSeller;
  const seller = canList && data.options && data.owned && (
    <AuctionSellerForm
      key={JSON.stringify([data.owned, data.options])}
      owned={data.owned}
      options={data.options}
      locale={locale}
      disabled={disabled}
      findItem={findItem}
      send={send}
    />
  );
  const hasTools = !!seller || !!data.own;
  return (
    <div className="space-y-6">
      {(pending || status) && (
        <div className="space-y-3 border-s-2 ps-4">
          {pending && (
            <>
              <EconomyFacts
                entries={
                  pending.kind === 'list-auction'
                    ? [
                        [m.economy_owned_item_id(), <code>{pending.item}</code>],
                        [m.economy_auction_generation(), pending.generation],
                        [m.economy_asset_minor_units({ asset: pending.asset }), pending.openingAmount],
                        [m.economy_auction_closes(), <AuctionClose at={pending.closesAt} locale={locale} />],
                        [m.economy_spot_policy_version(), pending.feePolicyVersion],
                      ]
                    : [
                        [m.economy_auction_id(), <code>{pending.auction}</code>],
                        ...(pending.kind === 'bid-auction'
                          ? ([[m.economy_asset_minor_units({ asset: pending.asset }), pending.amount]] as const)
                          : []),
                      ]
                }
              />
              <Button className="ui-control-sm" size="sm" disabled={sending} onClick={() => void send(pending)}>
                {sending ? m.economy_sending() : m.economy_retry()}
              </Button>
            </>
          )}
          <CommandStatus status={status} />
        </div>
      )}
      {selected && (
        <EconomySection id="market-auction" title={m.economy_auction_detail()}>
          <div className={showBid || showCancel ? 'grid gap-4 @4xl:grid-cols-2' : 'max-w-2xl'}>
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
            {showBid && (
              <AuctionBidForm
                key={selected.ownBid?.bidId ?? selected.auctionId}
                auction={selected}
                locale={locale}
                disabled={disabled}
                send={send}
              />
            )}
            {showCancel && (
              <div>
                <Button
                  className="ui-control-sm"
                  size="sm"
                  variant="outline"
                  disabled={disabled}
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
      {hasTools && (
        <div className="flex flex-wrap gap-x-5 text-sm [&_a]:inline-flex [&_a]:min-h-9 [&_a]:items-center @4xl:hidden">
          {seller && <EconomyLink href="#market-sell">{m.economy_auction_list()}</EconomyLink>}
          {data.own && <EconomyLink href="#market-own">{m.economy_auction_mine()}</EconomyLink>}
        </div>
      )}
      <div className={hasTools ? 'grid items-start gap-8 @4xl:grid-cols-2' : 'max-w-2xl'}>
        <AuctionList
          page={data.open}
          search={search}
          cursor="auctionOffers"
          title={m.economy_open_listings()}
          empty={m.economy_no_listings()}
          locale={locale}
          canReadDetails={canReadDetails}
        />
        {hasTools && (
          <div className="min-w-0 space-y-8">
            {seller}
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
        )}
      </div>
    </div>
  );
}
