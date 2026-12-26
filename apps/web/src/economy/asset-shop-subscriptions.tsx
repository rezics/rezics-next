import { ResourceIdentifier } from '../resource-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { walletStatementEntryHref } from './address';
import { assetAmount } from './amount';
import { shopWebFileLimit, type MembershipPage, type ShopFile } from './asset-shop';
import { Terms, type SubmitShop } from './asset-shop-offers';
import { EconomyLink, EconomyTime } from './frame';

type Props = {
  page: MembershipPage;
  locale: string;
  canEdit: boolean;
  delivery: boolean;
  first: boolean;
  submit: SubmitShop;
  navigate: (cursor: string | null) => void;
  download: (subscriptionId: string, offerId: string, file: ShopFile) => void;
};
type Review = MembershipPage['plans'][number];
type Paid = MembershipPage['subscriptions'][number];

function Membership({ entry, paid, props }: { entry: Review; paid?: Paid; props: Props }) {
  const { page, locale, submit, canEdit, delivery, download } = props;
  const { plan, contents, review } = entry;
  const [accept, setAccept] = useState(false);
  const [renew, setRenew] = useState(false);
  const [claim, setClaim] = useState<string>();
  const prefix = useId();
  const units = (amount: string) => assetAmount(locale, page, amount);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 });
  return (
    <li className="space-y-3 py-4 text-sm">
      <div className="flex flex-wrap justify-between gap-2 font-semibold">
        <h3>{plan.title}</h3>
        <span>
          {units(plan.price)} ·{' '}
          {plan.cadence === 'month' ? m.economy_membership_monthly() : m.economy_membership_yearly()}
        </span>
      </div>
      {paid && (
        <div className="space-y-1">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span>{paid.active ? m.economy_membership_active() : m.economy_membership_expired()}</span>
            <ResourceIdentifier
              value={paid.subscriptionId}
              peers={page.subscriptions.map((row) => row.subscriptionId)}
              label={plan.title}
              locale={locale}
            />
          </p>
          <p>
            <EconomyTime time={paid.startsAt} locale={locale} /> – <EconomyTime time={paid.endsAt} locale={locale} />
          </p>
          <p>
            {m.economy_membership_recurring()} · {paid.renewing ? m.economy_yes() : m.economy_no()}
          </p>
          <EconomyLink href={walletStatementEntryHref(locale, page.assetId, paid.transactionId)}>
            {m.economy_wallet_view_receipt()}
          </EconomyLink>
          {paid.renewing && canEdit && (
            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                className="ui-control-sm"
                variant="outline"
                size="sm"
                onClick={() =>
                  submit({
                    kind: 'cancel',
                    subscriptionId: paid.subscriptionId,
                    revision: paid.revision,
                    key: crypto.randomUUID(),
                  })
                }
              >
                {m.economy_membership_cancel()}
              </Button>
              {paid.due && (
                <Button
                  className="ui-control-sm"
                  size="sm"
                  onClick={() =>
                    submit({
                      kind: 'renew',
                      subscriptionId: paid.subscriptionId,
                      revision: paid.revision,
                      key: crypto.randomUUID(),
                    })
                  }
                >
                  {m.economy_membership_renew()} · {units(plan.price)}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      <p className="whitespace-pre-wrap">{plan.terms}</p>
      {plan.keep > 0 && (
        <p>
          {m.economy_membership_allowance()} · {plan.keep}
          {paid && (
            <>
              {' '}
              · {m.economy_membership_available()} · {paid.remainingClaims}
            </>
          )}
        </p>
      )}
      {plan.discountTargets.length > 0 && (
        <div className="space-y-1">
          <p>
            {m.economy_membership_eligible()} ·{' '}
            {plan.discountTargets.map((id) => contents.find((offer) => offer.id === id)?.title ?? id).join(', ')}
          </p>
          {plan.discountBps > 0 && (
            <p>
              {m.economy_shop_discount()} · {percent.format(plan.discountBps / 10000)}
            </p>
          )}
          {plan.credits !== '0' && (
            <p>
              {m.economy_membership_credits()} · {units(paid?.remainingCredits ?? plan.credits)}
            </p>
          )}
        </div>
      )}
      {contents.map((offer) => (
        <div key={offer.id} className="space-y-2">
          <details>
            <summary className="ui-touch-target cursor-pointer font-medium">
              {offer.title} · {m.economy_shop_terms()}
            </summary>
            <Terms locale={locale} offer={offer} />
          </details>
          {paid?.claimed.includes(offer.id) && <p>{m.economy_membership_claimed()}</p>}
          {paid && delivery && paid.downloadable.includes(offer.id) && (
            <div className="flex flex-wrap gap-2">
              {offer.files.map((file) =>
                file.size > shopWebFileLimit ? (
                  <p key={file.sha256}>{m.economy_shop_large_file({ file: file.name })}</p>
                ) : (
                  <Button
                    className="ui-control-sm h-auto max-w-full whitespace-normal"
                    key={file.sha256}
                    size="sm"
                    variant="outline"
                    onClick={() => download(paid.subscriptionId, offer.id, file)}
                  >
                    {m.economy_shop_download({ file: file.name })}
                  </Button>
                ),
              )}
            </div>
          )}
          {paid &&
            canEdit &&
            paid.claimable.includes(offer.id) &&
            (claim === offer.id ? (
              <div className="space-y-2">
                <Terms locale={locale} offer={offer} />
                <Button
                  className="ui-control-sm h-auto max-w-full whitespace-normal"
                  size="sm"
                  onClick={() =>
                    submit({
                      kind: 'claim',
                      subscriptionId: paid.subscriptionId,
                      revision: paid.revision,
                      offerId: offer.id,
                      acceptTerms: true,
                      key: crypto.randomUUID(),
                    })
                  }
                >
                  {m.economy_membership_keep()} · {offer.title}
                </Button>
              </div>
            ) : (
              <Button className="ui-control-sm" variant="outline" size="sm" onClick={() => setClaim(offer.id)}>
                {m.economy_membership_keep()}
              </Button>
            ))}
        </div>
      ))}
      {!paid && canEdit && (
        <>
          <FieldLabel htmlFor={prefix + '-terms'}>
            <Checkbox id={prefix + '-terms'} checked={accept} onCheckedChange={(value) => setAccept(value === true)} />
            {m.economy_membership_agree()}
          </FieldLabel>
          <FieldLabel htmlFor={prefix + '-renew'}>
            <Checkbox id={prefix + '-renew'} checked={renew} onCheckedChange={(value) => setRenew(value === true)} />
            {m.economy_membership_auto()}
          </FieldLabel>
          <Button
            className="ui-control-sm h-auto max-w-full whitespace-normal"
            size="sm"
            disabled={!accept}
            onClick={() =>
              submit({
                kind: 'subscribe',
                planId: plan.id,
                acceptTerms: true,
                review,
                allowRenewal: renew,
                key: crypto.randomUUID(),
              })
            }
          >
            {m.economy_membership_start()} · {units(plan.price)} ·{' '}
            {renew ? m.economy_membership_recurring() : m.economy_membership_once()}
          </Button>
        </>
      )}
    </li>
  );
}

export function ShopSubscriptions(props: Props) {
  const { page, navigate, first } = props;
  const available = first
    ? page.plans.filter(
        ({ plan }) => !page.subscriptions.some((row) => row.plan.id === plan.id && (row.active || row.renewing)),
      )
    : [];
  return (
    <>
      <p className="text-sm text-muted-foreground">{m.economy_shop_test({ asset: page.assetId })}</p>
      {!page.subscriptions.length && !available.length && <p>{m.economy_no_orders()}</p>}
      <ul className="divide-y">
        {page.subscriptions.map((paid) => (
          <Membership key={paid.subscriptionId + ':' + paid.revision} entry={paid} paid={paid} props={props} />
        ))}
        {available.map((plan) => (
          <Membership key={plan.review} entry={plan} props={props} />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {!first && (
          <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => navigate(null)}>
            {m.economy_first_page()}
          </Button>
        )}
        {page.next && (
          <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => navigate(page.next)}>
            {m.economy_next_page()}
          </Button>
        )}
      </div>
    </>
  );
}
