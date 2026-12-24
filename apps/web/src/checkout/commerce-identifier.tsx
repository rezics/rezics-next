import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';

export function CommerceIdentifier({ value, locale = getLocale() }: { value: string; locale?: Locale }) {
  const options = { locale };
  return (
    <ShortIdentifier
      value={value}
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
