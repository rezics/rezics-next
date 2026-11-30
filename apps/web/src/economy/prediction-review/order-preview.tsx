import { useState } from 'react';
import { useRetryWait } from '../../kernel/use-retry-wait';
import { m } from '../../paraglide/messages.js';
import { isPositiveUnits } from '../address';
import { formatEconomyAmount } from '../amount';
import { EconomyFacts, EconomySection } from '../frame';
import type { PredictionViewData } from '../native';

const controlClass = 'w-full rounded-md border bg-background px-2 py-1.5 text-sm text-foreground';
// Leave one extra character so an overlong paste cannot become a valid stake through truncation.
const stakeInputLength = 20;

export function PredictionOrderPreview({
  market,
  locale,
}: {
  market: Pick<PredictionViewData, 'assetId' | 'closesAt' | 'closeZone' | 'collateralCap'>;
  locale: string;
}) {
  const { assetId, closesAt, closeZone, collateralCap } = market;
  const expiresAt = Date.parse(closesAt);
  const beforeClose = useRetryWait(Number.isFinite(expiresAt) ? expiresAt : undefined);
  const [side, setSide] = useState<'yes' | 'no'>('yes');
  const [stake, setStake] = useState('');
  const [opposingStake, setOpposingStake] = useState('');

  if (!beforeClose)
    return (
      <EconomySection title={m.economy_prediction_order_preview()}>
        <p role="status" className="text-sm text-muted-foreground">
          {m.economy_prediction_preview_expired()}
        </p>
      </EconomySection>
    );

  const cap = isPositiveUnits(collateralCap) ? BigInt(collateralCap) : 0n;
  if (cap < 2n) return null;
  const own = isPositiveUnits(stake) ? BigInt(stake) : null;
  const opposing = isPositiveUnits(opposingStake) ? BigInt(opposingStake) : null;
  const total = own !== null && opposing !== null ? own + opposing : null;
  const stakeInvalid = stake !== '' && (own === null || own >= cap);
  const opposingInvalid = opposingStake !== '' && (opposing === null || opposing >= cap);
  const exceedsCap = total !== null && total > cap;
  const units = (value: bigint) =>
    m.economy_amount_and_asset({ amount: formatEconomyAmount(locale, value.toString()), asset: assetId });
  const expiryLabel = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
    timeZone: closeZone,
    timeZoneName: 'shortOffset',
  }).format(expiresAt);

  return (
    <EconomySection title={m.economy_prediction_order_preview()}>
      <p className="text-sm text-muted-foreground">{m.economy_prediction_preview_help({ asset: assetId })}</p>
      <EconomyFacts
        entries={[
          [m.economy_expires_at(), <time dateTime={closesAt}>{expiryLabel}</time>],
          [m.economy_prediction_cap(), units(cap)],
        ]}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm sm:col-span-2">
          <span>{m.economy_side()}</span>
          <select
            className={controlClass}
            value={side}
            onChange={(event) => setSide(event.currentTarget.value === 'no' ? 'no' : 'yes')}
          >
            <option value="yes">{m.economy_yes()}</option>
            <option value="no">{m.economy_no()}</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>{m.economy_prediction_stake()}</span>
          <input
            className={controlClass}
            inputMode="numeric"
            maxLength={stakeInputLength}
            aria-invalid={stakeInvalid || exceedsCap}
            value={stake}
            onChange={(event) => setStake(event.currentTarget.value)}
          />
        </label>
        <label className="space-y-1 text-sm">
          <span>{m.economy_prediction_opposing_stake()}</span>
          <input
            className={controlClass}
            inputMode="numeric"
            maxLength={stakeInputLength}
            aria-invalid={opposingInvalid || exceedsCap}
            value={opposingStake}
            onChange={(event) => setOpposingStake(event.currentTarget.value)}
          />
        </label>
      </div>
      <div aria-live="polite">
        {stakeInvalid || opposingInvalid || exceedsCap ? (
          <p className="text-sm">{m.economy_prediction_preview_bounds({ cap: units(cap) })}</p>
        ) : own !== null && total !== null ? (
          <EconomyFacts
            entries={[
              [m.economy_prediction_preview_cost(), units(own)],
              [m.economy_fee_units({ asset: assetId }), formatEconomyAmount(locale, '0')],
              [m.economy_prediction_preview_yes(), units(side === 'yes' ? total : 0n)],
              [m.economy_prediction_preview_no(), units(side === 'no' ? total : 0n)],
              [m.economy_prediction_preview_void(), units(own)],
            ]}
          />
        ) : null}
      </div>
    </EconomySection>
  );
}
