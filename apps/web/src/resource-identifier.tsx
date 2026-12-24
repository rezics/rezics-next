import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { m } from './paraglide/messages.js';
import { getLocale, isLocale } from './paraglide/runtime.js';

/** Localized inspection and exact copy for an already disclosed reference. */
export function ResourceIdentifier({
  value,
  peers = [],
  locale = getLocale(),
}: {
  value: string;
  peers?: readonly string[];
  locale?: string;
}) {
  const options = { locale: isLocale(locale) ? locale : getLocale() };
  return (
    <ShortIdentifier
      value={value}
      peers={peers}
      labels={{
        copy: m.resource_id_copy({}, options),
        copied: m.resource_id_copied({}, options),
        failed: m.resource_id_failed({}, options),
        inspect: m.resource_id_inspect({}, options),
        collapse: m.resource_id_hide({}, options),
      }}
    />
  );
}
