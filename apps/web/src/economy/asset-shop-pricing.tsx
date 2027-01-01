import { scheduledShopPrice } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { scheduledSale, type ShopPage, type ShopSale } from './asset-shop';
import type { SubmitShop } from './asset-shop-offers';
import { economyAmountInput, parseEconomyAmount } from './amount';
import { EconomyTime } from './frame';

type Offer = ShopPage['offers'][number];

export function SaleSchedule({ sale, locale }: { sale: ShopSale; locale: string }) {
  return (
    <p className="text-sm font-medium">
      {m.economy_shop_scheduled({
        percent: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(sale.bps / 10000),
      })}
      {' · '}
      <EconomyTime time={sale.startsAt} locale={locale} timeZone="UTC" />
      {' – '}
      <EconomyTime time={sale.endsAt} locale={locale} timeZone="UTC" /> UTC
    </p>
  );
}

export function Listing({
  offer,
  submit,
  locale,
  currency,
}: {
  offer: Offer;
  submit: SubmitShop;
  locale: string;
  currency: Pick<ShopPage, 'assetId' | 'scale'>;
}) {
  const [draft, setDraft] = useState(economyAmountInput(locale, offer.price, currency.scale));
  const price = parseEconomyAmount(locale, draft, currency.scale);
  const [enabled, setEnabled] = useState(!!offer.sale);
  const [percent, setPercent] = useState(offer.sale ? String(offer.sale.bps / 100) : '');
  const [start, setStart] = useState(offer.sale?.startsAt.slice(0, -1) ?? '');
  const [end, setEnd] = useState(offer.sale?.endsAt.slice(0, -1) ?? '');
  const id = useId();
  const sale = enabled ? scheduledSale(percent, start, end) : null;
  const changed =
    sale?.bps !== offer.sale?.bps || sale?.startsAt !== offer.sale?.startsAt || sale?.endsAt !== offer.sale?.endsAt;
  const invalid = enabled && !sale;
  function update(active: boolean) {
    if (active && (!price || price.length > 15)) return;
    submit({
      kind: 'listing',
      id: offer.id,
      price: active && price ? price : offer.price,
      stamp: offer.stamp,
      active,
      ...(active && changed ? { sale } : {}),
      key: crypto.randomUUID(),
    });
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <FieldLabel htmlFor={id}>{m.economy_asking_price({ asset: currency.assetId })}</FieldLabel>
        <Input
          id={id}
          className="w-44"
          inputMode={currency.scale ? 'decimal' : 'numeric'}
          aria-invalid={!price || price.length > 15}
          placeholder={economyAmountInput(locale, '1', currency.scale)}
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
        />
        <FieldLabel htmlFor={id + '-sale'}>
          <Checkbox id={id + '-sale'} checked={enabled} onCheckedChange={(next) => setEnabled(next === true)} />
          {m.economy_shop_schedule()}
        </FieldLabel>
      </div>
      {enabled && (
        <>
          <div className="grid gap-3 @3xl:grid-cols-[1fr_2fr_2fr]">
            <div className="min-w-0 space-y-1">
              <FieldLabel htmlFor={id + '-percent'}>{m.economy_shop_percent()}</FieldLabel>
              <Input
                id={id + '-percent'}
                type="number"
                min="0.01"
                max="99.99"
                step="0.01"
                value={percent}
                onChange={(event) => setPercent(event.currentTarget.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <FieldLabel htmlFor={id + '-start'}>{m.economy_shop_starts()} (UTC)</FieldLabel>
              <Input
                id={id + '-start'}
                type="datetime-local"
                step="0.001"
                value={start}
                onChange={(event) => setStart(event.currentTarget.value)}
              />
            </div>
            <div className="min-w-0 space-y-1">
              <FieldLabel htmlFor={id + '-end'}>{m.economy_shop_ends()} (UTC)</FieldLabel>
              <Input
                id={id + '-end'}
                type="datetime-local"
                step="0.001"
                value={end}
                onChange={(event) => setEnd(event.currentTarget.value)}
              />
            </div>
          </div>
          {sale && price && price.length <= 15 && (
            <p className="text-sm">
              {m.economy_shop_sale_example({
                price:
                  economyAmountInput(locale, scheduledShopPrice(price, sale.bps), currency.scale) +
                  ' ' +
                  currency.assetId,
              })}
            </p>
          )}
          {invalid && <p className="text-sm text-muted-foreground">{m.economy_shop_sale_help()}</p>}
        </>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          className="ui-control-sm"
          size="sm"
          disabled={invalid || !price || price.length > 15 || (offer.active && price === offer.price && !changed)}
          onClick={() => update(true)}
        >
          {!offer.active
            ? m.economy_list_item()
            : !enabled && offer.sale && price === offer.price
              ? m.economy_shop_stop_sale()
              : m.economy_shop_save_price()}
        </Button>
        {offer.active && (
          <Button className="ui-control-sm" variant="outline" size="sm" onClick={() => update(false)}>
            {m.economy_cancel_listing()}
          </Button>
        )}
      </div>
    </div>
  );
}
