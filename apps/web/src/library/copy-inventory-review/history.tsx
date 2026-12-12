import type { ComponentProps } from 'react';
import { ResourceDetails } from '../../resource-details';
import type { CopyItem } from '../copies-read';
import { m } from '../../paraglide/messages.js';

export const hasUnresolvedHistory = (copy: CopyItem) =>
  copy.meaning !== 'known' || !copy.kindLabel || !copy.statusLabel;

/** Historical display consumes the row's supplied presentation, never current definitions. */
export function CopyInventoryHistory({
  copy,
  ...menu
}: { copy: CopyItem } & Pick<ComponentProps<typeof ResourceDetails>, 'triggerRef' | 'renderMenu'>) {
  if (!hasUnresolvedHistory(copy)) return null;
  return (
    <ResourceDetails label={m.library_copy_history_details()} className="text-sm" {...menu}>
      <div className="space-y-2 pt-2 text-muted-foreground">
        <p>{copy.meaning === 'unknown' ? m.library_copy_meaning_unknown() : m.library_history_unavailable()}</p>
        <dl className="space-y-2">
          <div>
            <dt>{m.library_copy_kind()}</dt>
            <dd className="break-all text-foreground">
              <code>{copy.kind ?? 'null'}</code>
            </dd>
          </div>
          <div>
            <dt>{m.library_copy_status()}</dt>
            <dd className="break-all text-foreground">
              <code>{copy.status}</code>
            </dd>
          </div>
        </dl>
      </div>
    </ResourceDetails>
  );
}
