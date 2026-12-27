import { SortMenu } from '@rezics/ui/sort-selector';
import { m } from '../paraglide/messages.js';
import type { ReportSelection } from './reports-read';

export function ReportOrder({
  value,
  disabled = false,
  onChange,
}: {
  value: ReportSelection['order'];
  disabled?: boolean;
  onChange: (order: ReportSelection['order']) => void;
}) {
  return (
    <SortMenu
      label={m.moderation_filter_order()}
      value={value}
      options={[
        { value: 'newest', label: m.moderation_filter_newest() },
        { value: 'oldest', label: m.moderation_filter_oldest() },
      ]}
      closeOnNavigation
      disabled={disabled}
      onValueChange={onChange}
    />
  );
}
