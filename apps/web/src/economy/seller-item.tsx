import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { isNativeEconomyId, isPositiveUnits } from './address';
import { formatEconomyAmount } from './amount';
import { pendingCommand, type SellerCommand } from './commands';
import { EconomyFacts, EconomySection, EconomyTime } from './frame';
import type { ItemViewData, SellerViewData } from './native';
import { CommandStatus, type SubmitEconomyCommand } from './spot-order-form';

type Listing = ItemViewData['listings']['listings'][number];
type SellerActionStatus = Parameters<typeof CommandStatus>[0]['status'];
const inputStyle = 'w-full rounded-md border bg-background px-2 py-1.5 text-sm text-foreground';
const listingStatus = {
  open: m.economy_resting,
  cancelled: m.economy_cancelled,
  purchased: m.economy_listing_purchased,
};

function ListingFacts({ listing, locale }: { listing: Listing; locale: string }) {
  return (
    <EconomyFacts
      entries={[
        [m.economy_listing_id(), <code>{listing.listingId}</code>],
        [m.economy_status(), listingStatus[listing.status]()],
        [m.economy_asset_minor_units({ asset: listing.assetId }), formatEconomyAmount(locale, listing.amount)],
        [
          m.economy_expires_at(),
          <EconomyTime time={new Date(Number(listing.expiresAt)).toISOString()} locale={locale} />,
        ],
      ]}
    />
  );
}

export function SellerItemView({
  data,
  subject,
  locale,
  canList,
  canCancel,
  findItem,
  submit,
  readAccepted,
}: {
  data: SellerViewData;
  subject: string;
  locale: string;
  canList: boolean;
  canCancel: boolean;
  findItem: (item: string) => void;
  submit: SubmitEconomyCommand;
  readAccepted: (command: SellerCommand, listingId: string) => void;
}) {
  const owned = data.ownedItem.kind === 'ready' ? data.ownedItem.item : null;
  const [itemId, setItemId] = useState(owned?.itemId ?? '');
  const [asset, setAsset] = useState('');
  const [amount, setAmount] = useState('');
  const [pending, setPending] = useState<SellerCommand | null>(
    () =>
      (canCancel ? pendingCommand(subject, 'cancel-listing').read() : null) ??
      (canList ? pendingCommand(subject, 'list-item').read() : null),
  );
  const [status, setStatus] = useState<SellerActionStatus>(pending ? 'uncertain' : null);
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);
  const listing = owned?.listing ?? null;
  const listable = owned && !listing && owned.marketable && !owned.reserved;

  async function send(command: SellerCommand) {
    if (inFlight.current || !(command.kind === 'list-item' ? canList : canCancel)) return;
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
    if (result.kind === 'accepted') readAccepted(command, result.id);
  }

  function lookUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isNativeEconomyId(itemId)) findItem(itemId);
  }

  function list(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!owned || !listable || pending || !isNativeEconomyId(asset) || !isPositiveUnits(amount)) return;
    void send({
      kind: 'list-item',
      item: owned.itemId,
      generation: owned.generation,
      asset,
      amount,
      key: crypto.randomUUID(),
    });
  }

  function cancel() {
    if (listing?.status !== 'open' || !owned || pending) return;
    void send({
      kind: 'cancel-listing',
      item: owned.itemId,
      listing: listing.listingId,
      revision: listing.revision,
      key: crypto.randomUUID(),
    });
  }

  return (
    <EconomySection title={m.economy_sell_item()}>
      {pending && (pending.kind === 'list-item' ? canList : canCancel) && (
        <div className="space-y-3 rounded-md bg-muted p-3">
          <EconomyFacts
            entries={[
              [m.economy_owned_item_id(), <code>{pending.item}</code>],
              pending.kind === 'list-item'
                ? [m.economy_asset_minor_units({ asset: pending.asset }), formatEconomyAmount(locale, pending.amount)]
                : [m.economy_listing_id(), <code>{pending.listing}</code>],
            ]}
          />
          <Button type="button" size="sm" disabled={sending} onClick={() => void send(pending)}>
            {sending
              ? m.economy_sending()
              : pending.kind === 'list-item'
                ? m.economy_retry_listing()
                : m.economy_retry_listing_cancel()}
          </Button>
        </div>
      )}
      <form className="flex flex-wrap items-end gap-3" onSubmit={lookUp}>
        <label className="w-full space-y-1 text-sm sm:max-w-sm">
          <span>{m.economy_owned_item_id()}</span>
          <input
            className={inputStyle}
            maxLength={64}
            required
            value={itemId}
            onChange={(event) => setItemId(event.currentTarget.value)}
          />
        </label>
        <Button type="submit" size="sm" variant="outline" disabled={!isNativeEconomyId(itemId)}>
          {m.economy_find_owned_item()}
        </Button>
      </form>
      {data.ownedItem.kind === 'missing' && (
        <p className="text-sm" role="status">
          {m.economy_item_not_found()}
        </p>
      )}
      {data.cancelledListing && (
        <div className="rounded-md border p-3">
          <ListingFacts listing={data.cancelledListing} locale={locale} />
        </div>
      )}
      {listing && (
        <div className="space-y-3 rounded-md border p-3">
          <ListingFacts listing={listing} locale={locale} />
          {listing.status === 'cancelled' && owned?.reserved && (
            <p className="text-sm text-muted-foreground" role="status">
              {m.economy_releasing_item()}
            </p>
          )}
          {canCancel && listing.status === 'open' && (
            <Button type="button" size="sm" variant="outline" disabled={!!pending} onClick={cancel}>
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
      {canList && listable && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={list}>
          <label className="w-full space-y-1 text-sm sm:max-w-56">
            <span>{m.economy_listing_asset()}</span>
            <input
              className={inputStyle}
              maxLength={64}
              required
              value={asset}
              disabled={!!pending}
              onChange={(event) => setAsset(event.currentTarget.value)}
            />
          </label>
          <label className="w-full space-y-1 text-sm sm:max-w-56">
            <span>{m.economy_listing_price()}</span>
            <input
              className={inputStyle}
              inputMode="numeric"
              maxLength={19}
              required
              value={amount}
              disabled={!!pending}
              onChange={(event) => setAmount(event.currentTarget.value)}
            />
          </label>
          <Button type="submit" size="sm" disabled={!!pending || !isNativeEconomyId(asset) || !isPositiveUnits(amount)}>
            {m.economy_list_item()}
          </Button>
        </form>
      )}
      <CommandStatus status={status} />
    </EconomySection>
  );
}
