import { EmptyState } from '@rezics/ui/empty-state';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import type { EditableCollectionPage } from './collection-load';

/** Report a failed or incomplete member read with recovery supplied by the active reader. */
export function CollectionMembersStatus({
  state,
  headingLevel,
  recovery,
}: {
  state: NonNullable<EditableCollectionPage['memberState']>;
  headingLevel: 2 | 3;
  recovery?: { retrying: boolean; disabled: boolean; onRetry: () => void };
}) {
  if (state === 'ready') return null;
  return (
    <EmptyState
      title={
        state === 'preparing'
          ? m.library_dynamic_preparing()
          : state === 'unavailable'
            ? m.library_dynamic_unavailable()
            : m.error_message()
      }
      density="compact"
      headingLevel={headingLevel}
      role={state === 'preparing' ? 'status' : 'alert'}
      tone={state === 'preparing' ? 'default' : 'attention'}
      {...(recovery
        ? {
            busy: recovery.retrying,
            actions: (
              <Button
                className="ui-control"
                type="button"
                variant="outline"
                disabled={recovery.disabled || recovery.retrying}
                onClick={recovery.onRetry}
              >
                {m.library_collection_reload()}
              </Button>
            ),
          }
        : {})}
    />
  );
}
