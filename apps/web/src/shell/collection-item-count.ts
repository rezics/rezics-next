import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';

export function collectionItemCount(count: number, locale: string = getLocale()) {
  const message =
    new Intl.PluralRules(locale).select(count) === 'one'
      ? m.library_collection_item_count_one
      : m.library_collection_item_count;
  return message({ count: new Intl.NumberFormat(locale).format(count) }, { locale: locale as Locale });
}
