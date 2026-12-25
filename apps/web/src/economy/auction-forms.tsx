import { MarketChoice } from './market-choice';
import { Input } from '@rezics/ui/shadcn/input';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useState, useRef, useLayoutEffect, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { isAuctionClose, isNativeEconomyId, isPositiveUnits } from './address';
import { formatEconomyAmount } from './amount';
import type { AuctionCommand, ListAuction } from './commands';
import { EconomyFacts, EconomySection, EconomyTime } from './frame';
import type { AuctionViewData } from './native';

export type Auction = AuctionViewData['open']['auctions'][number];
type Currency = Pick<Auction, 'assetId' | 'scale'>;
type FeeTerms = Pick<Auction, 'feeBps' | 'feePolicyVersion'>;
type Send = (command: AuctionCommand) => Promise<void>;

export function auctionAmount(locale: string, currency: Currency, amount: string) {
  return `${formatEconomyAmount(locale, amount, currency.scale)} ${currency.assetId}`;
}

// Accept the same decimal separator the reader sees. Never round, truncate or interpret grouping.
function auctionUnits(locale: string, value: string, scale: number) {
  const separator =
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
  const [whole, fraction, extra] = value.trim().split(separator);
  if (
    !whole ||
    !/^[0-9]+$/.test(whole) ||
    extra !== undefined ||
    (fraction !== undefined && (!/^[0-9]+$/.test(fraction) || fraction.length > scale))
  )
    return null;
  const units = (whole + (fraction ?? '').padEnd(scale, '0')).replace(/^0+/, '');
  return isPositiveUnits(units) ? units : null;
}

function AuctionInput({
  label,
  locale,
  scale,
  value,
  change,
  disabled,
  minimum,
}: {
  label: string;
  locale: string;
  scale: number;
  value: string;
  change: (value: string) => void;
  disabled: boolean;
  minimum?: { units: bigint; label: string };
}) {
  const hint = useId();
  const units = auctionUnits(locale, value, scale);
  const group = new Intl.NumberFormat(locale).formatToParts(10000).find((part) => part.type === 'group')?.value;
  const sample = formatEconomyAmount(locale, minimum?.units.toString() ?? '1', scale);
  const example = group ? sample.replaceAll(group, '') : sample;
  const invalid = !!value && (!units || (!!minimum && BigInt(units) < minimum.units));
  return (
    <div className="space-y-2 text-sm">
      <label className="block space-y-2 font-medium">
        <span>{label}</span>
        <Input
          value={value}
          onChange={(event) => change(event.currentTarget.value)}
          inputMode={scale ? 'decimal' : 'numeric'}
          aria-describedby={hint}
          aria-invalid={invalid}
          placeholder={example}
          disabled={disabled}
          required
        />
      </label>
      <div id={hint} className={invalid ? 'text-destructive' : 'text-muted-foreground'}>
        {minimum && <p>{minimum.label}</p>}
        {value && !units && <p>{m.economy_auction_invalid({ example })}</p>}
      </div>
    </div>
  );
}

export function AuctionClose({ at, locale }: { at: string; locale: string }) {
  return (
    <span>
      <EconomyTime time={new Date(Number(at)).toISOString()} locale={locale} timeZone="UTC" timeStyle="medium" /> UTC
    </span>
  );
}

function FeeFacts({ fee, locale }: { fee: FeeTerms; locale: string }) {
  return (
    <EconomyFacts
      entries={[
        [m.economy_auction_fee_rate(), m.economy_basis_points({ units: formatEconomyAmount(locale, fee.feeBps) })],
        [m.economy_spot_policy_version(), fee.feePolicyVersion],
      ]}
    />
  );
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
  const amount = auctionUnits(locale, input, auction.scale);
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
  const display = (units: bigint | string) => auctionAmount(locale, auction, units.toString());

  function reviewBid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && valid)
      setReview({
        kind: 'bid-auction',
        auction: auction.auctionId,
        asset: auction.assetId,
        amount,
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
        <p className="text-sm">
          {auction.itemId} · {m.economy_auction_generation()} {auction.generation}
        </p>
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
      <AuctionInput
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
  options,
  locale,
  disabled,
  findItem,
  send,
}: {
  owned: NonNullable<AuctionViewData['owned']>;
  options: NonNullable<AuctionViewData['options']>;
  locale: string;
  disabled: boolean;
  findItem: (item: string) => void;
  send: Send;
}) {
  const item = owned.kind === 'ready' ? owned.item : null;
  const [itemId, setItemId] = useState(item?.itemId ?? '');
  const [asset, setAsset] = useState(options.assets[0]?.assetId ?? '');
  const [openingInput, setOpeningInput] = useState('');
  const [close, setClose] = useState('');
  const [review, setReview] = useState<ListAuction | null>(null);
  const currency = options.assets.find((entry) => entry.assetId === asset);
  const openingAmount = currency && auctionUnits(locale, openingInput, currency.scale);
  const listable = itemId === item?.itemId && item?.marketable && !item.reserved && !!currency;
  const closesAt = Date.parse(close);
  const closeInstant = String(closesAt);
  const valid = !!openingAmount && isAuctionClose(closeInstant) && closesAt > Date.now();

  function lookUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!disabled && isNativeEconomyId(itemId)) findItem(itemId);
  }

  function reviewListing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || !item || !listable || !valid) return;
    setReview({
      kind: 'list-auction',
      item: item.itemId,
      generation: item.generation,
      asset,
      openingAmount,
      closesAt: closeInstant,
      feePolicyVersion: options.feePolicyVersion,
      key: crypto.randomUUID(),
    });
  }

  return (
    <EconomySection id="market-sell" title={m.economy_auction_list()}>
      {review && currency ? (
        <section aria-label={m.economy_auction_review_list()} className="space-y-3">
          <EconomyFacts
            entries={[
              [m.economy_owned_item_id(), <code>{review.item}</code>],
              [m.economy_auction_generation(), review.generation],
              [m.economy_auction_opening_amount(), auctionAmount(locale, currency, review.openingAmount)],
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
              onClick={() => setReview(null)}
            >
              {m.economy_back()}
            </Button>
          </div>
        </section>
      ) : (
        <>
          <form className="flex flex-wrap items-end gap-3" onSubmit={lookUp}>
            <label className="min-w-0 flex-1 basis-40 space-y-1 text-sm">
              <span>{m.economy_owned_item_id()}</span>
              <Input
                maxLength={64}
                required
                value={itemId}
                disabled={disabled}
                onChange={(event) => setItemId(event.currentTarget.value)}
              />
            </label>
            <Button
              className="ui-control-sm"
              type="submit"
              size="sm"
              variant="outline"
              disabled={disabled || !isNativeEconomyId(itemId)}
            >
              {m.economy_find_owned_item()}
            </Button>
          </form>
          {owned.kind === 'missing' && (
            <p className="text-sm" role="status">
              {m.economy_item_not_found()}
            </p>
          )}
          {item && (
            <EconomyFacts
              entries={[
                [m.economy_owned_item_id(), <code>{item.itemId}</code>],
                [m.economy_auction_generation(), item.generation],
              ]}
            />
          )}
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
                label={m.economy_listing_asset()}
                value={asset}
                disabled={disabled}
                onChange={(next) => {
                  setAsset(next);
                  setOpeningInput('');
                }}
                choices={options.assets.map(({ assetId }) => ({ value: assetId, label: assetId }))}
              />
              <AuctionInput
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
