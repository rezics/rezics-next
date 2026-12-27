import { ActivityTime } from '@rezics/ui/relative-time';
import { getLocale } from '../../../paraglide/runtime.js';

export function RelativeTime({ value }: { value: string }) {
  return <ActivityTime value={value} locale={getLocale()} />;
}
