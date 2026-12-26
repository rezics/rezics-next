import { ShortIdentifier, type ShortIdentifierProps } from '@rezics/ui/short-identifier';
import { m } from './paraglide/messages.js';
import { getLocale, isLocale } from './paraglide/runtime.js';

/** Localized inspection and exact copy for an already disclosed reference. */
export function ResourceIdentifier({
  locale = getLocale(),
  ...props
}: Omit<ShortIdentifierProps, 'labels'> & { locale?: string | undefined }) {
  const options = { locale: isLocale(locale) ? locale : getLocale() };
  return (
    <ShortIdentifier
      {...props}
      labels={{
        copy: m.resource_id_copy({}, options),
        copied: m.resource_id_copied({}, options),
        failed: m.resource_id_failed({}, options),
      }}
    />
  );
}

/** Callers must first restrict the diagnostic to an admitted support reference. */
export function SupportReference({ value }: { value: string }) {
  const label = m.resource_support_reference();
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-x-2">
      {label}
      <ResourceIdentifier full label={label} value={value} />
    </p>
  );
}

/** One named entry in an explicitly opened list of technical details. */
export function IdentifierDetail({
  label,
  value,
  locale,
}: {
  label: string;
  value: string;
  locale?: string | undefined;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-1 min-w-0">
        <ResourceIdentifier full label={label} value={value} locale={locale} />
      </dd>
    </div>
  );
}
