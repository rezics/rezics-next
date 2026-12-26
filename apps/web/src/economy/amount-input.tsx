import { Input } from '@rezics/ui/shadcn/input';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';
import { economyAmountInput, parseEconomyAmount } from './amount';

export function AmountInput({
  label,
  locale,
  scale,
  value,
  change,
  disabled,
  minimum,
}: {
  label: string;
  locale: string;
  scale: number;
  value: string;
  change: (value: string) => void;
  disabled: boolean;
  minimum?: { units: bigint; label: string };
}) {
  const hint = useId();
  const units = parseEconomyAmount(locale, value, scale);
  const example = economyAmountInput(locale, minimum?.units.toString() ?? '1', scale);
  const invalid = !!value && (!units || (!!minimum && BigInt(units) < minimum.units));
  return (
    <div className="space-y-2 text-sm">
      <label className="block space-y-2 font-medium">
        <span>{label}</span>
        <Input
          value={value}
          onChange={(event) => change(event.currentTarget.value)}
          inputMode={scale ? 'decimal' : 'numeric'}
          aria-describedby={hint}
          aria-invalid={invalid}
          placeholder={example}
          disabled={disabled}
          required
        />
      </label>
      <div id={hint} className={invalid ? 'text-destructive' : 'text-muted-foreground'}>
        {minimum && <p>{minimum.label}</p>}
        {value && !units && <p>{m.economy_amount_invalid({ example })}</p>}
      </div>
    </div>
  );
}
