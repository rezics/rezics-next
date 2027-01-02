import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import { useRetryWait } from '@rezics/ui/hooks/use-retry-wait';
import { parseRetryAfterDeadline } from '../../kernel/retry-after';
import { useState } from 'react';

export type NativePageFailure = {
  status?: number | undefined;
  code?: string | undefined;
  retryAfter?: string | undefined;
  retryAt?: number | undefined;
};

export function pageDeadline(failure: NativePageFailure) {
  return failure.retryAt ?? parseRetryAfterDeadline(failure.retryAfter ?? null, Date.now());
}

/** A transport outage or a throttle alone never promises a future page. */
export function preparingPage(failure: NativePageFailure) {
  return (
    failure.status === 202 ||
    (failure.status === 503 &&
      (failure.code === 'presentation_not_ready' ||
        ((failure.code === 'index_not_ready' || failure.code === 'semantic_not_ready') &&
          pageDeadline(failure) !== undefined)))
  );
}

/** Native status is the authority; preparation is never a successful empty page. */
export function nativePageState(failure: NativePageFailure) {
  if (preparingPage(failure)) return 'preparing';
  if (failure.status === 204) return 'unrequested';
  if (failure.status === 401 || failure.status === 403) return 'denied';
  if (failure.status === 404) return 'missing';
  if (failure.status === 409) return 'changed';
  if (failure.status === 400 || failure.status === 422) return 'invalid';
  return 'unavailable';
}

/** One localized failure vocabulary for composed sections, with no producer details in the DOM. */
export function nativePageMessage(failure: NativePageFailure, locale: string): string {
  const o = { locale: locale as never };
  switch (nativePageState(failure)) {
    case 'preparing':
      return m.public_read_preparing({}, o);
    case 'denied':
      return m.public_read_denied({}, o);
    case 'missing':
      return m.not_found_heading({}, o);
    case 'changed':
      return m.subject_relation_changed({}, o);
    case 'invalid':
      return m.subject_relation_invalid({}, o);
    default:
      return m.subject_section_failed({}, o);
  }
}

const actionClass = buttonVariants({ variant: 'link', size: 'sm', className: 'ui-control-sm' });

/** Each address keeps its own deadline, including when several share the same failure message. */
export function PageReadRetry({
  failure,
  href = '',
  describedBy,
  label,
}: {
  failure: NativePageFailure;
  href?: string | undefined;
  describedBy?: string | undefined;
  label: string;
}) {
  // This component is keyed by its native reading, so rerenders never extend the deadline.
  const [retryAt] = useState(() => pageDeadline(failure));
  const waiting = useRetryWait(retryAt);
  return waiting ? (
    <Button type="button" variant="link" size="sm" disabled aria-describedby={describedBy} className={actionClass}>
      {label}
    </Button>
  ) : (
    <a data-slot="retry" href={href} aria-describedby={describedBy} className={actionClass}>
      {label}
    </a>
  );
}

/** Retry the original address explicitly; the native minimum delay only enables the action. */
export function PageReadState({
  failure,
  locale,
  href,
  describedBy,
  label,
}: {
  failure: NativePageFailure;
  locale: string;
  href?: string;
  describedBy?: string;
  label?: string;
}) {
  const state = nativePageState(failure);
  if (state === 'unrequested') return null;
  return (
    <div data-page-read-state={state} data-response-status={failure.status} className="min-w-0 space-y-2">
      <p
        role={state === 'preparing' ? 'status' : 'alert'}
        className="text-sm text-muted-foreground [overflow-wrap:anywhere]"
      >
        {nativePageMessage(failure, locale)}
      </p>
      <PageReadRetry
        failure={failure}
        href={href}
        describedBy={describedBy}
        label={label ?? m.subject_section_retry({}, { locale: locale as never })}
      />
    </div>
  );
}
