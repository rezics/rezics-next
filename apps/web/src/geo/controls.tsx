import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { Link } from '@tanstack/react-router';
import { ArrowLeftIcon } from 'lucide-react';
import { useId } from 'react';
import { m } from '../paraglide/messages.js';

export function GeographyLink() {
  return (
    <Link
      to="/geography"
      search={{}}
      preload={false}
      className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      <ArrowLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
      {m.geography_title()}
    </Link>
  );
}

export function GeoChoice<T extends string | number>({
  label,
  options,
  value,
  describe,
  onChange,
  disabled,
  compact,
}: {
  label: string;
  options: readonly T[];
  value: T;
  describe: (value: T) => string;
  onChange: (value: T) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const id = useId();
  return (
    <Field className="min-w-0 gap-1.5">
      <FieldLabel id={id} htmlFor={id + '-choice'} className={compact ? 'sr-only' : ''}>
        {label}
      </FieldLabel>
      <Select
        value={value}
        disabled={!!disabled}
        onValueChange={(next) => {
          if (next !== null) onChange(next);
        }}
      >
        <SelectTrigger
          id={id + '-choice'}
          aria-labelledby={id}
          className="ui-control w-full max-w-full min-w-0 whitespace-normal data-[size=default]:h-auto"
        >
          <SelectValue className="wrap-anywhere">{describe(value)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {describe(option)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
