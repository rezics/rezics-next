import { Button } from '@rezics/ui/shadcn/button';
import { useRef, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { economyHref, isPositiveUnits } from './address';
import { type CommandOutcome, type EconomyCommand, type PlaceOrder, pendingCommand } from './commands';
import { EconomyLink } from './frame';

export type SubmitEconomyCommand = (command: EconomyCommand) => Promise<CommandOutcome>;
type FormStatus = CommandOutcome['kind'] | 'storage-unavailable';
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
  minorPerTick,
  submit,
  readAccepted,
}: {
  instrument: string;
  subject: string;
  locale: string;
  minorPerTick: string;
  submit: SubmitEconomyCommand;
  readAccepted: (order: string) => void;
}) {
  const [retained, setRetained] = useState(() => pendingCommand(subject, 'place').read());
  const sameInstrument = retained?.instrument === instrument;
  const [side, setSide] = useState<'buy' | 'sell'>(sameInstrument ? retained.side : 'buy');
  const [price, setPrice] = useState(sameInstrument ? retained.price : '');
  const [lots, setLots] = useState(sameInstrument ? retained.lots : '');
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<FormStatus | null>(sameInstrument ? 'uncertain' : null);
  const inFlight = useRef(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || !isPositiveUnits(price) || !isPositiveUnits(lots)) return;
    if (retained && retained.instrument !== instrument) return;
    const command: PlaceOrder = retained ?? { kind: 'place', instrument, key: crypto.randomUUID(), side, price, lots };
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

  return (
    <form className="space-y-3" onSubmit={(event) => void onSubmit(event)}>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={!!retained || sending}>
        <label className="space-y-1 text-sm">
          <span>{m.economy_side()}</span>
          <select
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
            maxLength={19}
            required
            value={lots}
            onChange={(event) => setLots(event.currentTarget.value)}
          />
        </label>
        <label className="space-y-1 text-sm sm:col-span-2">
          <span>{m.economy_limit_price()}</span>
          <input
            className={controlClass}
            inputMode="numeric"
            pattern="[1-9][0-9]{0,18}"
            maxLength={19}
            required
            value={price}
            onChange={(event) => setPrice(event.currentTarget.value)}
          />
          <span className="block text-xs text-muted-foreground">
            {m.economy_price_increment({ units: minorPerTick })}
          </span>
        </label>
      </fieldset>
      <Button size="sm" disabled={sending || !isPositiveUnits(price) || !isPositiveUnits(lots)} type="submit">
        {sending ? m.economy_sending() : retained ? m.economy_retry_order() : m.economy_place_order()}
      </Button>
      <CommandStatus status={status} />
    </form>
  );
}
