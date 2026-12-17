import { Button } from '@rezics/ui/shadcn/button';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { walletStatementEntryHref } from './address';
import { formatEconomyAmount } from './amount';
import type { ShopAdmission, ShopFile, ShopOrder } from './asset-shop';
import { Terms, type SubmitShop } from './asset-shop-offers';
import { EconomyFacts, EconomyLink, EconomyTime } from './frame';

const statuses = { held: m.economy_settlement_pending, settled: m.economy_settled, refunded: m.economy_shop_refunded };

export function ShopReceipt({
  order,
  locale,
  asset,
  seller,
  admission,
  submit,
  download,
}: {
  order: ShopOrder;
  locale: string;
  asset: string;
  seller: boolean;
  admission: ShopAdmission;
  submit: SubmitShop;
  download: (orderId: string, file: ShopFile) => void;
}) {
  const [credit, setCredit] = useState('');
  const [decision, setDecision] = useState<'refund' | 'settle' | null>(null);
  const id = useId();
  const { offer, orderId, revision } = order;
  const units = (value: string) => formatEconomyAmount(locale, value);
  const remaining = BigInt(offer.price) - BigInt(order.refunded);
  const canDownload = !seller && admission.file && order.downloadable;
  const refund = m.economy_shop_refund({ amount: units(String(remaining)) });
  return (
    <li className="space-y-3 py-4">
      <div className="flex flex-wrap justify-between gap-2">
        <h3 className="font-semibold">
          {offer.title} · {offer.version}
        </h3>
        <span>{statuses[order.status]()}</span>
      </div>
      <div className="grid gap-4 @3xl:grid-cols-2">
        <div className="space-y-2 text-sm">
          <p>
            <EconomyTime locale={locale} time={order.createdAt} /> · <code>{orderId}</code>
          </p>
          {order.transactions.map((transaction) => (
            <div key={transaction}>
              <EconomyLink href={walletStatementEntryHref(locale, asset, transaction)}>
                {m.economy_wallet_view_receipt()} · {transaction}
              </EconomyLink>
            </div>
          ))}
        </div>
        <EconomyFacts
          entries={[
            [m.economy_listing_price(), units(offer.price)],
            [m.economy_shop_refunded(), units(order.refunded)],
            [m.economy_fee_units({ asset }), units(order.fee)],
            [m.economy_seller_net(), units(order.proceeds)],
            ...(order.ownShare === null ? [] : ([[m.economy_shop_share(), units(order.ownShare)]] as const)),
          ]}
        />
      </div>
      <details>
        <summary className="cursor-pointer py-1 text-sm font-medium">{m.economy_shop_terms()}</summary>
        <Terms offer={offer} />
      </details>
      {canDownload && (
        <div className="flex flex-wrap gap-2">
          {offer.files.map((file) => (
            <Button
              key={file.sha256}
              className="ui-control-sm h-auto max-w-full whitespace-normal"
              size="sm"
              variant="outline"
              onClick={() => download(orderId, file)}
            >
              {m.economy_shop_download({ file: file.name })}
            </Button>
          ))}
        </div>
      )}
      {!seller && !order.downloadable && order.status !== 'refunded' && <p>{m.economy_shop_unavailable()}</p>}
      {order.status === 'held' && !seller && admission.decide && (
        <div className="space-y-2">
          <p className="text-sm">{m.economy_shop_policy()}</p>
          <div className="flex flex-wrap gap-3">
            {decision ? (
              <>
                <Button
                  className="ui-control-sm"
                  size="sm"
                  onClick={() => submit({ kind: decision, key: crypto.randomUUID(), orderId, revision })}
                >
                  {decision === 'refund' ? refund : m.economy_shop_settle()}
                </Button>
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDecision(null)}>
                  {m.economy_back()}
                </Button>
              </>
            ) : (
              <>
                <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDecision('refund')}>
                  {m.economy_shop_review_refund()}
                </Button>
                {order.downloadable && (
                  <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setDecision('settle')}>
                    {m.economy_shop_review_release()}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {order.status === 'held' && seller && admission.credit && (
        <div className="flex flex-wrap items-center gap-3">
          <FieldLabel htmlFor={id}>{m.economy_shop_credit({ max: units(String(remaining)) })}</FieldLabel>
          <Input
            id={id}
            className="w-44"
            inputMode="numeric"
            maxLength={15}
            value={credit}
            onChange={(event) => setCredit(event.currentTarget.value)}
          />
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={!/^[1-9][0-9]{0,14}$/.test(credit) || BigInt(credit) > remaining}
            onClick={() => submit({ kind: 'credit', orderId, revision, key: crypto.randomUUID(), units: credit })}
          >
            {m.economy_shop_issue()}
          </Button>
        </div>
      )}
    </li>
  );
}
