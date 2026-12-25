import { formatEconomyAmount } from './amount';
import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, isPositiveUnits, marketPages, type MarketSearch } from './address';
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

function AuctionSummary({ auction, locale, receipt }: { auction: Auction; locale: string; receipt: boolean }) {
  const { ownBid, isSeller, status, settlement } = auction;
  const bid = receipt && ownBid;
  const trade = receipt && isSeller && settlement;
  const label = bid
    ? bidStatus[bid.status]()
    : trade
      ? settlementStatus[trade.status]()
      : m.economy_auction_opening_amount();
  const amount = bid ? bid.amount : trade ? trade.amount : auction.openingAmount;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">
        {m.economy_auction_generation()} {auction.generation} ·{' '}
        <span className="text-foreground">{auctionStatus[status]()}</span>
      </p>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span>{label}</span>
        <strong className="text-base font-semibold tabular-nums">{auctionAmount(locale, auction, amount)}</strong>
      </p>
      {status !== 'cancelled' && (
        <p className="text-sm text-muted-foreground">
          {status === 'open' ? m.economy_auction_closes() : m.economy_auction_ended()} ·{' '}
          <AuctionClose at={auction.closesAt} locale={locale} />
        </p>
      )}
    </div>
  );
}

function AuctionReceipt({ auction, locale }: { auction: Auction; locale: string }) {
  const amount = (units: string) => auctionAmount(locale, auction, units);
  const { ownBid, isSeller } = auction;
  const settlement = isSeller || ownBid?.status === 'won' ? auction.settlement : null;
  return (
    <>
      {ownBid && (
        <div role="status" className="space-y-1 border-s-2 border-foreground ps-4">
          <h4 className="text-sm font-medium">{m.economy_auction_your_bid()}</h4>
          <p className="text-lg font-semibold tabular-nums">{amount(ownBid.amount)}</p>
          <p className="text-sm">{ownBid.status === 'accepted' ? m.economy_reserve() : bidStatus[ownBid.status]()}</p>
          {ownBid.status === 'accepted' && auction.status === 'open' && auction.canBid && (
            <p className="text-sm text-muted-foreground">{m.economy_auction_sealed()}</p>
          )}
        </div>
      )}
      {settlement && (
        <div className="space-y-2">
          <h4 className="font-semibold">
            {m.economy_trade_receipt()} · {settlementStatus[settlement.status]()}
          </h4>
          <EconomyFacts
            entries={[
              [m.economy_auction_bid_value(), amount(settlement.amount)],
              [m.economy_auction_fee(), amount(settlement.feeAmount)],
              [m.economy_auction_seller_proceeds(), amount(settlement.sellerAmount)],
            ]}
          />
        </div>
      )}
      {isSeller && (auction.status === 'no_sale' || auction.status === 'cancelled') && auction.custodyReleaseStatus && (
        <p className="text-sm" role="status">
          {auction.custodyReleaseStatus === 'pending' ? m.economy_releasing_item() : m.economy_auction_item_released()}
        </p>
      )}
      <details className="space-y-3 text-sm">
        <NativeDisclosureSummary className="ui-control cursor-pointer font-medium">
          {m.economy_auction_references()}
        </NativeDisclosureSummary>
        <EconomyFacts
          entries={[
            [m.economy_auction_item(), <ResourceIdentifier value={auction.itemId} />],
            [m.economy_auction_id(), <ResourceIdentifier value={auction.auctionId} />],
            [
              m.economy_auction_fee_rate(),
              m.economy_basis_points({ units: formatEconomyAmount(locale, auction.feeBps) }),
            ],
            [m.economy_spot_policy_version(), auction.feePolicyVersion],
          ]}
        />
        {ownBid && (
          <EconomyFacts
            entries={[
              [m.economy_auction_your_bid(), <ResourceIdentifier value={ownBid.bidId} />],
              [m.economy_auction_bid_value(), amount(ownBid.amount)],
              [m.economy_status(), bidStatus[ownBid.status]()],
              [m.economy_auction_fee(), amount(ownBid.feeAmount)],
              [m.economy_auction_seller_proceeds(), amount(ownBid.sellerAmount)],
            ]}
          />
        )}
        {settlement && (
          <EconomyFacts entries={[[m.economy_trade_receipt(), <ResourceIdentifier value={settlement.tradeId} />]]} />
        )}
      </details>
    </>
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
  const peers = page.auctions.map((entry) => entry.itemId);
  const id = cursor === 'auctionOffers' ? 'market-offers' : 'market-own';
  return (
    <EconomySection title={title} id={id}>
      {page.auctions.length ? (
        <ul className="divide-y">
          {page.auctions.map((auction) => (
            <li key={auction.auctionId} className="space-y-2 py-3">
              {auction.isSeller && <p className="text-sm text-muted-foreground">{m.economy_auction_yours()}</p>}
              {canReadDetails ? (
                <EconomyLink
                  current={search.auction === auction.auctionId}
                  href={economyHref(locale, { kind: 'market', search: { ...search, auction: auction.auctionId } })}
                >
                  {shortenIdentifier(auction.itemId, peers)}
                  {page.auctions.some(
                    (other) => other.itemId === auction.itemId && other.auctionId !== auction.auctionId,
                  ) && (
                    <span className="sr-only">
                      {' '}
                      · {m.economy_auction_generation()} {auction.generation} ·{' '}
                      {shortenIdentifier(
                        auction.auctionId,
                        page.auctions.map((row) => row.auctionId),
                      )}
                    </span>
                  )}
                </EconomyLink>
              ) : (
                <ResourceIdentifier value={auction.itemId} peers={peers} />
              )}
              <AuctionSummary auction={auction} locale={locale} receipt={cursor === 'auctionReceipts'} />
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
  const known = [selected, ...data.open.auctions, ...(data.own?.auctions ?? [])];
  const retryAuction =
    pending && pending.kind !== 'list-auction' ? known.find((row) => row?.auctionId === pending.auction) : null;
  const retryAsset =
    pending?.kind === 'list-auction' ? data.options?.assets.find((asset) => asset.assetId === pending.asset) : null;
  const acceptedBid = status === 'accepted' && attempt?.command.kind === 'bid-auction' ? attempt.command : null;
  const waiting =
    !!acceptedBid &&
    (!selected ||
      selected.auctionId !== acceptedBid.auction ||
      !selected.ownBid ||
      BigInt(selected.ownBid.amount) < BigInt(acceptedBid.amount));
  const showBid =
    (!selected?.ownBid || isPositiveUnits((BigInt(selected.ownBid.amount) + 1n).toString())) &&
    !waiting &&
    !pending &&
    canBid &&
    selected?.status === 'open' &&
    selected.canBid &&
    !selected.isSeller;
  const bidForm = selected && showBid && (
    <AuctionBidForm
      key={selected.ownBid?.bidId ?? selected.auctionId}
      auction={selected}
      locale={locale}
      disabled={disabled}
      send={send}
    />
  );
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
  const feedback = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!attempt?.status) return;
    const target = feedback.current ?? document.getElementById('market-auction');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }, [attempt, waiting]);
  const hasTools = !!seller || !!data.own;
  return (
    <div className="space-y-6">
      {waiting && <p role="status">{m.economy_auction_submitted()}</p>}
      {(pending || (status && !acceptedBid)) && (
        <div ref={feedback} tabIndex={-1} className="scroll-mt-24 space-y-3 border-s-2 ps-4">
          <CommandStatus status={status} />
          {pending && (
            <>
              <EconomyFacts
                entries={
                  pending.kind === 'list-auction'
                    ? [
                        [m.economy_owned_item_id(), <code>{pending.item}</code>],
                        [m.economy_auction_generation(), pending.generation],
                        retryAsset
                          ? [
                              m.economy_auction_opening_amount(),
                              auctionAmount(locale, retryAsset, pending.openingAmount),
                            ]
                          : [m.economy_asset_minor_units({ asset: pending.asset }), pending.openingAmount],
                        [m.economy_auction_closes(), <AuctionClose at={pending.closesAt} locale={locale} />],
                        [m.economy_spot_policy_version(), pending.feePolicyVersion],
                      ]
                    : [
                        [m.economy_auction_id(), <ResourceIdentifier value={pending.auction} />],
                        ...(retryAuction ? [[m.economy_auction_item(), retryAuction.itemId] as const] : []),
                        ...(pending.kind === 'bid-auction'
                          ? retryAuction?.assetId === pending.asset
                            ? [
                                [
                                  m.economy_auction_bid_value(),
                                  auctionAmount(locale, retryAuction, pending.amount),
                                ] as const,
                              ]
                            : [[m.economy_asset_minor_units({ asset: pending.asset }), pending.amount] as const]
                          : []),
                      ]
                }
              />
              <Button className="ui-control-sm" size="sm" disabled={sending} onClick={() => void send(pending)}>
                {sending
                  ? m.economy_sending()
                  : pending.kind === 'bid-auction'
                    ? m.economy_auction_retry_bid()
                    : m.economy_retry()}
              </Button>
            </>
          )}
        </div>
      )}
      {selected && (
        <EconomySection key={selected.auctionId} id="market-auction" title={m.economy_auction_detail()}>
          <div className={showBid || showCancel ? 'grid gap-4 @4xl:grid-cols-2' : 'max-w-2xl'}>
            <div className="min-w-0 space-y-3">
              <h3 className="text-xl font-semibold tracking-tight">{selected.itemId}</h3>
              <AuctionSummary auction={selected} locale={locale} receipt={false} />
              <AuctionReceipt auction={selected} locale={locale} />
            </div>
            {bidForm && selected.ownBid ? (
              <NativeDisclosure className="min-w-0 space-y-3" label={m.economy_auction_raise()}>
                {bidForm}
              </NativeDisclosure>
            ) : (
              bidForm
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
