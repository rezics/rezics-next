import { MarketChoice } from './market-choice';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { useState, useRef, useLayoutEffect, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { isAuctionClose, type MarketSearch } from './address';
import { ItemIdentity } from './item-identity';
import { SellerChoice, type ChooseCopy } from './seller-choice';
import { formatEconomyAmount, assetAmount, parseEconomyAmount } from './amount';
import { AmountInput } from './amount-input';
import { itemReview, type AuctionCommand } from './commands';
import { EconomyFacts, EconomySection, EconomyTime } from './frame';
import type { AuctionViewData } from './native';

export type Auction = AuctionViewData['open']['auctions'][number];
type Currency = Pick<Auction, 'assetId' | 'scale'>;
type FeeTerms = Pick<Auction, 'feeBps' | 'feePolicyVersion'>;
type Send = (command: AuctionCommand) => Promise<void>;

export function AuctionClose({ at, locale }: { at: string; locale: string }) {
  return (
    <span>
      <EconomyTime time={new Date(Number(at)).toISOString()} locale={locale} timeZone="UTC" timeStyle="medium" /> UTC
    </span>
  );
}

function FeeFacts({ fee, locale }: { fee: FeeTerms; locale: string }) {
  return <EconomyFacts entries={[[m.economy_auction_fee_rate(), `${formatEconomyAmount(locale, fee.feeBps, 2)}%`]]} />;
}

export function AuctionBidForm({
  auction,
  locale,
  disabled,
  send,
}: {
  auction: Auction;
  locale: string;
  disabled: boolean;
  send: Send;
}) {
  const [input, setInput] = useState('');
  const amount = parseEconomyAmount(locale, input, auction.scale);
  const [review, setReview] = useState<Extract<AuctionCommand, { kind: 'bid-auction' }> | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
    else if (editing.current) form.current?.querySelector('input')?.focus();
  }, [review]);
  const opening = BigInt(auction.openingAmount);
  const ownMinimum = auction.ownBid ? BigInt(auction.ownBid.amount) + 1n : opening;
  const minimum = ownMinimum > opening ? ownMinimum : opening;
  const valid = amount !== null && BigInt(amount) >= minimum;
  const display = (units: bigint | string) => assetAmount(locale, auction, units.toString());

  function reviewBid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && valid)
      setReview({
        kind: 'bid-auction',
        auction: auction.auctionId,
        asset: auction.assetId,
        amount,
        review: itemReview(auction, amount),
        key: crypto.randomUUID(),
      });
  }

  if (review) {
    const bid = BigInt(review.amount);
    const fee = (bid * BigInt(auction.feeBps)) / 10_000n;
    return (
      <section aria-label={m.economy_auction_review_bid()} className="space-y-3 border-s-2 ps-4">
        <h3 tabIndex={-1} ref={heading} className="scroll-mt-24 font-semibold">
          {m.economy_auction_review_bid()}
        </h3>
        <ItemIdentity item={auction} locale={locale} />
        <EconomyFacts
          entries={[
            [m.economy_auction_bid_value(), display(bid)],
            [m.economy_auction_fee(), display(fee)],
            [m.economy_auction_seller_proceeds(), display(bid - fee)],
          ]}
        />
        <FeeFacts fee={auction} locale={locale} />
        <p className="text-sm text-muted-foreground">{m.economy_auction_sealed()}</p>
        <div className="flex flex-wrap gap-2">
          <Button className="ui-control" disabled={disabled} onClick={() => void send(review)}>
            {m.economy_auction_confirm_bid()}
          </Button>
          <Button
            className="ui-control-sm"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              editing.current = true;
              setReview(null);
            }}
          >
            {m.economy_back()}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <form className="min-w-0 space-y-3 border-t pt-3" ref={form} onSubmit={reviewBid}>
      <AmountInput
        label={m.economy_auction_bid_input({ asset: auction.assetId })}
        locale={locale}
        scale={auction.scale}
        value={input}
        change={setInput}
        disabled={disabled}
        minimum={{ units: minimum, label: m.economy_auction_minimum({ amount: display(minimum) }) }}
      />
      <Button className="ui-control" type="submit" disabled={disabled || !valid}>
        {m.economy_auction_review_bid()}
      </Button>
    </form>
  );
}

export function AuctionSellerForm({
  owned,
  search,
  options,
  locale,
  disabled,
  findItem,
  send,
}: {
  owned: NonNullable<AuctionViewData['owned']>;
  search: MarketSearch;
  options: NonNullable<AuctionViewData['options']>;
  locale: string;
  disabled: boolean;
  findItem: ChooseCopy;
  send: Send;
}) {
  const item = owned.ownedItem.kind === 'ready' ? owned.ownedItem.item : null;
  const [asset, setAsset] = useState(options.assets[0]?.assetId ?? '');
  const [openingInput, setOpeningInput] = useState('');
  const [close, setClose] = useState('');
  const [review, setReview] = useState<Extract<AuctionCommand, { kind: 'list-auction' }> | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const assetControl = useRef<HTMLButtonElement>(null);
  const editing = useRef(false);
  useLayoutEffect(() => {
    if (review) heading.current?.focus();
    else if (editing.current) assetControl.current?.focus();
  }, [review]);
  const currency = options.assets.find((entry) => entry.assetId === asset);
  const openingAmount = currency && parseEconomyAmount(locale, openingInput, currency.scale);
  const listable = item?.marketable && !item.reserved && !item.listing && !!currency;
  const closesAt = Date.parse(close);
  const closeInstant = String(closesAt);
  const valid = !!openingAmount && isAuctionClose(closeInstant) && closesAt > Date.now();

  function reviewListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !item || !currency || !listable || !valid) return;
    setReview({
      kind: 'list-auction',
      item: item.itemId,
      generation: item.generation,
      asset,
      openingAmount,
      review: itemReview({ ...item, ...currency }, openingAmount),
      closesAt: closeInstant,
      feePolicyVersion: options.feePolicyVersion,
      key: crypto.randomUUID(),
    });
  }

  return (
    <EconomySection id="market-sell" title={m.economy_auction_list()}>
      {review && currency && item ? (
        <section aria-label={m.economy_auction_review_list()} className="space-y-3">
          <h3 tabIndex={-1} ref={heading} className="scroll-mt-24 font-semibold">
            {m.economy_auction_review_list()}
          </h3>
          <ItemIdentity item={item} locale={locale} />
          <EconomyFacts
            entries={[
              [m.economy_auction_opening_amount(), assetAmount(locale, currency, review.openingAmount)],
              [m.economy_auction_closes(), <AuctionClose at={review.closesAt} locale={locale} />],
            ]}
          />
          <FeeFacts fee={options} locale={locale} />
          <p className="text-sm text-muted-foreground">{m.economy_auction_seller_terms()}</p>
          <div className="flex flex-wrap gap-2">
            <Button className="ui-control" disabled={disabled} onClick={() => void send(review)}>
              {m.economy_auction_confirm_list()}
            </Button>
            <Button
              className="ui-control-sm"
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => {
                editing.current = true;
                setReview(null);
              }}
            >
              {m.economy_back()}
            </Button>
          </div>
        </section>
      ) : (
        <>
          <SellerChoice data={owned} search={search} locale={locale} findItem={findItem} disabled={disabled} />
          {item && (!item.marketable || item.reserved) && (
            <p className="text-sm text-muted-foreground">
              {item.reserved ? m.economy_item_reserved() : m.economy_item_not_marketable()}
            </p>
          )}
          {item?.marketable && !item.reserved && !options.assets.length && (
            <p className="text-sm text-muted-foreground">{m.economy_auction_no_assets()}</p>
          )}
          {listable && (
            <form className="space-y-3" onSubmit={reviewListing}>
              <MarketChoice
                trigger={assetControl}
                label={m.economy_listing_asset()}
                value={asset}
                disabled={disabled}
                onChange={(next) => {
                  setAsset(next);
                  setOpeningInput('');
                }}
                choices={options.assets.map(({ assetId }) => ({ value: assetId, label: assetId }))}
              />
              <AmountInput
                label={m.economy_auction_opening_input({ asset })}
                locale={locale}
                scale={currency.scale}
                value={openingInput}
                change={setOpeningInput}
                disabled={disabled}
              />
              <label className="block space-y-1 text-sm">
                <span>{m.economy_auction_local_close()}</span>
                <Input
                  type="datetime-local"
                  step="1"
                  required
                  value={close}
                  disabled={disabled}
                  onChange={(event) => setClose(event.currentTarget.value)}
                />
              </label>
              <Button className="ui-control-sm" type="submit" size="sm" disabled={disabled || !valid}>
                {m.economy_auction_review_list()}
              </Button>
            </form>
          )}
        </>
      )}
    </EconomySection>
  );
}
