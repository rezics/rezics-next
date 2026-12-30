import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../resource-identifier';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronLeftIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { BulkOperation } from './bulk-operation-recovery-native';

export const operationLayout = 'mx-auto w-full min-w-0 max-w-4xl space-y-5 px-4 py-5 [overflow-wrap:anywhere] sm:py-7';
export const operationAction = 'ui-control shrink';

export function OperationReference({ id, children }: { id: string; children?: React.ReactNode }) {
  return (
    <NativeDisclosure label={m.catalogue_technical_details()} className="text-muted-foreground">
      <p>
        {m.bulk_operation_identity()} <ResourceIdentifier value={id} label={m.bulk_operation_identity()} full />
      </p>
      {children}
    </NativeDisclosure>
  );
}

export function OperationDetailsLink({ id }: { id: string }) {
  return (
    <a
      className={buttonVariants({ variant: 'link', size: 'sm', className: 'ui-control-sm' })}
      href={`/${getLocale()}/library/operations/${encodeURIComponent(id)}`}
    >
      {m.library_filtered_add_recovery()}
    </a>
  );
}

export function OperationReturn({ id }: { id?: string }) {
  const library = `/${getLocale()}/library`;
  return (
    <a
      href={id ? `${library}/operations/${encodeURIComponent(id)}` : library}
      className="ui-control inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeftIcon className="size-4 shrink-0" aria-hidden />
      {id ? m.library_bulk_recovery_heading() : m.library_heading()}
    </a>
  );
}

export function OperationTime({ value }: { value: string }) {
  const time = Date.parse(value);
  const label = Number.isFinite(time)
    ? new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' }).format(time) +
      ' UTC'
    : value;
  return (
    <time dateTime={value} title={value} className="tabular-nums">
      {label}
    </time>
  );
}

export function OperationDates({ operation }: { operation: BulkOperation }) {
  return (
    <dl className="grid gap-2 text-sm sm:grid-cols-3 sm:gap-4">
      {[
        { label: m.library_bulk_recovery_admitted_at(), value: operation.admittedAt },
        { label: m.library_bulk_recovery_execution_deadline(), value: operation.expiresAt },
        { label: m.library_bulk_recovery_results_deadline(), value: operation.resultsExpireAt },
      ].map(({ label, value }) => (
        <div className="flex min-w-0 flex-wrap justify-between gap-x-3 sm:block" key={label}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd>
            <OperationTime value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function phaseLabel(phase: string): string {
  switch (phase) {
    case 'preview':
      return m.library_bulk_recovery_phase_preview();
    case 'queued':
      return m.library_bulk_recovery_phase_queued();
    case 'discovering':
      return m.library_bulk_recovery_phase_discovering();
    case 'expanding':
      return m.library_bulk_recovery_phase_expanding();
    case 'applying':
      return m.library_bulk_recovery_phase_applying();
    case 'reconciling':
      return m.library_bulk_recovery_phase_reconciling();
    case 'completed':
      return m.library_bulk_recovery_phase_completed();
    case 'completed_with_errors':
      return m.library_bulk_recovery_phase_completed_with_errors();
    case 'cancelled':
      return m.library_bulk_recovery_phase_cancelled();
    case 'stopped':
      return m.library_bulk_recovery_phase_stopped();
    case 'expired':
      return m.library_bulk_recovery_phase_expired();
    default:
      return phase;
  }
}
