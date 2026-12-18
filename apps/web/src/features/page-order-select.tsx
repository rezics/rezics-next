import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import { cn } from '@rezics/ui/utils';
import type { PageOrder } from './page-order';

export function PageOrderSelect({
  label,
  value,
  orders,
  compact = false,
  onChange,
}: {
  label: string;
  compact?: boolean;
  value: PageOrder;
  orders: readonly { value: PageOrder; label: string }[];
  onChange: (next: PageOrder) => void;
}) {
  return (
    <div className="ms-auto flex min-w-0 max-w-full items-center gap-2">
      {!compact && (
        <span
          className={cn(
            'min-w-0 text-sm text-muted-foreground wrap-anywhere',
            value === 'original' && 'hidden md:block',
          )}
        >
          {label}
        </span>
      )}
      <Select
        value={value}
        items={orders}
        onValueChange={(value) => {
          const next = orders.find((item) => item.value === value);
          if (next) onChange(next.value);
        }}
      >
        <SelectTrigger
          aria-label={label}
          className="min-w-0 max-w-full whitespace-normal data-[size=default]:h-auto data-[size=default]:min-h-9"
        >
          <SelectValue className="min-w-0 wrap-anywhere" />
        </SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false}>
          <SelectGroup>
            {orders.map(({ value, label }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
