import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { gamePackCandidate } from '@rezics/launcher-contract';
import { reviewedLines } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { type ReactNode, useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { formatEconomyAmount } from './amount';
import {
  filterShopOffers,
  shopCode,
  shopWebFileLimit,
  type ShopCommand,
  type ShopFilter,
  type ShopOrder,
  type ShopPage,
  type ShopQuote,
} from './asset-shop';
import { Listing, SaleSchedule } from './asset-shop-pricing';
import { EconomyFacts, EconomyTime } from './frame';

type Offer = ShopPage['offers'][number];
export type SubmitShop = (command: ShopCommand) => void;

export const kinds = {
  asset: m.economy_shop_asset,
  package: m.economy_shop_package,
  bundle: m.economy_shop_bundle,
  file: m.economy_shop_file,
};

function catalogueLink(locale: string, subjectId: string, label: string) {
  return (
    <a
      href={`/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(subjectId)}`}
      referrerPolicy="no-referrer"
      className="ui-touch-target underline underline-offset-4"
    >
      {label}
    </a>
  );
}

export function Terms({
  offer,
  locale,
  labels,
  sharingNotice = true,
}: {
  offer: ShopOrder['offer'];
  locale: string;
  labels?: Record<string, string> | undefined;
  sharingNotice?: boolean;
}) {
  const { license } = offer;
  const catalogueEntry = (id: string, fallback: string) => {
    const label = labels ? (labels[id] ?? shortenIdentifier(id, [offer.productId, offer.targetId])) : fallback;
    const entry = catalogueLink(locale, id, label);
    if (!labels || offer.productId === offer.targetId || labels[offer.productId] !== labels[offer.targetId])
      return entry;
    return (
      <span className="inline-flex min-w-0 flex-wrap items-baseline gap-x-2">
        {entry}
        <ResourceIdentifier value={id} locale={locale} label={label} peers={[offer.productId, offer.targetId]} />
      </span>
    );
  };
  const yesNo = (value: boolean) => (value ? m.economy_yes() : m.economy_no());
  return (
    <div className="grid gap-3 text-sm @3xl:grid-cols-2">
      <div className="space-y-2">
        <p className="font-semibold">{license.name}</p>
        <p className="whitespace-pre-wrap">{license.terms}</p>
        {sharingNotice && <p className="text-muted-foreground">{m.economy_shop_sharing_unavailable()}</p>}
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
          {kinds[offer.kind]()} · {offer.version} ·{' '}
          <ResourceIdentifier value={offer.id} locale={locale} label={m.economy_shop_code_name()} />
        </p>
        <EconomyFacts
          entries={[
            [m.economy_shop_product(), catalogueEntry(offer.productId, offer.title)],
            [m.economy_shop_target(), catalogueEntry(offer.targetId, offer.version)],
          ]}
        />
        {offer.requires.length > 0 && (
          <p className="flex flex-wrap items-baseline gap-x-2">
            {m.economy_shop_requires()}
            {offer.requires.map((code) => (
              <ResourceIdentifier
                key={code}
                value={code}
                peers={offer.requires}
                label={m.economy_shop_code_name()}
                locale={locale}
              />
            ))}
          </p>
        )}
        {offer.files.map((file) => (
          <div key={file.sha256}>
            <p>
              {file.name} · {file.size} B
            </p>
            <span className="text-xs text-muted-foreground">
              SHA-256 <ResourceIdentifier label="SHA-256" value={file.sha256} locale={locale} />
            </span>
            {/\.zip$/i.test(file.name) && (
              <p>{gamePackCandidate(file) ? m.economy_shop_pack_review() : m.economy_shop_pack_limit()}</p>
            )}
            {file.size > shopWebFileLimit && <p>{m.economy_shop_large_file({ file: file.name })}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function BuyerTerms({
  offer,
  locale,
  membership,
}: {
  offer: ShopOrder['offer'];
  locale: string;
  membership?: 'plan' | 'period' | 'claimed';
}) {
  return (
    <details className="space-y-2 text-sm">
      <NativeDisclosureSummary className="w-fit min-h-8 py-1">
        <span>
          {membership && (
            <span className="block font-semibold">
              {offer.title} · {offer.version}
            </span>
          )}
          <span className="font-medium">{offer.license.name}</span> ·{' '}
          {offer.license.seats === 1
            ? m.economy_shop_one_seat()
            : m.economy_shop_seat_count({ count: offer.license.seats })}
          {membership && membership !== 'plan' && (
            <>
              {' '}
              ·{' '}
              <span className="font-medium">
                {membership === 'claimed' ? m.economy_membership_claimed() : m.economy_membership_period_only()}
              </span>
            </>
          )}
          <span className={membership && membership !== 'plan' ? 'sr-only' : 'text-muted-foreground'}>
            {' '}
            · {m.economy_shop_terms()}
          </span>
          {!membership && (
            <span className="sr-only">
              {' '}
              · {offer.title} · {offer.version}
            </span>
          )}
        </span>
      </NativeDisclosureSummary>
      <Terms offer={offer} locale={locale} />
    </details>
  );
}

export function ShopOffers({
  page,
  shopSubject,
  shopOffer,
  shopStamp,
  orderHistory,
  locale,
  seller,
  canEdit,
  quote,
  preview,
  submit,
}: {
  page: ShopPage;
  shopSubject: string | undefined;
  shopOffer?: string | undefined;
  shopStamp?: string | undefined;
  orderHistory: (offer: Offer) => ReactNode;
  locale: string;
  seller: boolean;
  canEdit: boolean;
  quote: ShopQuote | null;
  preview: (ids: string[] | null, code?: string) => void;
  submit: SubmitShop;
}) {
  const [ids, setIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<ShopFilter>({
    query: shopSubject ?? '',
    owned: false,
    commercial: false,
    kind: '',
  });
  const [code, setCode] = useState('');
  const validCode = !code || shopCode.test(code);
  const [pinned, setPinned] = useState(Boolean(shopSubject && shopOffer && shopStamp));
  const matching = filterShopOffers(page.offers, filter);
  const exact = pinned ? matching.find((offer) => offer.id === shopOffer && offer.targetId === shopSubject) : null;
  const visible = pinned ? (exact ? [exact] : []) : matching;
  const selectable = (offer: Offer) => (offer.owned ? offer.requires.length > 0 : offer.active);
  const checkingRequirements = page.offers.some((offer) => offer.owned && ids.includes(offer.id));
  const [accepted, setAccepted] = useState<ShopQuote | null>(null);
  const id = useId();
  const units = (value: string) => formatEconomyAmount(locale, value, page.scale);
  if (quote) {
    const lines = page.assetId === quote.assetId ? reviewedLines(page, quote, ids) : null;
    return (
      <div className="space-y-4">
        <h3 className="font-semibold">
          {checkingRequirements ? m.economy_shop_check_requirements() : m.economy_review_purchase()}
        </h3>
        {checkingRequirements && lines && (
          <div className="space-y-2 text-sm">
            {lines.some((line) => !line.offer.owned) && (
              <ul className="space-y-1">
                {lines
                  .filter((line) => !line.offer.owned)
                  .map(({ offer, units: amount }) => (
                    <li key={offer.id} className="flex justify-between gap-4">
                      <span className="min-w-0 wrap-anywhere">
                        <bdi>{offer.title}</bdi> · <bdi>{offer.version}</bdi> · <bdi>{offer.license.name}</bdi>
                      </span>
                      <span className="tabular-nums">{units(amount)}</span>
                    </li>
                  ))}
              </ul>
            )}
            <p className="font-semibold">
              {m.economy_shop_total({ amount: units(quote.total) + ' ' + quote.assetId })}
            </p>
            <p>{m.economy_shop_missing_price()}</p>
          </div>
        )}
        {lines ? (
          <>
            <ul className="divide-y">
              {lines.map(({ offer, units: amount, required, discount }, index) => (
                <li key={offer.id} className="space-y-3 py-3">
                  <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <h4>
                      {offer.title}
                      {required && <span> · {m.economy_shop_required()}</span>}
                    </h4>
                    <span>
                      {offer.owned && m.economy_shop_owned() + ' · '}
                      {discount !== '0' && (
                        <>
                          <s className="text-muted-foreground">{units(offer.price)}</s>{' '}
                        </>
                      )}
                      {units(amount)}
                    </span>
                  </div>
                  <Terms offer={offer} locale={locale} sharingNotice={index === 0} />
                </li>
              ))}
            </ul>
            {quote.cycles.map((group) => (
              <p key={group.join(',')}>{m.economy_shop_cycle({ items: group.join(' → ') })}</p>
            ))}
            {code && (
              <p className="text-sm">
                {m.economy_shop_code()} · <code>{code}</code>
              </p>
            )}
            {quote.promotion && (
              <div className="max-w-xl">
                <EconomyFacts
                  entries={[
                    [m.economy_shop_subtotal(), units(quote.subtotal)],
                    [m.economy_shop_promotion(), quote.promotion.label],
                    ...(quote.promotion.endsAt
                      ? ([
                          [m.economy_shop_ends(), <EconomyTime time={quote.promotion.endsAt} locale={locale} />],
                        ] as const)
                      : []),
                    [m.economy_shop_discount(), units(quote.discount)],
                  ]}
                />
              </div>
            )}
            <p className="font-semibold">
              {m.economy_shop_total({
                amount: `${units(quote.total)} ${quote.assetId}`,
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
                    submit({
                      kind: 'checkout',
                      key: crypto.randomUUID(),
                      ids,
                      quote: quote.quote,
                      acceptTerms: true,
                      ...(code ? { code } : {}),
                    })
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
  return (
    <>
      {shopSubject && <p className="text-sm">{catalogueLink(locale, shopSubject, m.economy_shop_origin())}</p>}
      {pinned ? (
        <div className="flex flex-wrap items-center gap-3">
          {exact?.stamp !== shopStamp && <p role="status">{m.economy_shop_selection_changed()}</p>}
          <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => setPinned(false)}>
            {m.economy_shop_compare_variants()}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-auto space-y-1">
              <FieldLabel htmlFor={id + '-find'}>{m.economy_shop_search()}</FieldLabel>
              <Input
                id={id + '-find'}
                type="search"
                maxLength={144}
                value={filter.query}
                onChange={(event) => setFilter({ ...filter, query: event.currentTarget.value })}
              />
            </div>
            <div className="min-w-0">
              <ChoiceField<ShopFilter['kind']>
                label={m.home_kind_label()}
                value={filter.kind}
                onValueChange={(kind) => setFilter({ ...filter, kind })}
                items={[
                  { value: '', label: m.home_kind_all() },
                  ...(Object.keys(kinds) as Offer['kind'][]).map((value) => ({ value, label: kinds[value]() })),
                ]}
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <FieldLabel htmlFor={id + '-commercial'}>
              <Checkbox
                id={id + '-commercial'}
                checked={filter.commercial}
                onCheckedChange={(next) => setFilter({ ...filter, commercial: next === true })}
              />
              {m.economy_shop_commercial()}
            </FieldLabel>
            {!seller && (
              <FieldLabel htmlFor={id + '-owned'}>
                <Checkbox
                  id={id + '-owned'}
                  checked={filter.owned}
                  onCheckedChange={(next) => setFilter({ ...filter, owned: next === true })}
                />
                {m.economy_shop_owned()}
              </FieldLabel>
            )}
            {(filter.kind || filter.owned || filter.commercial || filter.query) && (
              <Button
                size="sm"
                className="ui-control-sm"
                variant="ghost"
                onClick={() => setFilter({ query: '', kind: '', owned: false, commercial: false })}
              >
                {m.refinement_clear()}
              </Button>
            )}
          </div>
        </>
      )}
      {seller && (
        <p className="text-sm">
          {m.economy_shop_fee({
            rate: new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 }).format(
              page.feeBps / 10000,
            ),
          })}
        </p>
      )}
      {!pinned && !visible.length && <p role="status">{m.economy_no_listings()}</p>}
      <ul className="divide-y">
        {visible.map((offer) => {
          const title = (
            <span>
              {offer.title} · {offer.version}
            </span>
          );
          const checked = ids.includes(offer.id);
          return (
            <li className="space-y-2 py-3" key={offer.stamp}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
                {!seller && canEdit && selectable(offer) ? (
                  <FieldLabel className="font-semibold" htmlFor={id + '-offer-' + offer.id}>
                    <Checkbox
                      id={id + '-offer-' + offer.id}
                      checked={checked}
                      disabled={!checked && ids.length >= 8}
                      onCheckedChange={(value) =>
                        setIds(value ? [...ids, offer.id] : ids.filter((id) => id !== offer.id))
                      }
                    />
                    <span>
                      {title}
                      {offer.owned && (
                        <span className="block text-sm font-normal">{m.economy_shop_check_requirements()}</span>
                      )}
                    </span>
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
              {offer.sale && <SaleSchedule sale={offer.sale} locale={locale} />}
              {seller ? (
                <NativeDisclosure label={m.economy_shop_terms()}>
                  <Terms offer={offer} locale={locale} />
                </NativeDisclosure>
              ) : (
                <>
                  <BuyerTerms offer={offer} locale={locale} />
                  {orderHistory(offer)}
                </>
              )}
              {seller && canEdit && <Listing offer={offer} submit={submit} locale={locale} currency={page} />}
            </li>
          );
        })}
      </ul>
      {!seller && canEdit && (ids.length > 0 || visible.some(selectable)) && (
        <div className="space-y-2">
          {ids.length > 0 && (
            <p className="text-sm">
              {ids.map((item) => page.offers.find((offer) => offer.id === item)?.title).join(' · ')}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <FieldLabel htmlFor={id + '-code'}>{m.economy_shop_code()}</FieldLabel>
            <Input
              id={id + '-code'}
              className="w-56"
              maxLength={32}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!validCode}
              value={code}
              onChange={(event) => setCode(event.currentTarget.value.toUpperCase())}
            />
            <Button
              className="ui-control-sm"
              size="sm"
              disabled={!ids.length || !validCode}
              onClick={() => {
                setAccepted(null);
                preview(ids, code);
              }}
            >
              {checkingRequirements ? m.economy_shop_check_requirements() : m.economy_review_purchase()} ({ids.length}
              /8)
            </Button>
          </div>
          {!validCode && <p className="text-sm">{m.economy_shop_code_help()}</p>}
        </div>
      )}
    </>
  );
}
