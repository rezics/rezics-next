import { reviewedLines } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { formatEconomyAmount } from './amount';
import type { ShopCommand, ShopOrder, ShopPage, ShopQuote } from './asset-shop';
import { EconomyFacts } from './frame';

type Offer = ShopPage['offers'][number];
export type SubmitShop = (command: ShopCommand) => void;

export function Terms({ offer }: { offer: ShopOrder['offer'] }) {
  const { license } = offer;
  const yesNo = (value: boolean) => (value ? m.economy_yes() : m.economy_no());
  return (
    <div className="grid gap-3 text-sm @3xl:grid-cols-2">
      <div className="space-y-2">
        <p className="font-semibold">{license.name}</p>
        <p className="whitespace-pre-wrap">{license.terms}</p>
        <EconomyFacts
          entries={[
            [m.economy_shop_commercial(), yesNo(license.commercial)],
            [m.economy_shop_modify(), yesNo(license.modify)],
            [m.economy_shop_redistribute(), yesNo(license.redistribute)],
            [m.economy_shop_attribution(), yesNo(license.attribution)],
            [m.economy_shop_training(), yesNo(license.training)],
            [m.economy_shop_seats(), license.seats],
          ]}
        />
      </div>
      <div className="space-y-2">
        <p>
          <code>{offer.id}</code> · {offer.kind} · {offer.version}
        </p>
        <EconomyFacts
          entries={[
            [m.economy_shop_product(), <code>{offer.productId}</code>],
            [m.economy_shop_target(), <code>{offer.targetId}</code>],
          ]}
        />
        {offer.requires.length > 0 && <p>{m.economy_shop_requires({ items: offer.requires.join(', ') })}</p>}
        {offer.files.map((file) => (
          <div key={file.sha256}>
            <p>
              {file.name} · {file.size} B
            </p>
            <code className="text-xs text-muted-foreground">SHA-256 {file.sha256}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

function Listing({ offer, submit }: { offer: Offer; submit: SubmitShop }) {
  const [price, setPrice] = useState(offer.price);
  const id = useId();
  function update(active: boolean) {
    submit({
      kind: 'listing',
      id: offer.id,
      price: active ? price : offer.price,
      stamp: offer.stamp,
      active,
      key: crypto.randomUUID(),
    });
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <FieldLabel htmlFor={id}>{m.economy_listing_price()}</FieldLabel>
      <Input
        id={id}
        className="w-44"
        inputMode="numeric"
        maxLength={15}
        value={price}
        onChange={(event) => setPrice(event.currentTarget.value)}
      />
      <Button
        className="ui-control-sm"
        size="sm"
        disabled={!/^[1-9][0-9]{0,14}$/.test(price) || (offer.active && price === offer.price)}
        onClick={() => update(true)}
      >
        {offer.active ? m.economy_shop_save_price() : m.economy_list_item()}
      </Button>
      {offer.active && (
        <Button className="ui-control-sm" variant="outline" size="sm" onClick={() => update(false)}>
          {m.economy_cancel_listing()}
        </Button>
      )}
    </div>
  );
}

export function ShopOffers({
  page,
  locale,
  seller,
  canEdit,
  quote,
  preview,
  submit,
}: {
  page: ShopPage;
  locale: string;
  seller: boolean;
  canEdit: boolean;
  quote: ShopQuote | null;
  preview: (ids: string[] | null) => void;
  submit: SubmitShop;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [accepted, setAccepted] = useState<ShopQuote | null>(null);
  const id = useId();
  const units = (value: string) => formatEconomyAmount(locale, value);
  if (quote) {
    const lines = reviewedLines(page, quote, ids);
    return (
      <div className="space-y-4">
        <h3 className="font-semibold">{m.economy_review_purchase()}</h3>
        {lines ? (
          <>
            <ul className="divide-y">
              {lines.map(({ offer, units: amount, required }) => (
                <li key={offer.id} className="space-y-3 py-3">
                  <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <h4>
                      {offer.title}
                      {required && <span> · {m.economy_shop_required()}</span>}
                    </h4>
                    <span>
                      {offer.owned && m.economy_shop_owned() + ' · '}
                      {units(amount)}
                    </span>
                  </div>
                  <Terms offer={offer} />
                </li>
              ))}
            </ul>
            {quote.cycles.map((group) => (
              <p key={group.join(',')}>{m.economy_shop_cycle({ items: group.join(' → ') })}</p>
            ))}
            <p className="font-semibold">
              {m.economy_shop_total({
                amount: m.economy_amount_and_asset({ asset: quote.assetId, amount: units(quote.total) }),
              })}
            </p>
            {quote.total !== '0' && (
              <>
                <p className="text-sm">{m.economy_shop_policy()}</p>
                <FieldLabel htmlFor={id}>
                  <Checkbox
                    id={id}
                    checked={accepted === quote}
                    onCheckedChange={(checked) => setAccepted(checked ? quote : null)}
                  />
                  {m.economy_shop_agree()}
                </FieldLabel>
                <Button
                  className="ui-control-sm me-2"
                  size="sm"
                  disabled={accepted !== quote}
                  onClick={() =>
                    submit({ kind: 'checkout', key: crypto.randomUUID(), ids, quote: quote.quote, acceptTerms: true })
                  }
                >
                  {m.economy_confirm_purchase()}
                </Button>
              </>
            )}
          </>
        ) : (
          <p role="alert">{m.economy_shop_changed()}</p>
        )}
        <Button
          className="ui-control-sm"
          size="sm"
          variant="outline"
          onClick={() => {
            setAccepted(null);
            preview(null);
          }}
        >
          {m.economy_back()}
        </Button>
      </div>
    );
  }
  if (!page.offers.length) return <p>{m.economy_no_listings()}</p>;
  return (
    <>
      {seller && (
        <p className="text-sm">
          {m.economy_shop_fee({
            rate: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
              page.feeBps / 10000,
            ),
          })}
        </p>
      )}
      <ul className="divide-y">
        {page.offers.map((offer) => {
          const title = (
            <span>
              {offer.title} · {offer.version}
            </span>
          );
          const checked = ids.includes(offer.id);
          return (
            <li className="space-y-2 py-3" key={offer.stamp}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
                {!seller && canEdit && offer.active && !offer.owned ? (
                  <FieldLabel className="font-semibold" htmlFor={id + '-' + offer.id}>
                    <Checkbox
                      id={id + '-' + offer.id}
                      checked={checked}
                      disabled={!checked && ids.length >= 8}
                      onCheckedChange={(value) =>
                        setIds(value ? [...ids, offer.id] : ids.filter((id) => id !== offer.id))
                      }
                    />
                    {title}
                  </FieldLabel>
                ) : (
                  title
                )}
                <span>
                  {offer.owned ? (
                    m.economy_shop_owned()
                  ) : (
                    <>
                      {!offer.active && m.economy_shop_unlisted() + ' · '}
                      {units(offer.price)}
                    </>
                  )}
                </span>
              </div>
              <details>
                <summary className="cursor-pointer py-1 text-sm font-medium">{m.economy_shop_terms()}</summary>
                <Terms offer={offer} />
              </details>
              {seller && canEdit && <Listing offer={offer} submit={submit} />}
            </li>
          );
        })}
      </ul>
      {!seller && canEdit && (
        <Button
          className="ui-control-sm"
          size="sm"
          disabled={!ids.length}
          onClick={() => {
            setAccepted(null);
            preview(ids);
          }}
        >
          {m.economy_review_purchase()} ({ids.length}/8)
        </Button>
      )}
    </>
  );
}
