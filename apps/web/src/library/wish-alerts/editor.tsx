import { wishRows } from '@rezics/client';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useRef, useState } from 'react';
import { formatEconomyAmount, parseEconomyAmount } from '../../economy/amount';
import type { ShopPage } from '../../economy/asset-shop';
import { m } from '../../paraglide/messages.js';
import { useAdvancedSearch } from '../../search/advanced-admission';
import { LANGUAGE_CODE } from '../../subject/language';
import { gameRelease, gameWork } from '../playlog';
import { isAssetShelf } from '../asset-shelf';
import { subscribe } from './device';
import { currentOffers, type Reader } from './observe';
import type { AlertCondition, AlertTarget } from './rules';

export function alertName(rule: AlertCondition, locale: string) {
  if (rule.kind === 'price')
    return [
      rule.offerId,
      rule.version,
      shortenIdentifier(rule.targetId),
      rule.license,
      rule.region,
      m.library_alert_limit(),
      formatEconomyAmount(locale, rule.limit, rule.scale),
      rule.assetId,
    ]
      .filter(Boolean)
      .join(' · ');
  if (rule.kind === 'language') return m.rw_catalogue_code_language_pack() + ' · ' + rule.language;
  return rule.kind === 'demo' ? m.work_role_demo() : m.catalogue_file_release();
}

export function Frequency({ hours, change }: { hours: number; change(hours: number): void }) {
  return (
    <ChoiceField
      label={m.library_alert_frequency()}
      value={String(hours)}
      onValueChange={(value) => change(Number(value))}
      items={[1, 6, 24, 168].map((value) => ({
        value: String(value),
        label: m.library_alert_hours({ hours: value }),
      }))}
    />
  );
}

function priceLimit(value: string, scale: number, locale: string) {
  return value.trim() === '0' ? '0' : parseEconomyAmount(locale, value, scale);
}

type Props = Reader & { target: AlertTarget; isCurrent(): boolean };

export function WishAlertEditor(props: Props) {
  const { target } = props;
  const [expanded, expand] = useState(false);
  const game = target.type === gameWork || target.type === gameRelease;
  if (!game && !isAssetShelf(target.type)) return null;
  return (
    <NativeDisclosure label={m.library_alert_title()} onToggle={(event) => expand(event.currentTarget.open)}>
      {expanded && <AlertForm {...props} game={game} />}
    </NativeDisclosure>
  );
}

function AlertForm({ viewer, csrf, target, locale, game, isCurrent }: Props & { game: boolean }) {
  const advanced = useAdvancedSearch();
  const saving = useRef(false);
  const [kind, select] = useState(game ? 'release' : 'price');
  const [language, setLanguage] = useState(locale);
  const [hours, setHours] = useState(24);
  const [price, setPrice] = useState('');
  const [offerId, setOffer] = useState('');
  const [shop, setShop] = useState<ShopPage | null>();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  useEffect(() => {
    if (kind !== 'price') return;
    const controller = new AbortController();
    setShop(undefined);
    setOffer('');
    void currentOffers({ viewer, csrf, locale }, controller.signal)
      .catch(() => null)
      .then((page) => {
        if (!controller.signal.aborted) setShop(page);
      });
    return () => controller.abort();
  }, [kind, viewer, csrf, locale]);
  const needsSearch = target.type === gameWork && kind !== 'price';
  const choices = game
    ? [
        { value: 'release', label: m.catalogue_file_release() },
        { value: 'demo', label: m.work_role_demo() },
        ...(advanced ? [{ value: 'language', label: m.rw_catalogue_code_language_pack() }] : []),
      ]
    : [];
  choices.push({ value: 'price', label: m.economy_market_price() });
  const offers = shop ? wishRows(shop, [target.id], new Date().toISOString()) : [];
  const offer = offers.find((item) => item.id === offerId);
  const limit = shop && priceLimit(price, shop.scale, locale);
  const condition: AlertCondition | undefined =
    kind === 'price'
      ? offer && limit && shop
        ? {
            kind: 'price',
            identity: offer.identity,
            offerId: offer.id,
            productId: offer.productId,
            targetId: offer.targetId,
            version: offer.version,
            assetId: offer.assetId,
            license: offer.license,
            scale: shop.scale,
            limit,
          }
        : undefined
      : kind === 'language'
        ? advanced && LANGUAGE_CODE.test(language)
          ? { kind: 'language', language }
          : undefined
        : (!needsSearch || advanced) && (kind === 'release' || kind === 'demo')
          ? { kind }
          : undefined;
  const save = async () => {
    if (!condition || saving.current || !isCurrent()) return;
    saving.current = true;
    setStatus('saving');
    try {
      await subscribe(viewer, target, condition, hours, isCurrent);
      if (isCurrent()) setStatus('saved');
    } catch {
      saving.current = false;
      if (isCurrent()) setStatus('failed');
    }
  };
  return (
    <div className="grid max-w-md min-w-0 gap-2 text-sm wrap-anywhere">
      <p className="text-muted-foreground">{m.library_alert_note()}</p>
      {status === 'saved' ? (
        <p role="status">{m.library_alert_saved()}</p>
      ) : (
        <>
          {game && (
            <ChoiceField label={m.inbox_kind_unknown()} value={kind} onValueChange={select} items={choices} wrap />
          )}
          {needsSearch && !advanced && <p role="status">{m.settings_verification_search_unavailable()}</p>}
          {kind === 'language' && (
            <label className="grid gap-1">
              {m.catalogue_file_language()}
              <Input
                value={language}
                placeholder="en, ja, zh-Hans"
                aria-invalid={!LANGUAGE_CODE.test(language)}
                maxLength={40}
                onChange={(event) => setLanguage(event.target.value)}
              />
            </label>
          )}
          {kind === 'price' &&
            (!shop ? (
              <p role="status">{shop === undefined ? m.candidate_loading() : m.library_alert_failure()}</p>
            ) : !offers.length ? (
              <p role="status">{m.library_asset_no_offers()}</p>
            ) : (
              <>
                <ChoiceField
                  label={m.economy_market_price()}
                  value={offerId}
                  onValueChange={setOffer}
                  wrap
                  items={offers.map((item) => ({
                    value: item.id,
                    label: [
                      item.title,
                      item.version,
                      item.license,
                      item.id,
                      formatEconomyAmount(locale, item.effective, shop.scale),
                      item.assetId,
                    ].join(' · '),
                  }))}
                />
                <label className="grid gap-1">
                  {m.library_alert_limit()} · {shop.assetId}
                  <Input
                    inputMode="decimal"
                    maxLength={48}
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                  />
                </label>
              </>
            ))}
          <Frequency change={setHours} hours={hours} />
          {condition && (
            <p className="border-s-2 ps-2">
              {shortenIdentifier(target.id)} · {alertName(condition, locale)} · {m.library_alert_hours({ hours })}
            </p>
          )}
          {status === 'failed' && <p role="alert">{m.library_alert_failure()}</p>}
          <Button type="button" disabled={!condition || status === 'saving'} onClick={save}>
            {m.feeds_author_updates_subscribe()}
          </Button>
        </>
      )}
      <a
        href={'/' + locale + '/inbox#device-alerts'}
        className="ui-touch-target inline-flex items-center text-destination"
      >
        {m.inbox_heading()}
      </a>
    </div>
  );
}
