import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { m } from '../paraglide/messages.js';
export function Pages({
  page,
  total,
  change,
  disabled,
}: {
  page: number;
  total: number;
  change: (p: number) => void;
  disabled: boolean;
}) {
  return (
    <CataloguePageNavigation
      page={page + 1}
      pages={total}
      disabled={disabled}
      labels={{ navigation: m.footprint_title(), previous: m.library_import_previous_page(), next: m.footprint_next() }}
      onPageChange={(target) => change(target - 1)}
    />
  );
}
