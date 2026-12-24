import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { m } from './paraglide/messages.js';
import { getLocale, type Locale } from './paraglide/runtime.js';

/** Localized inspection and exact copy for an already disclosed reference. */
export function ResourceIdentifier({
  value,
  peers = [],
  locale = getLocale(),
}: {
  value: string;
  peers?: readonly string[];
  locale?: Locale;
}) {
  const options = { locale };
  return (
    <ShortIdentifier
      value={value}
      peers={peers}
      labels={{
        copy: m.classification_id_copy({}, options),
        copied: m.classification_id_copied({}, options),
        failed: m.classification_id_failed({}, options),
        inspect: m.classification_id_inspect({}, options),
        collapse: m.classification_id_hide({}, options),
      }}
    />
  );
}
