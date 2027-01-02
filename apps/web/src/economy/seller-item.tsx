import { Button } from '@rezics/ui/shadcn/button';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { marketPages, type MarketSearch } from './address';
import { assetAmount, parseEconomyAmount } from './amount';
import { AmountInput } from './amount-input';
import { itemReview, pendingCommand, type SellerCommand } from './commands';
import { EconomyFacts, EconomyNotice, EconomySection, EconomyTime, PageMoves } from './frame';
import { ItemIdentity } from './item-identity';
import { advanceListingRelease, type ListingRelease } from './listing-release';
import { useReceiptStatus } from './receipt-status';
import { MarketChoice } from './market-choice';
import type { ItemViewData, SellerViewData } from './native';
import { SellerChoice, type ChooseCopy } from './seller-choice';
import { CommandStatus, type SubmitEconomyCommand } from './spot-order-form';

type Listing = ItemViewData['listings']['listings'][number];
type Owned = Extract<SellerViewData['ownedItem'], { kind: 'ready' }>['item'];
type Assets = Extract<SellerViewData['paymentAssets'], { kind: 'ready' }>['value'];
type SellerActionStatus = Parameters<typeof CommandStatus>[0]['status'];
const listingStatus = {
  open: m.economy_resting,
  cancelled: m.economy_cancelled,
  purchased: m.economy_listing_purchased,
};

function ListingFacts({ listing, locale }: { listing: Listing; locale: string }) {
  return (
    <div className="space-y-1">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 font-medium">
          <span>{listingStatus[listing.status]()}</span>
          <ResourceIdentifier value={listing.listingId} label={m.economy_listing_id()} locale={locale} />
        </p>
        <strong className="ms-auto min-w-0 text-end tabular-nums">
          {assetAmount(locale, listing, listing.amount)}
        </strong>
      </div>
      {listing.status === 'open' && (
        <p className="text-sm text-muted-foreground">
          {m.economy_expires_at()} ·{' '}
          <EconomyTime time={new Date(Number(listing.expiresAt)).toISOString()} locale={locale} />
        </p>
      )}
    </div>
  );
}

function ListingForm({
  selection,
  owned,
  page,
  search,
  locale,
  send,
}: {
  selection: ReactNode;
  owned: Owned;
  page: Assets;
  search: MarketSearch;
  locale: string;
  send: (command: SellerCommand) => Promise<void>;
}) {
  const [asset, setAsset] = useState(page.assets[0]?.assetId ?? '');
  const [draft, setDraft] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const edited = useRef(false);
  useLayoutEffect(() => {
    if (reviewing) heading.current?.focus();
    else if (edited.current) form.current?.querySelector('input:not([type=hidden])')?.focus();
  }, [reviewing]);
  const currency = page.assets.find((row) => row.assetId === asset);
  const amount = currency && parseEconomyAmount(locale, draft, currency.scale);
  if (reviewing && currency && amount) {
    return (
      <section aria-label={m.economy_review_listing()} className="space-y-3">
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-32 font-semibold">
          {m.economy_review_listing()}
        </h3>
        <ItemIdentity item={owned} locale={locale} />
        <EconomyFacts entries={[[m.economy_market_price(), assetAmount(locale, currency, amount)]]} />
        <p className="text-sm text-muted-foreground">{m.economy_listing_terms()}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="ui-control"
            type="button"
            onClick={() =>
              void send({
                kind: 'list-item',
                item: owned.itemId,
                generation: owned.generation,
                asset,
                amount,
                key: crypto.randomUUID(),
                review: itemReview({ ...owned, ...currency }, amount),
              })
            }
          >
            {m.economy_list_item()}
          </Button>
          <Button
            className="ui-control-sm"
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              edited.current = true;
              setReviewing(false);
            }}
          >
            {m.economy_back()}
          </Button>
        </div>
      </section>
    );
  }
  return (
    <>
      {selection}
      <form
        className="space-y-3"
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          if (amount) setReviewing(true);
        }}
      >
        {currency ? (
          <MarketChoice
            label={m.economy_listing_asset()}
            value={asset}
            onChange={(next) => {
              setAsset(next);
              setDraft('');
            }}
            choices={page.assets.map(({ assetId }) => ({ value: assetId, label: assetId }))}
          />
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {m.economy_no_payment_assets()}
          </p>
        )}
        <PageMoves
          locale={locale}
          section={{ id: 'market-sell', title: m.economy_listing_asset() }}
          {...marketPages(search, 'assets', page.next)}
        />
        {currency && (
          <>
            <AmountInput
              label={m.economy_asking_price({ asset })}
              locale={locale}
              scale={currency.scale}
              value={draft}
              change={setDraft}
              disabled={false}
            />
            <Button className="ui-control" type="submit" disabled={!amount}>
              {m.economy_review_listing()}
            </Button>
          </>
        )}
      </form>
    </>
  );
}

export function SellerItemView({
  data,
  search,
  subject,
  locale,
  canList,
  canCancel,
  canPrice,
  readAt,
  readRelease,
  findItem,
  submit,
  readAccepted,
}: {
  data: SellerViewData;
  search: MarketSearch;
  subject: string;
  locale: string;
  canList: boolean;
  canCancel: boolean;
  canPrice: boolean;
  readAt: number;
  readRelease?: (itemId: string, signal: AbortSignal) => Promise<ListingRelease>;
  findItem: ChooseCopy;
  submit: SubmitEconomyCommand;
  readAccepted: (command: SellerCommand, listingId: string) => void;
}) {
  const owned = data.ownedItem.kind === 'ready' ? data.ownedItem.item : null;
  const [pending, setPending] = useState<SellerCommand | null>(
    () =>
      (canCancel ? pendingCommand(subject, 'cancel-listing').read() : null) ??
      (canList ? pendingCommand(subject, 'list-item').read() : null),
  );
  const [status, setStatus] = useState<SellerActionStatus>(pending ? 'uncertain' : null);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const feedback = useRef<HTMLDivElement>(null);
  const listing = owned?.listing ?? null;
  const custody = useReceiptStatus(
    owned,
    readAt,
    (item) =>
      item.reserved &&
      item.itemId === search.item &&
      item.listing?.status === 'cancelled' &&
      item.listing.listingId === search.cancelledListing &&
      item.listing.itemId === item.itemId &&
      item.listing.generation === item.generation,
    readRelease && !pending && !sending
      ? async (item, signal) => advanceListingRelease(item, await readRelease(item.itemId, signal))
      : undefined,
  );
  const listable = owned && !listing && owned.marketable && !owned.reserved;
  useLayoutEffect(() => {
    if (status && status !== 'accepted') feedback.current?.focus();
  }, [status, sending]);

  async function send(command: SellerCommand) {
    if (inFlight.current || !(command.kind === 'list-item' ? canList : canCancel)) return;
    const storage = pendingCommand(subject, command.kind);
    if (!storage.retain(command)) {
      setStatus('storage-unavailable');
      return;
    }
    inFlight.current = true;
    setPending(command);
    setStatus(null);
    setSending(true);
    const result = await submit(command);
    inFlight.current = false;
    setSending(false);
    setStatus(result.kind);
    if (result.kind === 'uncertain' || result.kind === 'denied') return;
    storage.accept(command);
    setPending(null);
    if (result.kind === 'accepted') readAccepted(command, result.id);
  }

  const selection = (
    <>
      <SellerChoice
        data={data}
        search={search}
        locale={locale}
        findItem={findItem}
        disabled={status === 'accepted'}
        canList={canList}
        canChange={canList || canCancel}
      />
      {owned && data.cancelledListing && <ListingFacts listing={data.cancelledListing} locale={locale} />}
    </>
  );
  return (
    <EconomySection id="market-sell" title={m.economy_sell_item()}>
      {pending ? (
        <div ref={feedback} tabIndex={-1} className="scroll-mt-32 space-y-3 border-s-2 ps-4">
          {pending.review ? (
            <>
              <ItemIdentity item={pending.review} locale={locale} />
              <p className="font-semibold tabular-nums">{assetAmount(locale, pending.review, pending.review.amount)}</p>
            </>
          ) : (
            <ResourceIdentifier value={pending.item} locale={locale} />
          )}
          <CommandStatus status={status} />
          <Button
            className="ui-control-sm"
            type="button"
            size="sm"
            disabled={sending}
            onClick={() => void send(pending)}
          >
            {sending
              ? m.economy_sending()
              : pending.kind === 'list-item'
                ? m.economy_retry_listing()
                : m.economy_retry_listing_cancel()}
          </Button>
        </div>
      ) : (
        <>
          {status && (
            <div ref={feedback} tabIndex={-1} className="scroll-mt-32">
              <CommandStatus status={status} />
            </div>
          )}
          {status !== 'accepted' && canList && listable && data.paymentAssets?.kind === 'ready' ? (
            <ListingForm
              selection={selection}
              key={JSON.stringify(data.paymentAssets.value)}
              page={data.paymentAssets.value}
              owned={owned}
              search={search}
              locale={locale}
              send={send}
            />
          ) : (
            selection
          )}
          {listing && (
            <div className="space-y-3">
              <ListingFacts listing={listing} locale={locale} />
              {listing.status === 'cancelled' && owned?.reserved && (
                <>
                  <p className="text-sm text-muted-foreground" role="status">
                    {custody?.reserved === false ? m.economy_auction_item_released() : m.economy_releasing_item()}
                  </p>
                  {custody?.reserved === false && custody.marketable && canList && canPrice && (
                    <Button
                      className="ui-control-sm"
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => findItem(owned.itemId)}
                    >
                      {m.economy_prepare_listing()}
                    </Button>
                  )}
                </>
              )}
              {status !== 'accepted' && canCancel && listing.status === 'open' && (
                <Button
                  className="ui-control-sm"
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void send({
                      kind: 'cancel-listing',
                      item: listing.itemId,
                      listing: listing.listingId,
                      revision: listing.revision,
                      key: crypto.randomUUID(),
                      review: itemReview(listing, listing.amount),
                    })
                  }
                >
                  {m.economy_cancel_listing()}
                </Button>
              )}
            </div>
          )}
          {owned && !listing && !listable && (
            <p className="text-sm text-muted-foreground">
              {owned.reserved ? m.economy_item_reserved() : m.economy_item_not_marketable()}
            </p>
          )}
          {canList && listable && data.paymentAssets?.kind !== 'ready' && <EconomyNotice kind="unavailable" />}
        </>
      )}
    </EconomySection>
  );
}
