import { spotOrderAmounts } from '@rezics/money';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, isPositiveUnits } from './address';
import { formatEconomyAmount } from './amount';
import { type CommandOutcome, type EconomyCommand, type PlaceOrder, pendingCommand } from './commands';
import { EconomyFacts, EconomyLink } from './frame';
import type { SpotViewData } from './native';

export type SubmitEconomyCommand = (command: EconomyCommand) => Promise<CommandOutcome>;
type FormStatus = CommandOutcome['kind'] | 'storage-unavailable';
type SpotInstrument = NonNullable<SpotViewData['selected']>['instrument'];
const controlClass = 'w-full rounded-md border bg-background px-2 py-1.5 text-sm text-foreground';

const commandMessages = {
  denied: m.economy_denied,
  conflict: m.economy_command_conflict,
  rejected: m.economy_command_rejected,
  uncertain: m.economy_command_uncertain,
  accepted: m.economy_command_accepted,
  'storage-unavailable': m.economy_command_storage,
};

export function CommandStatus({ status }: { status: FormStatus | null }) {
  if (!status) return null;
  return (
    <p className="text-sm" role={status === 'accepted' ? 'status' : 'alert'}>
      {commandMessages[status]()}
    </p>
  );
}

export function SpotOrderForm({
  instrument,
  subject,
  locale,
  submit,
  readAccepted,
}: {
  instrument: SpotInstrument;
  subject: string;
  locale: string;
  submit: SubmitEconomyCommand;
  readAccepted: (order: string) => void;
}) {
  const { instrumentId, baseAssetId, quoteAssetId, policyVersion, quoteUnitsPerPriceTick } = instrument;
  const [retained, setRetained] = useState(() => pendingCommand(subject, 'place').read());
  const sameInstrument = retained?.instrument === instrumentId;
  const [side, setSide] = useState<'buy' | 'sell'>(sameInstrument ? retained.side : 'buy');
  const [price, setPrice] = useState(sameInstrument ? retained.price : '');
  const [lots, setLots] = useState(sameInstrument ? retained.lots : '');
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<FormStatus | null>(sameInstrument ? 'uncertain' : null);
  const inFlight = useRef(false);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const editSide = useRef<HTMLSelectElement>(null);
  const focusEdit = useRef(false);
  const reviewId = useId();
  const incrementId = useId();
  const issueId = useId();
  const showReview = reviewing || sameInstrument;
  const units = (value: bigint | string) => formatEconomyAmount(locale, value.toString());
  const tick = BigInt(quoteUnitsPerPriceTick);
  const amounts =
    isPositiveUnits(price) && isPositiveUnits(lots)
      ? spotOrderAmounts(
          {
            baseUnitsPerLot: BigInt(instrument.baseUnitsPerLot),
            quoteUnitsPerPriceTick: tick,
            makerFeeBps: BigInt(instrument.makerFeeBps),
            takerFeeBps: BigInt(instrument.takerFeeBps),
          },
          { side, price: BigInt(price), lots: BigInt(lots) },
        )
      : null;
  const issue =
    amounts?.kind === 'tick'
      ? m.economy_spot_price_tick_error({ units: units(tick) })
      : amounts?.kind === 'bounds' ||
          (price !== '' && !isPositiveUnits(price)) ||
          (lots !== '' && !isPositiveUnits(lots))
        ? m.economy_spot_order_bounds()
        : null;

  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus();
    else if (focusEdit.current) {
      editSide.current?.focus();
      focusEdit.current = false;
    }
  }, [reviewing]);

  function openReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (amounts?.kind !== 'ok') return;
    setStatus(null);
    setReviewing(true);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || (retained ? !sameInstrument : !reviewing || amounts?.kind !== 'ok')) return;
    const command: PlaceOrder = retained ?? {
      kind: 'place',
      instrument: instrumentId,
      key: crypto.randomUUID(),
      side,
      price,
      lots,
    };
    const storage = pendingCommand(subject, 'place');
    if (!storage.retain(command)) {
      setStatus('storage-unavailable');
      return;
    }
    inFlight.current = true;
    setRetained(command);
    setSending(true);
    const result = await submit(command);
    inFlight.current = false;
    setSending(false);
    setStatus(result.kind);
    if (result.kind === 'uncertain' || result.kind === 'denied') return;
    storage.accept(command);
    setRetained(null);
    setReviewing(false);
    if (result.kind === 'accepted') readAccepted(result.id);
  }

  if (retained && !sameInstrument)
    return (
      <p className="text-sm">
        <EconomyLink href={economyHref(locale, { kind: 'market', search: { instrument: retained.instrument } })}>
          {m.economy_resume_order()}
        </EconomyLink>
      </p>
    );

  if (showReview) {
    const quoteAmount = (amount: bigint | string) =>
      m.economy_amount_and_asset({ amount: units(amount), asset: quoteAssetId });
    const baseAmount = (amount: bigint) => m.economy_amount_and_asset({ amount: units(amount), asset: baseAssetId });
    const fee = (amount: bigint, rate: string) =>
      m.economy_spot_fee_detail({
        amount: quoteAmount(amount),
        rate: m.economy_basis_points({ units: units(rate) }),
      });
    return (
      <section aria-labelledby={reviewId} className="space-y-3">
        <h3 id={reviewId} ref={reviewHeading} tabIndex={-1} className="font-semibold">
          {m.economy_spot_review_order()}
        </h3>
        <EconomyFacts
          entries={[
            [m.economy_side(), side === 'buy' ? m.economy_buy() : m.economy_sell()],
            [m.economy_lots(), units(lots)],
            [m.economy_limit_price(), m.economy_spot_price_per_lot({ amount: quoteAmount(price) })],
            ...(amounts?.kind === 'ok'
              ? ([
                  [m.economy_spot_base_quantity(), baseAmount(amounts.baseUnits)],
                  [m.economy_spot_quote_at_limit(), quoteAmount(amounts.quoteUnits)],
                  [m.economy_spot_maker_fee_at_limit(), fee(amounts.makerFeeUnits, instrument.makerFeeBps)],
                  [m.economy_spot_taker_fee_at_limit(), fee(amounts.takerFeeUnits, instrument.takerFeeBps)],
                  [
                    m.economy_spot_required_hold(),
                    side === 'buy' ? quoteAmount(amounts.holdUnits) : baseAmount(amounts.holdUnits),
                  ],
                ] as const)
              : []),
            [m.economy_spot_policy_version(), units(policyVersion)],
          ]}
        />
        <p className="text-sm text-muted-foreground">
          {side === 'buy' ? m.economy_spot_buy_terms() : m.economy_spot_sell_terms()}
        </p>
        <p className="text-sm text-muted-foreground">{m.economy_spot_execution_terms()}</p>
        <form className="flex flex-wrap gap-2" onSubmit={(event) => void confirm(event)}>
          <Button size="sm" disabled={sending} type="submit">
            {sending ? m.economy_sending() : retained ? m.economy_retry_order() : m.economy_place_order()}
          </Button>
          {!retained && (
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => {
                focusEdit.current = true;
                setReviewing(false);
                setStatus(null);
              }}
            >
              {m.economy_spot_edit_order()}
            </Button>
          )}
        </form>
        <CommandStatus status={status} />
      </section>
    );
  }

  return (
    <form className="space-y-3" onSubmit={openReview}>
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span>{m.economy_side()}</span>
          <select
            ref={editSide}
            className={controlClass}
            value={side}
            onChange={(event) => setSide(event.currentTarget.value === 'sell' ? 'sell' : 'buy')}
          >
            <option value="buy">{m.economy_buy()}</option>
            <option value="sell">{m.economy_sell()}</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          <span>{m.economy_lots()}</span>
          <input
            className={controlClass}
            inputMode="numeric"
            pattern="[1-9][0-9]{0,18}"
            maxLength={20}
            required
            aria-describedby={issue ? issueId : undefined}
            value={lots}
            onChange={(event) => setLots(event.currentTarget.value)}
          />
        </label>
        <div className="space-y-1 sm:col-span-2">
          <label className="block space-y-1 text-sm">
            <span>{m.economy_limit_price()}</span>
            <input
              className={controlClass}
              inputMode="numeric"
              pattern="[1-9][0-9]{0,18}"
              maxLength={20}
              required
              aria-describedby={issue ? `${incrementId} ${issueId}` : incrementId}
              value={price}
              onChange={(event) => setPrice(event.currentTarget.value)}
            />
          </label>
          <span id={incrementId} className="block text-xs text-muted-foreground">
            {m.economy_price_increment({ units: units(tick) })}
          </span>
        </div>
      </fieldset>
      {issue && (
        <p id={issueId} role="status" className="text-sm">
          {issue}
        </p>
      )}
      <Button size="sm" disabled={amounts?.kind !== 'ok'} type="submit">
        {m.economy_spot_review_order()}
      </Button>
      <CommandStatus status={status} />
    </form>
  );
}
