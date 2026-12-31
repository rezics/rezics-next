import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { purchaseHistoryHref, type PurchaseHistoryPosition } from './purchase-return';
import type { BuyerHistoryList } from './buyer-history-windows';
import type { BuyerHistoryNavigation } from './buyer-history-visit';

export function BuyerHistoryControls({
  list,
  locale,
  history,
  footer = false,
  next,
  navigation,
  label,
}: {
  list: BuyerHistoryList;
  locale: string;
  history: PurchaseHistoryPosition;
  footer?: boolean;
  next: string | null;
  navigation?: BuyerHistoryNavigation | undefined;
  label: string;
}) {
  const key = list === 'orders' ? 'ordersCursor' : 'entitlementsCursor';
  return (
    <VisitedPageNavigation
      current={history[key]}
      offered={next}
      section={label}
      locale={locale}
      trail={navigation?.trail}
      footer={footer}
      href={(cursor) => purchaseHistoryHref(locale, list, { ...history, [key]: cursor })}
      onMove={
        navigation ? (activation, target, movement) => navigation.move(movement, target ?? null, activation) : undefined
      }
    />
  );
}
