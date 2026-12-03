import { Button } from '@rezics/ui/shadcn/button';
import { useMemo, useRef, useState } from 'react';
import { useRetryWait } from '../kernel/use-retry-wait';
import { m } from '../paraglide/messages.js';
import { economyHref, type MarketSearch } from './address';
import { formatEconomyAmount } from './amount';
import { pendingCommand, type BuyItem } from './commands';
import { EconomyFacts, EconomyLink, EconomySection, EconomyTime, PageMoves } from './frame';
import type { ItemViewData } from './native';
import { CommandStatus, type SubmitEconomyCommand } from './spot-order-form';

const tradeStatus = {
  preparing: m.economy_preparing_item,
  committing: m.economy_delivering_item,
  aborting: m.economy_releasing_item,
  completed: m.economy_completed_item,
  aborted: m.economy_aborted_item,
};

type Receipt = ItemViewData['trades']['trades'][number] | NonNullable<ItemViewData['selected']>;
type Listing = ItemViewData['listings']['listings'][number];

function ItemMoves({
  search,
  name,
  next,
  locale,
}: {
  search: MarketSearch;
  name: 'listings' | 'receipts';
  next: string | null;
  locale: string;
}) {
  const { [name]: current, ...first } = search;
  return (
    <PageMoves
      locale={locale}
      first={current ? { kind: 'market', search: { ...first, panel: 'items' } } : undefined}
      next={next ? { kind: 'market', search: { ...search, panel: 'items', [name]: next } } : undefined}
    />
  );
}

function TradeReceipt({ trade, locale, link }: { trade: Receipt; locale: string; link?: string }) {
  const units = (value: string) => formatEconomyAmount(locale, value);
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{tradeStatus[trade.status]()}</p>
      <EconomyFacts
        entries={[
          [
            m.economy_trade_receipt(),
            link ? <EconomyLink href={link}>{trade.tradeId}</EconomyLink> : <code>{trade.tradeId}</code>,
          ],
          ...('startedAt' in trade
            ? ([
                [
                  m.economy_started_at(),
                  <EconomyTime time={new Date(Number(trade.startedAt)).toISOString()} locale={locale} />,
                ],
              ] as const)
            : []),
          [m.economy_asset_minor_units({ asset: trade.assetId }), units(trade.amount)],
          [m.economy_fee_units({ asset: trade.assetId }), units(trade.fee)],
          [m.economy_seller_net(), units(trade.sellerNet)],
        ]}
      />
    </div>
  );
}

function ItemListing({
  listing,
  locale,
  canBuy,
  readClock,
  reviewing,
  review,
  confirm,
  back,
}: {
  listing: Listing;
  locale: string;
  canBuy: boolean;
  readClock: () => number;
  reviewing: boolean;
  review: () => void;
  confirm: () => void;
  back: () => void;
}) {
  const expiresAt = Number(listing.expiresAt);
  const beforeExpiry = useRetryWait(expiresAt, readClock);
  const expired = !beforeExpiry || !(expiresAt > readClock());
  const amount = formatEconomyAmount(locale, listing.amount);

  return (
    <li className="space-y-3 py-3">
      <p className="wrap-anywhere font-semibold">{listing.itemId}</p>
      <EconomyFacts
        entries={[
          [m.economy_asset_minor_units({ asset: listing.assetId }), amount],
          [m.economy_expires_at(), <EconomyTime time={new Date(expiresAt).toISOString()} locale={locale} />],
        ]}
      />
      {expired && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.economy_listing_expired()}
        </p>
      )}
      {canBuy &&
        !expired &&
        listing.status === 'open' &&
        (reviewing ? (
          <div className="space-y-2">
            <p className="text-sm">{m.economy_purchase_terms({ amount, asset: listing.assetId })}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={confirm}>
                {m.economy_confirm_purchase()}
              </Button>
              <Button size="sm" variant="ghost" onClick={back}>
                {m.economy_back()}
              </Button>
            </div>
          </div>
        ) : (
          <Button type="button" size="sm" variant="outline" onClick={review}>
            {m.economy_review_purchase()}
          </Button>
        ))}
    </li>
  );
}

export function ItemView({
  data,
  search,
  locale,
  subject,
  canBuy,
  ownedListingId,
  submit,
  readAccepted,
}: {
  data: ItemViewData;
  search: MarketSearch;
  locale: string;
  subject: string;
  canBuy: boolean;
  ownedListingId?: string | null;
  submit: SubmitEconomyCommand;
  readAccepted: (receipt: string) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, setPending] = useState(() => (canBuy ? pendingCommand(subject, 'buy-item').read() : null));
  const [status, setStatus] = useState<Parameters<typeof CommandStatus>[0]['status']>(pending ? 'uncertain' : null);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const readClock = useMemo(() => {
    const mountedAt = performance.now();
    return () => data.listingsReadAt + (performance.now() - mountedAt);
  }, [data.listingsReadAt]);

  async function buy(listing?: Listing) {
    if (!canBuy || inFlight.current) return;
    // Check fresh confirmation against the current clock. A retained retry can still recover its original receipt.
    if (listing && (listing.status !== 'open' || !(Number(listing.expiresAt) > readClock()))) return;
    const command: BuyItem | null =
      pending ??
      (listing
        ? {
            kind: 'buy-item',
            listing: listing.listingId,
            revision: listing.revision,
            key: crypto.randomUUID(),
          }
        : null);
    if (!command) return;
    const storage = pendingCommand(subject, 'buy-item');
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
    if (result.kind === 'denied' || result.kind === 'uncertain') return;
    storage.accept(command);
    setPending(null);
    setSelected(null);
    if (result.kind === 'accepted') readAccepted(result.id);
  }

  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <EconomySection title={m.economy_open_listings()}>
        {canBuy && pending && (
          <div className="space-y-2 rounded-md bg-muted p-3">
            <Button size="sm" onClick={() => void buy()} disabled={sending}>
              {sending ? m.economy_sending() : m.economy_retry_purchase()}
            </Button>
            <CommandStatus status={status} />
          </div>
        )}
        {data.listings.listings.length ? (
          <ul className="divide-y">
            {data.listings.listings.map((listing) => (
              <ItemListing
                key={listing.listingId}
                listing={listing}
                locale={locale}
                canBuy={canBuy && listing.listingId !== ownedListingId && !pending}
                readClock={readClock}
                reviewing={selected === listing.listingId}
                review={() => {
                  setSelected(listing.listingId);
                  setStatus(null);
                }}
                confirm={() => void buy(listing)}
                back={() => setSelected(null)}
              />
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">{m.economy_no_listings()}</p>
        )}
        {canBuy && !pending && <CommandStatus status={status} />}
        <ItemMoves locale={locale} search={search} name="listings" next={data.listings.next} />
      </EconomySection>
      <div className="min-w-0 space-y-4">
        {data.selected && (
          <EconomySection title={m.economy_selected_trade()}>
            <TradeReceipt trade={data.selected} locale={locale} />
          </EconomySection>
        )}
        <EconomySection title={m.economy_your_item_trades()}>
          {data.trades.trades.length ? (
            <ul className="divide-y">
              {data.trades.trades.map((trade) => (
                <li key={trade.tradeId} className="py-3">
                  <TradeReceipt
                    trade={trade}
                    locale={locale}
                    link={economyHref(locale, {
                      kind: 'market',
                      search: { ...search, panel: 'items', receipt: trade.tradeId },
                    })}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">{m.economy_no_item_trades()}</p>
          )}
          <ItemMoves locale={locale} search={search} name="receipts" next={data.trades.next} />
        </EconomySection>
      </div>
    </div>
  );
}
