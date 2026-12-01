import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useRetryWait } from '../../kernel/use-retry-wait';
import { m } from '../../paraglide/messages.js';
import { isPositiveUnits } from '../address';
import { formatEconomyAmount } from '../amount';
import { readCommand, type EconomyCommand } from '../commands';
import { EconomyFacts, EconomySection } from '../frame';
import type { PredictionViewData } from '../native';
import { CommandStatus, type SubmitEconomyCommand } from '../spot-order-form';

type OrderCommand = Extract<EconomyCommand, { kind: 'place-prediction' }>;
type FormStatus = Parameters<typeof CommandStatus>[0]['status'];
type Market = Pick<
  PredictionViewData,
  'marketId' | 'assetId' | 'closesAt' | 'closeZone' | 'collateralCap' | 'acceptingOrders' | 'order' | 'offer'
>;

const controlClass = 'w-full rounded-md border bg-background px-2 py-1.5 text-sm text-foreground';
// Leave one extra character so an overlong paste cannot become a valid stake through truncation.
const stakeInputLength = 20;
const orderStates = {
  waiting: m.economy_prediction_order_waiting,
  matched: m.economy_prediction_order_matched,
  expired: m.economy_prediction_order_expired,
};

function storageKey(subject: string, marketId: string) {
  return `rezics:economy:prediction:${encodeURIComponent(subject)}:${marketId}`;
}

function retainedOrder(key: string, marketId: string) {
  try {
    const text = window.sessionStorage.getItem(key);
    const command = text === null ? null : readCommand(JSON.parse(text));
    return command?.kind === 'place-prediction' && command.market === marketId ? command : null;
  } catch {
    return null;
  }
}

function clearOrder(key: string, expected?: OrderCommand) {
  try {
    if (!expected || window.sessionStorage.getItem(key) === JSON.stringify(expected))
      window.sessionStorage.removeItem(key);
  } catch {
    // A leftover request can only replay the exact native order.
  }
}

function sideLabel(side: 'yes' | 'no') {
  return side === 'yes' ? m.economy_yes() : m.economy_no();
}

export function PredictionOrderPreview({
  market,
  locale,
  subject,
  submit,
  refresh,
}: {
  market: Market;
  locale: string;
  subject?: string | undefined;
  submit?: SubmitEconomyCommand | undefined;
  refresh?: (() => void) | undefined;
}) {
  const { marketId, assetId, closesAt, closeZone, collateralCap, acceptingOrders, order, offer } = market;
  const expiresAt = Date.parse(closesAt);
  const beforeClose = useRetryWait(Number.isFinite(expiresAt) ? expiresAt : undefined);
  const key = subject && submit ? storageKey(subject, marketId) : null;
  const [retained, setRetained] = useState(() => (key === null ? null : retainedOrder(key, marketId)));
  const [status, setStatus] = useState<FormStatus>(retained ? 'uncertain' : null);
  const [draftSide, setDraftSide] = useState<'yes' | 'no'>('yes');
  const [draftStake, setDraftStake] = useState('');
  const [draftOpposing, setDraftOpposing] = useState('');
  const [sending, setSending] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    if (order && key !== null) clearOrder(key);
  }, [order, key]);

  const units = (value: string) =>
    m.economy_amount_and_asset({ amount: formatEconomyAmount(locale, value), asset: assetId });
  if (order)
    return (
      <EconomySection title={m.economy_prediction_your_order()}>
        <EconomyFacts
          entries={[
            [m.economy_side(), sideLabel(order.side)],
            [m.economy_prediction_stake(), units(order.stake)],
            [m.economy_prediction_opposing_stake(), units(order.expectedOpposingStake)],
          ]}
        />
        <p role="status" className="text-sm">
          {orderStates[order.status]()}
        </p>
      </EconomySection>
    );
  if (!acceptingOrders && !retained) return null;
  if (!beforeClose && !retained)
    return (
      <EconomySection title={m.economy_prediction_order_preview()}>
        <p role="status" className="text-sm text-muted-foreground">
          {m.economy_prediction_preview_expired()}
        </p>
      </EconomySection>
    );

  const side = retained?.side ?? (offer ? (offer.side === 'yes' ? 'no' : 'yes') : draftSide);
  const stake = retained?.stake ?? offer?.expectedOpposingStake ?? draftStake;
  const opposingStake = retained?.expectedOpposingStake ?? offer?.stake ?? draftOpposing;
  const cap = isPositiveUnits(collateralCap) ? BigInt(collateralCap) : 0n;
  if (cap < 2n) return null;
  const own = isPositiveUnits(stake) ? BigInt(stake) : null;
  const opposing = isPositiveUnits(opposingStake) ? BigInt(opposingStake) : null;
  const total = own !== null && opposing !== null ? own + opposing : null;
  const stakeInvalid = stake !== '' && (own === null || own >= cap);
  const opposingInvalid = opposingStake !== '' && (opposing === null || opposing >= cap);
  const exceedsCap = total !== null && total > cap;
  const valid = total !== null && !stakeInvalid && !opposingInvalid && !exceedsCap;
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

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!submit || key === null || inFlight.current || !valid || status === 'accepted') return;
    if (!retained && (!acceptingOrders || Date.now() >= expiresAt)) return;
    const command: OrderCommand = retained ?? {
      kind: 'place-prediction',
      market: marketId,
      side,
      stake,
      expectedOpposingStake: opposingStake,
    };
    try {
      window.sessionStorage.setItem(key, JSON.stringify(command));
    } catch {
      // The current view can still retry, and a new visit can read the native order.
    }

    inFlight.current = true;
    setRetained(command);
    setSending(true);
    setStatus(null);
    const result = await submit(command).catch(() => ({ kind: 'uncertain' }) as const);
    inFlight.current = false;
    setSending(false);
    setStatus(result.kind);
    if (result.kind === 'accepted') {
      refresh?.();
    } else if (result.kind !== 'uncertain' && result.kind !== 'denied') {
      clearOrder(key, command);
      setRetained(null);
    }
  }

  return (
    <EconomySection title={m.economy_prediction_order_preview()}>
      <p className="text-sm text-muted-foreground">
        {offer && !retained
          ? m.economy_prediction_offer_help({ side: sideLabel(offer.side) })
          : m.economy_prediction_preview_help({ asset: assetId })}
      </p>
      <EconomyFacts
        entries={[
          [m.economy_expires_at(), <time dateTime={closesAt}>{expiryLabel}</time>],
          [m.economy_prediction_cap(), units(collateralCap)],
        ]}
      />
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
        {offer || retained ? (
          <EconomyFacts
            entries={[
              [m.economy_side(), sideLabel(side)],
              [m.economy_prediction_stake(), units(stake)],
              [m.economy_prediction_opposing_stake(), units(opposingStake)],
            ]}
          />
        ) : (
          <fieldset className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm sm:col-span-2">
              <span>{m.economy_side()}</span>
              <select
                className={controlClass}
                value={side}
                onChange={(event) => setDraftSide(event.currentTarget.value === 'no' ? 'no' : 'yes')}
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
                onChange={(event) => setDraftStake(event.currentTarget.value)}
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
                onChange={(event) => setDraftOpposing(event.currentTarget.value)}
              />
            </label>
          </fieldset>
        )}
        <div aria-live="polite">
          {stakeInvalid || opposingInvalid || exceedsCap ? (
            <p className="text-sm">{m.economy_prediction_preview_bounds({ cap: units(collateralCap) })}</p>
          ) : own !== null && total !== null ? (
            <EconomyFacts
              entries={[
                [m.economy_prediction_preview_cost(), units(stake)],
                [m.economy_fee_units({ asset: assetId }), formatEconomyAmount(locale, '0')],
                [m.economy_prediction_preview_yes(), units(side === 'yes' ? total.toString() : '0')],
                [m.economy_prediction_preview_no(), units(side === 'no' ? total.toString() : '0')],
                [m.economy_prediction_preview_void(), units(stake)],
              ]}
            />
          ) : null}
        </div>
        {key !== null && (
          <>
            <p className="text-sm text-muted-foreground">{m.economy_prediction_order_consent()}</p>
            <Button size="sm" type="submit" disabled={!valid || sending || status === 'accepted'}>
              {sending ? m.economy_sending() : retained ? m.economy_retry_order() : m.economy_place_order()}
            </Button>
            <CommandStatus status={status} />
          </>
        )}
      </form>
    </EconomySection>
  );
}
