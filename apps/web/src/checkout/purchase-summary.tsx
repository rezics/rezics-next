export function PurchaseAmountRow({
  label,
  value,
  emphasized = false,
}: {
  label: string;
  value: string;
  emphasized?: boolean;
}) {
  return (
    <div className="grid min-w-0 gap-y-1 py-2.5 [overflow-wrap:anywhere] sm:grid-cols-2 sm:items-baseline sm:gap-x-4">
      <dt className={emphasized ? 'font-medium text-foreground' : 'text-muted-foreground'}>{label}</dt>
      <dd className={emphasized ? 'font-semibold tabular-nums sm:text-end' : 'tabular-nums sm:text-end'}>{value}</dd>
    </div>
  );
}
