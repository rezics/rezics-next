import { IndexedPageNavigation, type IndexedPageNavigationProps } from '@rezics/ui/page-navigation';
import { getLocale } from '../paraglide/runtime.js';

/** Use the active Web locale even when a list renders outside the shell. */
export function CataloguePageNavigation(props: IndexedPageNavigationProps) {
  return <IndexedPageNavigation locale={getLocale()} {...props} />;
}
