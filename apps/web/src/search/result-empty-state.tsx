import { EmptyState } from '@rezics/ui/empty-state';
import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';

/** Present an admitted empty result window. The caller owns its continuation and recovery actions. */
export function ResultEmptyState({
  locale,
  headingLevel = 3,
  continuation = false,
  title,
  description,
  actions,
}: {
  locale: string;
  headingLevel?: 2 | 3 | undefined;
  continuation?: boolean;
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  const options = { locale: isLocale(locale) ? locale : 'en' };
  return (
    <EmptyState
      title={title ?? (continuation ? m.public_read_sparse({}, options) : m.search_no_results({}, options))}
      headingLevel={headingLevel}
      density="compact"
      role="status"
      description={description}
      actions={actions}
    />
  );
}
