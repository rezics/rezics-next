import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { CollectionAudience } from './bulk-collection-audience';
import { usesCollection } from './bulk-collection-destination';
import { phaseLabel } from './bulk-operation-presentation';
import type { BulkOperation } from './bulk-operation-recovery-native';

function actionLabel(action: string): string {
  switch (action) {
    case 'set_status':
      return m.library_bulk_recovery_action_set_status();
    case 'add_to_collection':
      return m.library_bulk_recovery_action_add_to_collection();
    case 'remove_from_collection':
      return m.library_bulk_recovery_action_remove_from_collection();
    case 'remove_from_library':
      return m.library_bulk_recovery_action_remove_from_library();
    default:
      return action;
  }
}

export function OperationSummary({ operation, canLeave }: { operation: BulkOperation; canLeave: boolean }) {
  const { action, collectionId, selectionSource, state } = operation;
  const knownStates = {
    planned: m.library_state_planned,
    in_progress: m.library_state_in_progress,
    completed: m.library_state_completed,
    paused: m.library_state_paused,
    dropped: m.library_state_dropped,
  };
  const statusLabel =
    state && Object.hasOwn(knownStates, state) ? knownStates[state as keyof typeof knownStates]() : null;
  const source = selectionSource?.id ?? (action === 'remove_from_collection' ? collectionId : null);
  const sourceLabel = source ? m.library_filtered_add_source() : null;
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <dl className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <dt className="sr-only">{m.library_bulk_recovery_action()}</dt>
        <dd className="text-lg font-semibold">{actionLabel(action)}</dd>
        <dt className="sr-only">{m.library_bulk_recovery_phase()}</dt>
        <dd
          className={
            operation.phase === 'completed_with_errors' || operation.phase === 'expired'
              ? 'font-semibold text-destructive'
              : 'font-medium'
          }
        >
          <span role="status">{phaseLabel(operation.phase)}</span>
        </dd>
      </dl>
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1">
        {operation.selectionKind === 'explicit' ? <span>{m.rwshelfoperation_explicit()}</span> : null}
        {action === 'set_status' && state ? (
          <span>
            {m.library_bulk_recovery_requested_status()} · <strong>{statusLabel ?? state}</strong>
          </span>
        ) : null}
        {usesCollection(operation) ? (
          <CollectionAudience visibility={operation.destinationVisibility} previewed />
        ) : null}
        {canLeave && action === 'add_to_collection' && collectionId && (
          <a
            className="ui-control inline-flex items-center underline underline-offset-4"
            href={`/${getLocale()}/collections/${encodeURIComponent(collectionId)}`}
          >
            {m.bulk_operation_collection()}
          </a>
        )}
      </div>
      <NativeDisclosure label={m.catalogue_technical_details()} className="text-muted-foreground">
        <p>
          {m.bulk_operation_identity()}{' '}
          <ResourceIdentifier value={operation.id} label={m.bulk_operation_identity()} full />
        </p>
        {action === 'set_status' && state && (
          <p>
            {m.library_filtered_status_state()} <code>{state}</code>
          </p>
        )}
        {source && (
          <p>
            {m.library_filtered_add_source()}{' '}
            <ResourceIdentifier value={source} label={m.library_filtered_add_source()} full />
          </p>
        )}
        {action === 'add_to_collection' && collectionId && (
          <p>
            {m.bulk_operation_collection()}{' '}
            <ResourceIdentifier value={collectionId} label={m.bulk_operation_collection()} full />
          </p>
        )}
      </NativeDisclosure>
      {source && canLeave ? (
        <a
          className="ui-control inline-flex items-center underline underline-offset-4"
          href={`/${getLocale()}/collections/${encodeURIComponent(source)}`}
        >
          {sourceLabel}
        </a>
      ) : null}
      {selectionSource?.filter ? (
        <NativeDisclosure label={m.library_filtered_add_filter()}>
          <pre className="whitespace-pre-wrap break-all text-xs">{selectionSource.filter}</pre>
        </NativeDisclosure>
      ) : null}
      {!operation.selectionComplete || (action === 'remove_from_collection' && !operation.occurrencesComplete) ? (
        <p>{m.rwshelfoperation_incomplete()}</p>
      ) : null}
    </div>
  );
}
